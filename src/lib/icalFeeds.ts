import type { CalEvent, IcalFeed } from "../types";
import { useStore } from "../store";
import { httpGet } from "./http";
import { normaliseFeedUrl, parseIcal, type IcalItem } from "./ical";

/**
 * Subscribed iCal links (iCloud, Outlook, holiday feeds…). Each feed's events are written to the calendar with the id
 * `ical:<feedId>:<item key>`, so a refresh never duplicates an event, a changed one is updated, one that left the feed is
 * removed, and one you deleted stays deleted (as with sports games). They are never pushed to Google (`googleSync.ts`).
 * The links live in `settings.icalFeeds` on this device only: private links are passwords, so they are never synced or
 * backed up. The events themselves sync to your other devices like any other event.
 */

const MAX_BYTES = 5_000_000;

export type FeedFetch = (url: string, etag?: string) => Promise<{ status: number; text: string; etag?: string }>;

const defaultFetch: FeedFetch = async (url, etag) => {
  const r = await httpGet(url, { headers: etag ? { "If-None-Match": etag } : {} });
  if (r.status === 304) return { status: 304, text: "" };
  if (!r.ok)
    throw new Error(r.status === 401 || r.status === 403 || r.status === 404 ? "link stopped working" : `the site answered ${r.status}`);
  const text = await r.text();
  if (text.length > MAX_BYTES) throw new Error("the calendar is too big (over 5 MB)");
  return { status: r.status, text, etag: r.headers.get("etag") ?? undefined };
};

/** Same link -> same id on every device (first 12 hex of SHA-256), so two devices subscribing make the same event ids. */
export async function feedIdFor(url: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url));
  return Array.from(new Uint8Array(d).slice(0, 6), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const feedEventId = (feedId: string, key: string) => `ical:${feedId}:${key}`;

const FIELDS = ["title", "start", "end", "allDay", "location", "notes", "recurrence", "exceptions"] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Events to write and ids to remove for one refresh of one feed. Pure. */
export function planFeed(feedId: string, items: IcalItem[], events: Record<string, CalEvent>, color?: string, revive = false) {
  const upserts: (Partial<CalEvent> & { id: string })[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const id = feedEventId(feedId, it.key);
    if (seen.has(id)) continue; // a feed that repeats a UID: first one wins
    seen.add(id);
    const have = events[id];
    if (have?.deleted && !revive) continue;
    if (have && !have.deleted && have.color === color && FIELDS.every((k) => same(have[k], it[k]))) continue;
    const { key: _key, ...fields } = it;
    upserts.push({ id, ...fields, recurrence: it.recurrence, exceptions: it.exceptions, source: "ical", feedId, color, deleted: false });
  }
  // an empty answer is usually a broken feed, not an emptied calendar: keep what we have
  const removes = Object.values(items.length ? events : {})
    .filter((e) => e.feedId === feedId && !e.deleted && !seen.has(e.id))
    .map((e) => e.id);
  return { upserts, removes };
}

const patchFeed = (id: string, patch: Partial<IcalFeed>) =>
  useStore.getState().updateSettings((s) => {
    const f = s.icalFeeds.find((x) => x.id === id);
    if (f) Object.assign(f, patch);
  });

function apply(feedId: string, items: IcalItem[], revive = false) {
  const color = useStore.getState().settings.icalFeeds.find((f) => f.id === feedId)?.color;
  const { upserts, removes } = planFeed(feedId, items, useStore.getState().events, color, revive);
  for (const u of upserts) useStore.getState().upsert("events", u);
  for (const id of removes) useStore.getState().remove("events", id);
  return { added: upserts.length, removed: removes.length };
}

/** Download and read a link without saving anything (the Subscribe tab's preview). */
export async function previewFeed(raw: string, fetcher: FeedFetch = defaultFetch) {
  const url = normaliseFeedUrl(raw);
  const r = await fetcher(url);
  return { url, items: parseIcal(r.text), etag: r.etag };
}

/** Save a previewed feed and add its events. */
export async function subscribeFeed(p: {
  url: string;
  name: string;
  everyHours: number;
  color?: string;
  items: IcalItem[];
  etag?: string;
}) {
  const id = await feedIdFor(p.url);
  if (useStore.getState().settings.icalFeeds.some((f) => f.id === id)) throw new Error("You already subscribe to that link.");
  const feed: IcalFeed = {
    id,
    name: p.name.trim() || "iCal feed",
    url: p.url,
    everyHours: p.everyHours,
    color: p.color,
    lastFetchAt: Date.now(),
    etag: p.etag,
    count: p.items.length,
  };
  useStore.getState().updateSettings((s) => void s.icalFeeds.push(feed));
  return apply(id, p.items, true); // subscribing again brings back what unsubscribing removed
}

/** Change a feed's colour and recolour its events straight away. */
export function setFeedColor(id: string, color?: string) {
  patchFeed(id, { color });
  for (const e of Object.values(useStore.getState().events))
    if (e.feedId === id && !e.deleted && e.color !== color) useStore.getState().upsert("events", { id: e.id, color });
}

/** Stop a subscription and take its events off this calendar (and, through sync, your other devices). */
export function unsubscribeFeed(id: string) {
  for (const e of Object.values(useStore.getState().events)) if (e.feedId === id && !e.deleted) useStore.getState().remove("events", e.id);
  useStore.getState().updateSettings((s) => void (s.icalFeeds = s.icalFeeds.filter((f) => f.id !== id)));
}

const running = new Map<string, Promise<string>>();

/** Fetch one feed now. Resolves to a short summary; the reason for a failure is also kept on the feed (shown in the dialog). */
export function refreshFeed(id: string, fetcher: FeedFetch = defaultFetch): Promise<string> {
  const have = running.get(id);
  if (have) return have;
  const run = (async () => {
    const feed = useStore.getState().settings.icalFeeds.find((f) => f.id === id);
    if (!feed) return "";
    try {
      const r = await fetcher(feed.url, feed.etag);
      if (r.status === 304) {
        patchFeed(id, { lastFetchAt: Date.now(), lastError: undefined });
        return `${feed.name}: no changes.`;
      }
      const items = parseIcal(r.text);
      const { added, removed } = apply(id, items);
      patchFeed(id, { lastFetchAt: Date.now(), lastError: undefined, etag: r.etag, count: items.length });
      return `${feed.name}: ${added} updated${removed ? `, ${removed} removed` : ""}.`;
    } catch (e) {
      patchFeed(id, { lastFetchAt: Date.now(), lastError: (e as Error).message });
      throw new Error(`${feed.name}: ${(e as Error).message}`);
    }
  })().finally(() => running.delete(id));
  running.set(id, run);
  return run;
}

/** Feeds whose refresh interval has passed. Pure. */
export const dueFeeds = (feeds: IcalFeed[], now = Date.now()) =>
  feeds.filter((f) => !f.lastFetchAt || now - f.lastFetchAt >= Math.max(1, f.everyHours) * 3600e3);

/** Background refresh: when the app opens and every 15 minutes, each feed when its interval is up. */
export function startIcalFeeds(): () => void {
  const run = () => {
    for (const f of dueFeeds(useStore.getState().settings.icalFeeds)) void refreshFeed(f.id).catch(() => {});
  };
  run();
  const timer = setInterval(run, 15 * 60_000);
  return () => clearInterval(timer);
}
