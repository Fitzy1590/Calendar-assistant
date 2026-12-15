import type { OutgoingMail } from "./compose";
import type { MailMessage } from "./types";

/** The List-Unsubscribe header newsletters carry: a web page and/or an address to email. Pure. */

export interface UnsubscribeOptions {
  web?: string; // a page that unsubscribes (or asks you to confirm); https preferred
  /** RFC 8058: the sender wants a POST to `web`. Opening it in a browser (a GET) often gives {"statusCode":404}. */
  oneClick?: boolean;
  /** Where `web` came from: the header, or a link found in the message body. */
  from?: "header" | "body";
  mailto?: { to: string; subject: string; body: string };
}

const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/gi, "&")
    .replace(/&#0*38;/g, "&")
    .replace(/&#x0*26;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'");
const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
const cleanUrl = (v: string) =>
  decodeEntities(v)
    .replace(/\s+/g, "")
    .replace(/^["']|["']$/g, "");
const isWeb = (v: string) => {
  if (!/^https?:\/\//i.test(v)) return false;
  try {
    return !!new URL(v).hostname.includes(".");
  } catch {
    return false;
  }
};

export function parseUnsubscribe(header: string | undefined, post?: string): UnsubscribeOptions | null {
  if (!header) return null;
  const out: UnsubscribeOptions = {};
  const webs: string[] = [];
  // entries are <...> and comma separated; tolerate folded lines, stray spaces and a missing <>
  const entries = [...header.matchAll(/<([^>]+)>/g)].map((m) => m[1]);
  if (!entries.length) entries.push(...header.split(",").map((x) => x.trim()));
  for (const raw of entries) {
    const v = cleanUrl(raw);
    if (isWeb(v)) webs.push(v);
    else if (/^mailto:/i.test(v) && !out.mailto) {
      const [addr, query = ""] = v.slice(7).split("?");
      const q = new URLSearchParams(query);
      const to = safeDecode(addr).trim();
      if (/^[^\s@]+@[^\s@]+$/.test(to))
        out.mailto = {
          to,
          subject: q.get("subject") ?? "Unsubscribe",
          body: q.get("body") ?? "Please unsubscribe me from this mailing list.",
        };
    }
  }
  out.web = webs.find((w) => /^https:/i.test(w)) ?? webs[0];
  if (out.web) {
    out.from = "header";
    if (/^https:/i.test(out.web) && /one-?click/i.test(post ?? "")) out.oneClick = true;
  }
  return out.web || out.mailto ? out : null;
}

/** A link in the message body that looks like "Unsubscribe", for senders with no (or a broken) header. Pure. */
export function bodyUnsubscribeLink(html: string | undefined, text?: string): string | undefined {
  const looks = /unsubscribe|opt[\s-]?out|manage\s+(your\s+)?(email\s+)?(preferences|subscriptions?)|email\s+preferences/i;
  for (const m of (html ?? "").matchAll(/<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = cleanUrl(m[1] ?? m[2] ?? "");
    if (isWeb(href) && (looks.test(m[3].replace(/<[^>]+>/g, " ")) || /unsub|optout|opt-out/i.test(href))) return href;
  }
  for (const m of (text ?? "").matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) {
    const i = m.index ?? 0;
    if (isWeb(m[0]) && (looks.test(text!.slice(Math.max(0, i - 80), i)) || /unsub|optout|opt-out/i.test(m[0])))
      return m[0].replace(/[.,;]+$/, "");
  }
  return undefined;
}

/** The header first; when it gives no web page, a link from the body (which may be the only working one). */
export function unsubscribeFor(m: Pick<MailMessage, "headers"> & Partial<Pick<MailMessage, "html" | "text">>): UnsubscribeOptions | null {
  const o = parseUnsubscribe(m.headers["list-unsubscribe"], m.headers["list-unsubscribe-post"]);
  if (o?.web) return o;
  const web = bodyUnsubscribeLink(m.html, m.text);
  if (!web) return o;
  return { ...o, web, from: "body" };
}

/** One-click unsubscribe (RFC 8058): POST the fixed body. True when the sender answered 2xx. */
export async function postOneClick(url: string, post: (url: string, init: RequestInit) => Promise<Response>): Promise<boolean> {
  try {
    const r = await post(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** An email to the list's unsubscribe address. It opens in the compose window; nothing is sent until you press Send. */
export function unsubscribeDraft(o: UnsubscribeOptions, accountId: string): OutgoingMail | null {
  if (!o.mailto) return null;
  return {
    id: crypto.randomUUID().slice(0, 10),
    accountId,
    mode: "new",
    to: [{ address: o.mailto.to }],
    cc: [],
    bcc: [],
    subject: o.mailto.subject,
    body: o.mailto.body,
    attachments: [],
  };
}
