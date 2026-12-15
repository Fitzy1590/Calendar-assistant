import { decodeWords, parseAddrList, unescapeSnippet } from "./headers";
import type { InboxSync, MailProvider, SyncProgress } from "./provider";
import { htmlToText } from "./text";
import type { MailAttachment, RawMail } from "./types";

/**
 * Gmail adapter (read-only, scope gmail.readonly). Takes an injected API function like graph.ts, so it is tested
 * against a fake Gmail. First sync lists the last 30 days of Inbox; after that it follows Gmail's history from the
 * last historyId, and starts over if Gmail no longer has that history (404).
 */

export const GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me";
/** One authorised Gmail call: the JSON, or null for 204. Throws "Google <status>: …" otherwise. */
export type GmailApi = (url: string, init?: RequestInit) => Promise<any>;

const META = [
  "From",
  "To",
  "Cc",
  "Subject",
  "Date",
  "List-Unsubscribe",
  "List-Unsubscribe-Post",
  "List-Id",
  "Precedence",
  "Auto-Submitted",
  "X-Priority",
  "Importance",
];
const KEEP = ["list-unsubscribe", "list-unsubscribe-post", "list-id", "precedence", "auto-submitted"];

const headerMap = (payload: any): Record<string, string> => {
  const h: Record<string, string> = {};
  for (const x of payload?.headers ?? []) h[String(x.name).toLowerCase()] = String(x.value);
  return h;
};

export function mapGmail(g: any, accountId: string): RawMail {
  const h = headerMap(g.payload);
  const labels: string[] = g.labelIds ?? [];
  const prio = (h["x-priority"] ?? "").trim()[0];
  const imp = (h["importance"] ?? "").toLowerCase();
  return {
    id: `${accountId}:${g.id}`,
    accountId,
    providerId: g.id,
    threadId: g.threadId ?? g.id,
    subject: decodeWords(h["subject"] ?? "").trim() || "(no subject)",
    from: parseAddrList(h["from"])[0] ?? { address: "" },
    to: parseAddrList(h["to"]),
    cc: parseAddrList(h["cc"]),
    receivedAt: Number(g.internalDate) || Date.parse(h["date"] ?? "") || 0,
    isRead: !labels.includes("UNREAD"),
    preview: unescapeSnippet(String(g.snippet ?? "")).slice(0, 400),
    folder: "inbox",
    headers: Object.fromEntries(KEEP.filter((k) => h[k] !== undefined).map((k) => [k, h[k]])),
    importance: prio === "1" || prio === "2" || imp === "high" ? "high" : prio === "4" || prio === "5" || imp === "low" ? "low" : "normal",
  };
}

const inInbox = (g: any) => (g.labelIds ?? []).includes("INBOX") && !(g.labelIds ?? []).some((l: string) => l === "SPAM" || l === "TRASH");

async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/** The 404 Gmail returns when the history bookmark is too old. */
const expired = (e: unknown) => /Google 404/.test((e as Error).message);

export async function syncGmail(
  api: GmailApi,
  acct: { id: string; deltaLink?: string },
  sinceDays = 30,
  onProgress?: SyncProgress,
): Promise<InboxSync> {
  const profile = await api(`${GMAIL}/profile`);
  const historyId = String(profile?.historyId ?? "");
  const touched = new Map<string, "present" | "gone">();
  let initial = !acct.deltaLink;

  if (acct.deltaLink) {
    try {
      let page = "";
      do {
        const q =
          `startHistoryId=${acct.deltaLink}&labelId=INBOX&maxResults=500` +
          ["messageAdded", "messageDeleted", "labelAdded", "labelRemoved"].map((t) => `&historyTypes=${t}`).join("") +
          (page ? `&pageToken=${page}` : "");
        const j = await api(`${GMAIL}/history?${q}`);
        for (const h of j?.history ?? []) {
          for (const x of h.messagesAdded ?? []) touched.set(x.message.id, "present");
          for (const x of h.messagesDeleted ?? []) touched.set(x.message.id, "gone");
          for (const x of h.labelsAdded ?? []) touched.set(x.message.id, "present");
          for (const x of h.labelsRemoved ?? []) touched.set(x.message.id, (x.labelIds ?? []).includes("INBOX") ? "gone" : "present");
        }
        page = j?.nextPageToken ?? "";
      } while (page);
    } catch (e) {
      if (!expired(e)) throw e;
      initial = true;
      touched.clear();
    }
  }

  if (initial) {
    let page = "";
    // The old cap of 3 pages meant only the newest 300 messages were ever pulled in.
    for (let i = 0; i < 100; i++) {
      const j = await api(
        `${GMAIL}/messages?labelIds=INBOX&maxResults=500&q=${encodeURIComponent(`newer_than:${sinceDays}d`)}${page ? `&pageToken=${page}` : ""}`,
      );
      for (const m of j?.messages ?? []) touched.set(m.id, "present");
      onProgress?.(touched.size, undefined, `Found ${touched.size} messages`);
      page = j?.nextPageToken ?? "";
      if (!page) break;
    }
  }

  const removedIds: string[] = [...touched].filter(([, v]) => v === "gone").map(([id]) => `${acct.id}:${id}`);
  const want = [...touched].filter(([, v]) => v === "present").map(([id]) => id);
  const upserts: RawMail[] = [];
  let got = 0;
  const fetched = await pool(want, 6, async (id) => {
    try {
      onProgress?.(got++, want.length, `Downloading ${Math.min(got, want.length)} of ${want.length}`);
      return await api(`${GMAIL}/messages/${id}?format=metadata${META.map((h) => `&metadataHeaders=${h}`).join("")}`);
    } catch (e) {
      if (expired(e)) return null; // deleted since the list
      throw e;
    }
  });
  fetched.forEach((g, i) => {
    if (!g || !inInbox(g)) removedIds.push(`${acct.id}:${want[i]}`);
    else upserts.push(mapGmail(g, acct.id));
  });
  return { upserts, removedIds, deltaLink: historyId || acct.deltaLink, initial };
}

const b64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder("utf-8").decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/** Walk the MIME tree: the plain parts and the HTML parts. */
function partsOf(payload: any): { plain: string[]; html: string[] } {
  const plain: string[] = [];
  const html: string[] = [];
  const walk = (p: any) => {
    if (!p) return;
    const data = p.body?.data;
    if (data && p.mimeType === "text/plain") plain.push(b64url(data));
    else if (data && p.mimeType === "text/html") html.push(b64url(data));
    for (const c of p.parts ?? []) walk(c);
  };
  walk(payload);
  return { plain, html };
}

/** The readable text: plain if there is some, else the HTML turned into text. */
export function bodyOf(payload: any): string {
  const { plain, html } = partsOf(payload);
  return plain.length ? plain.join("\n").trim() : htmlToText(html.join("\n"));
}

/** The HTML part, when the message has one. */
export function htmlOf(payload: any): string | undefined {
  const { html } = partsOf(payload);
  return html.length ? html.join("\n") : undefined;
}

/** Attached files in the MIME tree (parts with a file name and an attachment id). Inline pictures (with a Content-ID) are left out. */
export function attachmentsOf(payload: any): MailAttachment[] {
  const out: MailAttachment[] = [];
  const walk = (p: any) => {
    if (!p) return;
    const hdr = (n: string) => String((p.headers ?? []).find((h: any) => String(h.name).toLowerCase() === n)?.value ?? "");
    const inline = /^\s*inline/i.test(hdr("content-disposition")) && !!hdr("content-id");
    if (p.filename && p.body?.attachmentId && !inline)
      out.push({ id: p.body.attachmentId, name: p.filename, mime: p.mimeType || "", size: Number(p.body.size) || 0 });
    for (const c of p.parts ?? []) walk(c);
  };
  walk(payload);
  return out;
}

export const gmailProvider = (api: GmailApi): MailProvider => ({
  sync: (account, onProgress) => syncGmail(api, account, 30, onProgress),
  bodyText: async (id) => bodyOf((await api(`${GMAIL}/messages/${id}?format=full`))?.payload),
  bodyFull: async (id) => {
    const payload = (await api(`${GMAIL}/messages/${id}?format=full`))?.payload;
    return { text: bodyOf(payload), html: htmlOf(payload) };
  },
  attachments: async (id) => attachmentsOf((await api(`${GMAIL}/messages/${id}?format=full`))?.payload),
  attachmentData: async (id, aid) => {
    const j = await api(`${GMAIL}/messages/${id}/attachments/${encodeURIComponent(aid)}`);
    if (!j?.data) throw new Error("Gmail did not send this attachment.");
    return Uint8Array.from(atob(String(j.data).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  },
});

/** The signed-in Google account's address. */
export async function gmailProfile(api: GmailApi): Promise<{ address: string }> {
  const j = await api(`${GMAIL}/profile`);
  return { address: String(j?.emailAddress ?? "").toLowerCase() };
}
