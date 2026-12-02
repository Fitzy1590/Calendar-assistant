import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "../store";
import {
  dueFeeds,
  feedEventId,
  feedIdFor,
  planFeed,
  previewFeed,
  refreshFeed,
  setFeedColor,
  subscribeFeed,
  unsubscribeFeed,
  type FeedFetch,
} from "./icalFeeds";
import type { IcalFeed } from "../types";

const ics = (...events: [uid: string, title: string, day: string][]) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    ...events.flatMap(([uid, title, day]) => ["BEGIN:VEVENT", `UID:${uid}`, `SUMMARY:${title}`, `DTSTART;VALUE=DATE:${day}`, "END:VEVENT"]),
    "END:VCALENDAR",
  ].join("\r\n");

/** A fake web server for one link: answers 304 when the ETag matches. */
function server(text: string) {
  const s = { text, etag: '"v1"', calls: [] as (string | undefined)[], fail: 0 };
  const fetcher: FeedFetch = async (_url, etag) => {
    s.calls.push(etag);
    if (s.fail) throw new Error(s.fail === 404 ? "link stopped working" : "offline");
    return etag === s.etag ? { status: 304, text: "" } : { status: 200, text: s.text, etag: s.etag };
  };
  return { s, fetcher };
}

const URL1 = "https://example.com/holidays.ics";
const live = () => Object.values(useStore.getState().events).filter((e) => !e.deleted);

async function subscribe(text: string) {
  const { s, fetcher } = server(text);
  const p = await previewFeed("webcal://example.com/holidays.ics", fetcher);
  await subscribeFeed({ ...p, name: "Holidays", everyHours: 6 });
  return { s, fetcher, id: await feedIdFor(URL1) };
}

beforeEach(() => {
  useStore.setState({ events: {} });
  useStore.getState().updateSettings((s) => void (s.icalFeeds = []));
});

describe("planFeed", () => {
  const items = [{ key: "a", title: "A", start: "2026-12-25T00:00", end: "2026-12-26T00:00", allDay: true }];

  it("adds new items as read-only feed events", () => {
    const { upserts, removes } = planFeed("f1", items, {});
    expect(upserts).toEqual([expect.objectContaining({ id: "ical:f1:a", title: "A", source: "ical", feedId: "f1" })]);
    expect(removes).toEqual([]);
  });

  it("writes nothing when nothing changed, and never brings back one you deleted", () => {
    const ev = { id: "ical:f1:a", updatedAt: 1, ...items[0], source: "ical" as const, feedId: "f1" };
    expect(planFeed("f1", items, { [ev.id]: ev }).upserts).toEqual([]);
    expect(planFeed("f1", items, { [ev.id]: { ...ev, deleted: true } }).upserts).toEqual([]);
  });

  it("removes events that left this feed but leaves other feeds alone", () => {
    const gone = { id: "ical:f1:old", updatedAt: 1, ...items[0], feedId: "f1" };
    const other = { id: "ical:f2:x", updatedAt: 1, ...items[0], feedId: "f2" };
    expect(planFeed("f1", items, { [gone.id]: gone, [other.id]: other }).removes).toEqual(["ical:f1:old"]);
  });
});

describe("feeds in the store", () => {
  it("subscribes from a webcal link, refreshes without duplicates, and skips unchanged downloads", async () => {
    const { s, fetcher, id } = await subscribe(ics(["h1", "Christmas Day", "20261225"], ["h2", "Boxing Day", "20261226"]));
    expect(useStore.getState().settings.icalFeeds).toEqual([expect.objectContaining({ id, url: URL1, name: "Holidays", count: 2 })]);
    expect(
      live()
        .map((e) => e.id)
        .sort(),
    ).toEqual([feedEventId(id, "h1"), feedEventId(id, "h2")]);

    expect(await refreshFeed(id, fetcher)).toBe("Holidays: no changes.");
    expect(s.calls.at(-1)).toBe('"v1"');

    s.text = ics(["h1", "Christmas Day (observed)", "20261225"], ["h3", "New Year's Day", "20270101"]);
    s.etag = '"v2"';
    expect(await refreshFeed(id, fetcher)).toBe("Holidays: 2 updated, 1 removed.");
    expect(
      live()
        .map((e) => e.title)
        .sort(),
    ).toEqual(["Christmas Day (observed)", "New Year's Day"]);
    expect(live()).toHaveLength(2);
  });

  it("refuses the same link twice", async () => {
    const text = ics(["h1", "Christmas Day", "20261225"]);
    await subscribe(text);
    await expect(subscribe(text)).rejects.toThrow("already subscribe");
  });

  it("keeps the events and records why when a refresh fails", async () => {
    const { s, fetcher, id } = await subscribe(ics(["h1", "Christmas Day", "20261225"]));
    s.fail = 404;
    await expect(refreshFeed(id, fetcher)).rejects.toThrow("Holidays: link stopped working");
    expect(useStore.getState().settings.icalFeeds[0].lastError).toBe("link stopped working");
    expect(live()).toHaveLength(1);
  });

  it("refuses a page that isn't a calendar before saving anything", async () => {
    const { fetcher } = server("<html>Sign in</html>");
    await expect(previewFeed(URL1, fetcher)).rejects.toThrow("isn't an iCal");
    expect(useStore.getState().settings.icalFeeds).toEqual([]);
  });

  it("unsubscribing removes the feed and its events", async () => {
    const { id } = await subscribe(ics(["h1", "Christmas Day", "20261225"]));
    unsubscribeFeed(id);
    expect(useStore.getState().settings.icalFeeds).toEqual([]);
    expect(live()).toEqual([]);
  });
});

describe("feed colour and hiding", () => {
  it("gives feed events the feed's colour and recolours them when it changes", async () => {
    const { s, fetcher } = server(ics(["h1", "Christmas Day", "20261225"]));
    const p = await previewFeed(URL1, fetcher);
    await subscribeFeed({ ...p, name: "Holidays", everyHours: 6, color: "#4f6b3a" });
    const id = await feedIdFor(URL1);
    expect(live()[0].color).toBe("#4f6b3a");
    setFeedColor(id, "#8a3a55");
    expect(useStore.getState().settings.icalFeeds[0].color).toBe("#8a3a55");
    expect(live()[0].color).toBe("#8a3a55");
    s.etag = '"v2"'; // a refresh keeps the colour
    await refreshFeed(id, fetcher);
    expect(live()[0].color).toBe("#8a3a55");
  });

  it("a hidden event stays hidden across refreshes", async () => {
    const { s, fetcher, id } = await subscribe(ics(["h1", "Christmas Day", "20261225"]));
    useStore.getState().remove("events", feedEventId(id, "h1"));
    s.etag = '"v2"';
    await refreshFeed(id, fetcher);
    expect(live()).toEqual([]);
  });
});

describe("dueFeeds", () => {
  const f = (everyHours: number, lastFetchAt?: number): IcalFeed => ({
    id: `f${everyHours}`,
    name: "",
    url: URL1,
    everyHours,
    lastFetchAt,
  });
  it("picks feeds never fetched or past their interval", () => {
    const now = 10 * 3600e3;
    expect(dueFeeds([f(1, now - 3600e3), f(6, now - 3600e3), f(24)], now).map((x) => x.id)).toEqual(["f1", "f24"]);
  });
});
