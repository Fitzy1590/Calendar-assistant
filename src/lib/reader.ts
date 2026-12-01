import { Readability } from "@mozilla/readability";
import DOMPurify from "dompurify";
import { cached, httpGet } from "./http";
import { isTauri } from "./platform";

/**
 * Reader mode for news links: fetch the publisher's page, keep only the article (no ads, menus, comments)
 * and return sanitised HTML plus plain paragraphs for text-to-speech. Pure helpers are tested in reader.test.ts.
 */

export interface Article {
  url: string;
  title: string;
  byline: string;
  site: string;
  /** Sanitised article HTML: headings, paragraphs, lists, quotes, links, pictures. */
  html: string;
  /** Spoken text, one block per paragraph/heading. */
  paragraphs: string[];
}

/* ---------------- Google News link -> publisher URL ---------------- */

function legacyDecode(id: string): string | null {
  let s: string;
  try {
    s = atob(id.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
  if (s.startsWith("\x08\x13\x22")) s = s.slice(3);
  if (s.endsWith("\xd2\x01\x00")) s = s.slice(0, -3);
  const len = s.charCodeAt(0);
  s = len >= 0x80 ? s.slice(2, len + 1) : s.slice(1, len + 1);
  return /^https?:\/\//.test(s) ? s : null;
}

/** Google News ids made since 2024 hide the address; Google's own page decodes them. Windows/Android app only (needs POST). */
async function decodeViaGoogle(id: string): Promise<string> {
  if (!isTauri()) throw new Error("Reading articles in the app needs the Windows app (browsers block the request).");
  const page = await httpGet(`https://news.google.com/rss/articles/${id}?hl=en-US&gl=US&ceid=US:en`);
  const html = await page.text();
  const sg = /data-n-a-sg="([^"]+)"/.exec(html)?.[1];
  const ts = /data-n-a-ts="([^"]+)"/.exec(html)?.[1];
  if (!sg || !ts) throw new Error("Google News did not give the article address.");
  const inner = JSON.stringify([
    "garturlreq",
    [
      ["X", "X", ["X", "X"], null, null, 1, 1, "US:en", null, 1, null, null, null, null, null, 0, 1],
      "X",
      "X",
      1,
      [1, 1, 1],
      1,
      1,
      null,
      0,
      0,
      null,
      0,
    ],
    id,
    Number(ts),
    sg,
  ]);
  const body = "f.req=" + encodeURIComponent(JSON.stringify([[["Fbv4je", inner, null, "generic"]]]));
  const r = await httpGet("https://news.google.com/_/DotsSplashUi/data/batchexecute", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body,
  });
  if (!r.ok) throw new Error(`Google News ${r.status}`);
  const part = (await r.text()).split("\n\n")[1];
  const url = JSON.parse(JSON.parse(part)[0][2])[1];
  if (typeof url !== "string" || !/^https?:\/\//.test(url)) throw new Error("Google News did not give the article address.");
  return url;
}

export async function resolveNewsLink(link: string): Promise<string> {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return link;
  }
  if (u.hostname !== "news.google.com") return link;
  const id = /\/articles\/([^/?]+)/.exec(u.pathname)?.[1];
  if (!id) return link;
  return legacyDecode(id) ?? decodeViaGoogle(id);
}

/* ---------------- HTML -> article ---------------- */

const KEEP_TAGS = [
  "p",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "blockquote",
  "strong",
  "b",
  "em",
  "i",
  "a",
  "img",
  "figure",
  "figcaption",
  "br",
  "pre",
  "code",
];

/** The elements whose text is read aloud, in order (`Article.paragraphs[i]` is the text of element i). */
export const speechBlockEls = (root: Element) =>
  Array.from(root.querySelectorAll("p, h2, h3, h4, li, blockquote")).filter((n) => !n.querySelector("p, li") && !n.closest("figcaption"));

/** Pure: page HTML in, cleaned article out (null when no article text was found). */
export function extractArticle(html: string, url: string): Article | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, noscript, iframe, form, button, svg, video, audio, template").forEach((n) => n.remove());
  const base = doc.createElement("base");
  base.href = url;
  doc.head.prepend(base);
  const parsed = new Readability(doc, { keepClasses: false }).parse();
  if (!parsed?.content) return null;
  const clean = DOMPurify.sanitize(parsed.content, {
    ALLOWED_TAGS: KEEP_TAGS,
    ALLOWED_ATTR: ["href", "src", "alt"],
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:)/i,
  });
  const box = document.createElement("div");
  box.innerHTML = clean;
  const head = (parsed.title ?? "").trim().toLowerCase();
  box.querySelectorAll("h2, h3").forEach((h, i) => i === 0 && h.textContent?.trim().toLowerCase() === head && h.remove()); // title is shown above
  box.querySelectorAll("img").forEach((img) => {
    img.setAttribute("loading", "lazy");
    img.setAttribute("referrerpolicy", "no-referrer");
  });
  const paragraphs = speechBlockEls(box)
    .map((n) => (n.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter((t) => t.length > 1);
  if (paragraphs.join(" ").length < 200) return null;
  return {
    url,
    title: (parsed.title ?? "").trim(),
    byline: (parsed.byline ?? "").trim(),
    site: (parsed.siteName ?? "").trim(),
    html: box.innerHTML,
    paragraphs,
  };
}

export async function getArticle(link: string): Promise<Article> {
  return cached(`article:${link}`, 30 * 60e3, async () => {
    const url = await resolveNewsLink(link);
    const r = await httpGet(url);
    if (!r.ok) throw new Error(`The site answered ${r.status}.`);
    const art = extractArticle(await r.text(), url);
    if (!art) throw new Error("No article text found (the page may need a sign-in or be a video).");
    return art;
  });
}

/* ---------------- text for speech ---------------- */

/** Split text into pieces of at most `max` characters at sentence ends: engines cut off long utterances. */
export function chunkForSpeech(blocks: string[], max = 240): string[] {
  const out: string[] = [];
  for (const block of blocks) {
    let cur = "";
    for (const sentence of block.split(/(?<=[.!?…])\s+/)) {
      if (cur && cur.length + sentence.length + 1 > max) {
        out.push(cur);
        cur = "";
      }
      let rest = sentence;
      while (rest.length > max) {
        const cut = rest.lastIndexOf(" ", max);
        const at = cut > 0 ? cut : max;
        out.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      cur = cur ? `${cur} ${rest}` : rest;
    }
    if (cur) out.push(cur);
  }
  return out;
}

/** What gets read aloud: the headline (block 0), then the article (block i+1 = paragraphs[i]). */
export const speechBlocks = (a: Article, fallbackTitle: string) => [(a.title || fallbackTitle) + ".", ...a.paragraphs];
export const speechChunks = (a: Article, fallbackTitle: string) => chunkForSpeech(speechBlocks(a, fallbackTitle));

export interface SpeechPiece {
  text: string;
  /** Index into the blocks passed in. */
  block: number;
  /** Where the piece starts inside that block. */
  offset: number;
}

/** Like chunkForSpeech, but remembers where each piece sits so the reader can highlight it while it is spoken. */
export function speechPieces(blocks: string[], max = 240): SpeechPiece[] {
  const out: SpeechPiece[] = [];
  blocks.forEach((block, i) => {
    let from = 0;
    for (const text of chunkForSpeech([block], max)) {
      const at = block.indexOf(text, from);
      const offset = at < 0 ? from : at;
      out.push({ text, block: i, offset });
      from = offset + text.length;
    }
  });
  return out;
}
