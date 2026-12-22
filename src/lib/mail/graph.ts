import { htmlToText } from "./text";
import type { InboxSync, MailProvider, SyncProgress } from "./provider";
import type { MailAddr, MailAttachment, RawMail } from "./types";

/**
 * Microsoft Graph (Outlook / Hotmail) mail adapter. Read-only for now (scope Mail.Read).
 * Takes an injected API function like googleSync.ts, so it is tested against a fake Graph.
 */

export const GRAPH = "https://graph.microsoft.com/v1.0";
/** One authorised Graph call: the JSON, or null for 204 / 410. Throws "Graph <status>: …" otherwise. */
export type GraphApi = (url: string, init?: RequestInit) => Promise<any>;

const SELECT =
  "id,conversationId,subject,from,toRecipients,ccRecipients,receivedDateTime,isRead,bodyPreview,importance,inferenceClassification";
const WANTED_HEADERS = ["list-unsubscribe", "list-unsubscribe-post", "list-id", "precedence", "auto-submitted"];

const addr = (r: any): MailAddr => ({
  name: r?.emailAddress?.name || undefined,
  address: String(r?.emailAddress?.address ?? "").toLowerCase(),
});

export function mapMessage(g: any, accountId: string): RawMail {
  return {
    id: `${accountId}:${g.id}`,
    accountId,
    providerId: g.id,
    threadId: g.conversationId ?? g.id,
    subject: g.subject ?? "(no subject)",
    from: addr(g.from),
    to: (g.toRecipients ?? []).map(addr),
    cc: (g.ccRecipients ?? []).map(addr),
    receivedAt: Date.parse(g.receivedDateTime) || 0,
    isRead: !!g.isRead,
    preview: String(g.bodyPreview ?? "").slice(0, 400),
    folder: "inbox",
    headers: {},
    importance: g.importance === "high" || g.importance === "low" ? g.importance : "normal",
    focused: g.inferenceClassification ? g.inferenceClassification === "focused" : undefined,
  };
}

/** The few headers that say "this is a mailing list", for up to 20 messages per request ($batch). */
export async function fetchHeaders(
  api: GraphApi,
  providerIds: string[],
  onChunk?: (done: number) => void,
): Promise<Record<string, Record<string, string>>> {
  const out: Record<string, Record<string, string>> = {};
  for (let i = 0; i < providerIds.length; i += 20) {
    onChunk?.(i);
    const chunk = providerIds.slice(i, i + 20);
    const res = await api(`${GRAPH}/$batch`, {
      method: "POST",
      body: JSON.stringify({
        requests: chunk.map((id, n) => ({ id: String(n), method: "GET", url: `/me/messages/${id}?$select=internetMessageHeaders` })),
      }),
    });
    for (const r of res?.responses ?? []) {
      const id = chunk[Number(r.id)];
      if (!id || r.status !== 200) continue;
      const h: Record<string, string> = {};
      for (const x of r.body?.internetMessageHeaders ?? []) {
        const name = String(x.name).toLowerCase();
        if (WANTED_HEADERS.includes(name)) h[name] = String(x.value);
      }
      out[id] = h;
    }
  }
  return out;
}

/** What changed in the inbox since `deltaLink`; without one, the last `sinceDays` days. */
export async function syncInbox(
  api: GraphApi,
  acct: { id: string; deltaLink?: string },
  sinceDays = 30,
  onProgress?: SyncProgress,
): Promise<InboxSync> {
  const fresh = () =>
    `${GRAPH}/me/mailFolders/inbox/messages/delta?$select=${SELECT}&$filter=receivedDateTime ge ${new Date(Date.now() - sinceDays * 864e5).toISOString()}`;
  const run = async (start: string): Promise<{ items: any[]; deltaLink?: string } | null> => {
    const items: any[] = [];
    let url: string | undefined = start;
    let deltaLink: string | undefined;
    // The old cap of 40 pages (2,000 messages) stopped before Graph handed over its bookmark, so a big
    // inbox never finished: the next sync started over and newer mail could be left out.
    for (let i = 0; i < 1000 && url; i++) {
      const j = await api(url, { headers: { Prefer: "odata.maxpagesize=100" } });
      if (!j) return null; // 410: the bookmark expired
      items.push(...(j.value ?? []));
      onProgress?.(items.length, undefined, `Fetched ${items.length} messages`);
      deltaLink = j["@odata.deltaLink"] ?? deltaLink;
      url = j["@odata.nextLink"];
    }
    return { items, deltaLink };
  };
  let initial = !acct.deltaLink;
  let res = acct.deltaLink ? await run(acct.deltaLink) : await run(fresh());
  if (!res) {
    initial = true;
    res = (await run(fresh())) ?? { items: [] };
  }
  const removedIds = res.items.filter((g) => g["@removed"]).map((g) => `${acct.id}:${g.id}`);
  // delta sends changed messages as id + changed fields only: those must not overwrite the cached mail
  const changed = res.items.filter((g) => !g["@removed"]);
  const upserts = changed.filter((g) => g.receivedDateTime).map((g) => mapMessage(g, acct.id));
  const readStates = changed
    .filter((g) => !g.receivedDateTime && typeof g.isRead === "boolean")
    .map((g) => ({ id: `${acct.id}:${g.id}`, isRead: g.isRead as boolean }));
  try {
    const hdrs = await fetchHeaders(
      api,
      upserts.map((m) => m.providerId),
      (n) => onProgress?.(n, upserts.length, `Checking senders ${n} of ${upserts.length}`),
    );
    for (const m of upserts) m.headers = hdrs[m.providerId] ?? {};
  } catch {
    /* headers only sharpen the sorting; a failure here must not lose the messages */
  }
  return { upserts, removedIds, readStates, deltaLink: res.deltaLink, initial };
}

/** Full message text (plain). */
export async function fetchBodyText(api: GraphApi, providerId: string): Promise<string> {
  const j = await api(`${GRAPH}/me/messages/${providerId}?$select=body`, { headers: { Prefer: 'outlook.body-content-type="text"' } });
  const b = j?.body;
  if (!b?.content) return "";
  return b.contentType === "html" ? htmlToText(b.content) : String(b.content).trim();
}

/** Full message as text and, when it is an HTML message, the HTML too. */
export async function fetchBodyFull(api: GraphApi, providerId: string): Promise<{ text: string; html?: string }> {
  const j = await api(`${GRAPH}/me/messages/${providerId}?$select=body`);
  const b = j?.body;
  if (!b?.content) return { text: "" };
  const content = String(b.content);
  return b.contentType === "html" ? { text: htmlToText(content), html: content } : { text: content.trim() };
}

const fromB64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

/** Files attached to a message. Inline pictures and attached messages / links are left out. */
export async function fetchAttachments(api: GraphApi, providerId: string): Promise<MailAttachment[]> {
  const j = await api(`${GRAPH}/me/messages/${providerId}/attachments?$select=id,name,contentType,size,isInline`);
  return (j?.value ?? [])
    .filter((a: any) => a["@odata.type"] === "#microsoft.graph.fileAttachment" && !a.isInline)
    .map((a: any) => ({
      id: String(a.id),
      name: String(a.name || "attachment"),
      mime: String(a.contentType || ""),
      size: Number(a.size) || 0,
    }));
}

export async function fetchAttachmentData(api: GraphApi, providerId: string, attachmentId: string): Promise<Uint8Array> {
  const j = await api(`${GRAPH}/me/messages/${providerId}/attachments/${encodeURIComponent(attachmentId)}`);
  if (!j?.contentBytes) throw new Error("Outlook did not send this attachment.");
  return fromB64(String(j.contentBytes));
}

/** The signed-in person's address and name. */
export async function fetchProfile(api: GraphApi): Promise<{ address: string; name: string }> {
  const j = await api(`${GRAPH}/me?$select=mail,userPrincipalName,displayName`);
  return { address: String(j?.mail || j?.userPrincipalName || "").toLowerCase(), name: String(j?.displayName || "") };
}

export const graphProvider = (api: GraphApi): MailProvider => ({
  sync: (account, onProgress) => syncInbox(api, account, 30, onProgress),
  bodyText: (id) => fetchBodyText(api, id),
  bodyFull: (id) => fetchBodyFull(api, id),
  attachments: (id) => fetchAttachments(api, id),
  attachmentData: (id, aid) => fetchAttachmentData(api, id, aid),
});
