import { addMinutes, isValid, parse } from "date-fns";
import type { CalEvent } from "../types";
import { useStore } from "../store";
import { httpGet } from "./http";
import { localIso } from "./util";

/**
 * Gamz Connect (gamzapp.com) fixtures. The site has no public API or .ics link, so this reads the competition page the
 * same way a browser does: one HTML page per round. Only your team's games are written to the calendar, as events with
 * the id `gamz:<matchId>` and `source: "ical"` (read-only, never pushed to Google), so a refresh updates rather than
 * duplicates, and a game you deleted stays deleted. The page shows the court only until the game is played (then it says
 * COMPLETED), so a known court is never blanked. Finished games are not added, only updated if already on the calendar.
 */

export const GAMZ_FEED_ID = "gamz";
const GAME_MINS = 60;

export interface GamzMatch {
  matchId: string;
  round: number;
  court?: string; // "GG Court 2"; absent once the game is completed
  start: string; // "yyyy-MM-ddTHH:mm" local
  home: string;
  away: string;
  homeScore?: number;
  awayScore?: number;
  division?: string;
  completed: boolean;
}

export interface GamzPage {
  venue?: string;
  current: number; // the round this page shows
  rounds: number; // highest round listed
  matches: GamzMatch[];
}

const text = (s: string) =>
  s
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const span = (block: string, name: string) => {
  const m = block.match(new RegExp(`id="MainContent_rptMatches_${name}_\\d+"[^>]*>([\\s\\S]*?)</span>`));
  return m ? text(m[1]) : "";
};

/** "Thu 10 Dec 26<br />@ 7:30 PM" -> "2026-12-10T19:30" (undefined when the site shows no time). */
export function parseGamzTime(raw: string, now = new Date()): string | undefined {
  const d = parse(text(raw).replace(" @ ", " ").replace("@", ""), "EEE d MMM yy h:mm a", now);
  return isValid(d) ? localIso(d) : undefined;
}

/** Read one competition page. Pure. */
export function parseGamzPage(html: string, now = new Date()): GamzPage {
  const venue = html.match(/<a href="\/[^"]*">([^<]+)<\/a>\s*<span>Competition Details/)?.[1];
  const prev = html.match(/rd=(\d+)#SFpagination"[^>]*id="MainContent_lkPreviousRound"/)?.[1];
  const current = prev ? Number(prev) + 1 : 1;
  const nums = [...html.matchAll(/rd=(\d+)#SFpagination'/g)].map((m) => Number(m[1]));
  const matches: GamzMatch[] = [];
  for (const block of html.split(/<table class="table table-bordered game">/).slice(1)) {
    const matchId = block.match(/matchid=(\d+)/i)?.[1];
    const time = block.match(/id="MainContent_rptMatches_lblTime_\d+"[^>]*>([\s\S]*?)<\/span>/)?.[1];
    const status = block.match(/class="status[^"]*"[^>]*>\s*<strong>([\s\S]*?)<\/strong>/)?.[1];
    const start = time ? parseGamzTime(time, now) : undefined;
    const home = span(block, "lblHomeTeamName");
    const away = span(block, "lblAwayTeamName");
    if (!matchId || !start || !home || !away) continue;
    const label = status ? text(status) : "";
    const completed = /^completed$/i.test(label);
    const hs = span(block, "lblHomeResult");
    const as = span(block, "lblAwayResult");
    matches.push({
      matchId,
      round: current,
      court: completed || !label ? undefined : label,
      start,
      home,
      away,
      homeScore: /^\d+$/.test(hs) ? Number(hs) : undefined,
      awayScore: /^\d+$/.test(as) ? Number(as) : undefined,
      division: block.match(/divName=([^"&]+)/)?.[1]?.replace(/%20/g, " "),
      completed,
    });
  }
  return { venue: venue && text(venue), current, rounds: Math.max(current, ...nums), matches };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/\s+/g, " ")
    .trim();

/** The page address without a round, so the site answers with the current one. null when it is not a Gamz fixture link. */
export function gamzBaseUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" || !/(^|\.)gamzapp\.com$/.test(u.hostname)) return null;
    // query keys are case-insensitive on this site (sportFixId and sportFixID both work)
    const key = [...u.searchParams.keys()].find((k) => k.toLowerCase() === "sportfixid");
    const id = key ? u.searchParams.get(key) : null;
    if (!key || !id) return null;
    u.searchParams.delete(key);
    u.searchParams.set("sportFixID", id);
    u.searchParams.delete("rd");
    u.hash = "";
    return u;
  } catch {
    return null;
  }
}

const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);

/** Events to write and ids to remove for one refresh. Pure. */
export function planGamz(
  pages: GamzPage[],
  team: string,
  events: Record<string, CalEvent>,
  now = new Date(),
): { upserts: (Partial<CalEvent> & { id: string })[]; removes: string[] } {
  const want = norm(team);
  const upserts: (Partial<CalEvent> & { id: string })[] = [];
  const seen = new Set<string>();
  const nowIso = localIso(now);
  const venueOf = new Map<GamzMatch, string | undefined>();
  for (const p of pages) for (const m of p.matches) venueOf.set(m, p.venue);
  for (const [m, venue] of venueOf) {
    if (norm(m.home) !== want && norm(m.away) !== want) continue;
    const id = `${GAMZ_FEED_ID}:${m.matchId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const have = events[id];
    if (have?.deleted) continue;
    if (!have && m.completed) continue;
    const location = m.court ? [m.court, venue].filter(Boolean).join(", ") : (have?.location ?? venue);
    const result = m.homeScore != null && m.awayScore != null ? `Result: ${m.home} ${m.homeScore}, ${m.away} ${m.awayScore}` : "";
    const notes = [`Round ${m.round}${m.division ? ` · ${m.division}` : ""}`, result].filter(Boolean).join("\n");
    const f = { title: `${m.home} vs ${m.away}`, start: m.start, end: localIso(addMinutes(new Date(m.start), GAME_MINS)), location, notes };
    if (
      have &&
      same(have.title, f.title) &&
      same(have.start, f.start) &&
      same(have.end, f.end) &&
      same(have.location, f.location) &&
      same(have.notes, f.notes)
    )
      continue;
    upserts.push({ id, ...f, allDay: false, source: "ical", feedId: GAMZ_FEED_ID });
  }
  // a future game that left the fixture (moved to another round, cancelled) comes off the calendar; played games stay
  const removes = Object.values(events)
    .filter((e) => e.feedId === GAMZ_FEED_ID && !e.deleted && !seen.has(e.id) && e.start >= nowIso)
    .map((e) => e.id);
  return { upserts, removes };
}

export type GamzFetch = (url: string) => Promise<string>;

const defaultFetch: GamzFetch = async (url) => {
  const r = await httpGet(url, { headers: { Accept: "text/html" } });
  if (!r.ok) throw new Error(r.status === 404 ? "the fixture link stopped working" : `the site answered ${r.status}`);
  return r.text();
};

const roundUrl = (base: URL, rd: number) => {
  const u = new URL(base);
  u.searchParams.set("rd", String(rd));
  return u.toString();
};

/** Download the current round and the rounds after it (plus the one before, to pick up its result). */
export async function fetchGamz(base: URL, fetcher: GamzFetch = defaultFetch, now = new Date()): Promise<GamzPage[]> {
  const first = parseGamzPage(await fetcher(base.toString()), now);
  const todo: number[] = [];
  for (let r = Math.max(1, first.current - 1); r <= first.rounds; r++) if (r !== first.current) todo.push(r);
  const pages: GamzPage[] = [first];
  // three at a time: the site is slow (about 4 s a page) and this is polite to it
  for (let i = 0; i < todo.length; i += 3) {
    const got = await Promise.all(todo.slice(i, i + 3).map(async (r) => parseGamzPage(await fetcher(roundUrl(base, r)), now)));
    got.forEach((g, k) => pages.push({ ...g, matches: g.matches.map((m) => ({ ...m, round: todo[i + k] })) }));
  }
  return pages;
}

const patch = (p: Partial<ReturnType<typeof cfg>>) => useStore.getState().updateSettings((s) => void Object.assign(s.gamz, p));
const cfg = () => useStore.getState().settings.gamz;

let running: Promise<string> | null = null;

/** Sync now. Resolves to a short summary; a failure is also kept in `settings.gamz.lastError`. */
export function syncGamz(fetcher: GamzFetch = defaultFetch, now = new Date()): Promise<string> {
  if (running) return running;
  running = (async () => {
    const g = cfg();
    const base = gamzBaseUrl(g.url);
    try {
      if (!base) throw new Error("paste the fixture link from gamzapp.com");
      if (!g.team.trim()) throw new Error("enter your team name");
      const pages = await fetchGamz(base, fetcher, now);
      const games = pages.flatMap((p) => p.matches).filter((m) => norm(m.home) === norm(g.team) || norm(m.away) === norm(g.team));
      if (!games.length) throw new Error(`no games found for "${g.team.trim()}": check the spelling`);
      const { upserts, removes } = planGamz(pages, g.team, useStore.getState().events, now);
      for (const u of upserts) useStore.getState().upsert("events", u);
      for (const id of removes) useStore.getState().remove("events", id);
      patch({ lastSyncAt: Date.now(), lastError: undefined, count: new Set(games.map((m) => m.matchId)).size });
      return `${upserts.length} updated${removes.length ? `, ${removes.length} removed` : ""}.`;
    } catch (e) {
      patch({ lastSyncAt: Date.now(), lastError: (e as Error).message });
      throw e;
    }
  })().finally(() => (running = null));
  return running;
}

/** Take every synced game off the calendar (and your other devices). */
export function removeGamzEvents() {
  for (const e of Object.values(useStore.getState().events))
    if (e.feedId === GAMZ_FEED_ID && !e.deleted) useStore.getState().remove("events", e.id);
}

/** Background sync while switched on: when the app opens and every 3 hours. */
export function startGamz(): () => void {
  const run = () => {
    const g = cfg();
    if (g.enabled && (!g.lastSyncAt || Date.now() - g.lastSyncAt >= 3 * 3600e3)) void syncGamz().catch(() => {});
  };
  run();
  const timer = setInterval(run, 15 * 60_000);
  return () => clearInterval(timer);
}
