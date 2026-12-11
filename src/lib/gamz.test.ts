import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "../store";
import { gamzBaseUrl, parseGamzPage, parseGamzTime, planGamz, syncGamz, type GamzFetch } from "./gamz";
import r14 from "./gamz.fixture14.html?raw";
import r15 from "./gamz.fixture15.html?raw";
import type { CalEvent } from "../types";

const NOW = new Date(2026, 11, 10, 9, 0); // Thu 10 Dec 2026 09:00

describe("parseGamzTime", () => {
  it("reads the site's date and 12-hour time", () => {
    expect(parseGamzTime("Thu 10 Dec 26<br />@ 7:30 PM", NOW)).toBe("2026-12-10T19:30");
    expect(parseGamzTime("Thu 3 Sep 26<br />@ 6:45 PM", NOW)).toBe("2026-09-03T18:45");
    expect(parseGamzTime("TBA", NOW)).toBeUndefined();
  });
});

describe("parseGamzPage", () => {
  it("reads court, time, teams, venue and the round", () => {
    const p = parseGamzPage(r15, NOW);
    expect(p.current).toBe(15);
    expect(p.rounds).toBe(17);
    expect(p.venue).toBe("City of Tea Tree Gully Recreation Centres");
    const m = p.matches.find((x) => x.home === "The Misfits")!;
    expect(m).toMatchObject({
      court: "GG Court 2",
      start: "2026-12-10T19:30",
      away: "Golden Bucks",
      completed: false,
      division: "Division B",
    });
    expect(m.homeScore).toBeUndefined();
  });
  it("has no court once a game is completed, and keeps the score", () => {
    const m = parseGamzPage(r14, NOW).matches.find((x) => x.home === "The Misfits")!;
    expect(m).toMatchObject({ completed: true, court: undefined, homeScore: 32, awayScore: 67, start: "2026-12-03T19:30" });
  });
});

describe("gamzBaseUrl", () => {
  it("accepts a gamzapp.com fixture and drops the round", () => {
    const u = gamzBaseUrl("https://gamzapp.com/app/competition.aspx?sportFixID=abc&sp=1&div=2&sea=3&rd=15#SFpagination")!;
    expect(u.searchParams.get("rd")).toBeNull();
    expect(u.hash).toBe("");
    expect(u.searchParams.get("sportFixID")).toBe("abc");
  });
  it("accepts any letter case of the fixture id key", () => {
    const u = gamzBaseUrl("https://gamzapp.com/app/competition.aspx?sportFixId=de13-ab&sp=626&div=16035&sea=7694")!;
    expect(u.searchParams.get("sportFixID")).toBe("de13-ab");
    expect(u.searchParams.get("sportFixId")).toBeNull();
    expect(u.searchParams.get("div")).toBe("16035");
  });
  it("refuses other sites, http and links without a fixture id", () => {
    expect(gamzBaseUrl("https://evil.example/app/competition.aspx?sportFixID=abc")).toBeNull();
    expect(gamzBaseUrl("http://gamzapp.com/app/competition.aspx?sportFixID=abc")).toBeNull();
    expect(gamzBaseUrl("https://gamzapp.com/app/competition.aspx")).toBeNull();
    expect(gamzBaseUrl("nonsense")).toBeNull();
  });
});

describe("planGamz", () => {
  const pages = () => [parseGamzPage(r15, NOW)];
  it("adds only your team's upcoming game, with court and venue", () => {
    const { upserts, removes } = planGamz(pages(), "the misfits", {}, NOW);
    expect(removes).toEqual([]);
    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({
      title: "The Misfits vs Golden Bucks",
      start: "2026-12-10T19:30",
      end: "2026-12-10T20:30",
      location: "GG Court 2, City of Tea Tree Gully Recreation Centres",
      allDay: false,
      source: "ical",
      feedId: "gamz",
    });
  });
  it("matches the team name exactly (case, leading 'The' ignored)", () => {
    expect(planGamz(pages(), "Misfits", {}, NOW).upserts).toHaveLength(1);
    expect(planGamz(pages(), "Mis", {}, NOW).upserts).toHaveLength(0);
  });
  it("does nothing when unchanged, and skips a game you deleted", () => {
    const first = planGamz(pages(), "The Misfits", {}, NOW).upserts[0];
    const ev = { ...first, updatedAt: 1 } as CalEvent;
    expect(planGamz(pages(), "The Misfits", { [ev.id]: ev }, NOW).upserts).toEqual([]);
    expect(planGamz(pages(), "The Misfits", { [ev.id]: { ...ev, deleted: true } }, NOW).upserts).toEqual([]);
  });
  it("adds the result to a game already on the calendar, keeping its court", () => {
    const ev = { ...planGamz(pages(), "The Misfits", {}, NOW).upserts[0], updatedAt: 1 } as CalEvent;
    const done = parseGamzPage(
      r15.replace(/(lblHomeResult_\d+"[^>]*>)[^<]*/, "$1 40").replace(/(lblAwayResult_\d+"[^>]*>)[^<]*/, "$1 50"),
      NOW,
    );
    done.matches.forEach((m) => Object.assign(m, { court: undefined, completed: true }));
    const u = planGamz([done], "The Misfits", { [ev.id]: ev }, NOW).upserts[0];
    expect(u.location).toBe(ev.location);
    expect(u.notes).toContain("Result: The Misfits 40, Golden Bucks 50");
  });
  it("does not add a game that is already finished", () => {
    expect(planGamz([parseGamzPage(r14, NOW)], "The Misfits", {}, NOW).upserts).toEqual([]);
  });
  it("removes a future game that left the fixture, never a played one", () => {
    const future = { id: "gamz:1", feedId: "gamz", start: "2026-12-20T19:00" } as CalEvent;
    const past = { id: "gamz:2", feedId: "gamz", start: "2026-12-03T19:00" } as CalEvent;
    expect(planGamz(pages(), "The Misfits", { [future.id]: future, [past.id]: past }, NOW).removes).toEqual(["gamz:1"]);
  });
});

describe("syncGamz", () => {
  const URL = "https://gamzapp.com/app/competition.aspx?sportFixID=abc&sp=1&div=2&sea=3&rd=15#SFpagination";
  const fetcher: GamzFetch = async (u) => (new globalThis.URL(u).searchParams.get("rd") === "14" ? r14 : r15);
  beforeEach(() => {
    useStore.setState((s) => ({ events: {}, settings: { ...s.settings, gamz: { enabled: true, url: URL, team: "The Misfits" } } }));
  });
  it("writes the game once and records the time", async () => {
    await syncGamz(fetcher, NOW);
    const evs = Object.values(useStore.getState().events).filter((e) => e.feedId === "gamz");
    expect(evs).toHaveLength(1);
    expect(useStore.getState().settings.gamz).toMatchObject({ count: 2, lastError: undefined });
    await syncGamz(fetcher, NOW);
    expect(Object.values(useStore.getState().events).filter((e) => e.feedId === "gamz")).toHaveLength(1);
  });
  it("reports a bad team name and changes nothing", async () => {
    useStore.getState().updateSettings((s) => void (s.gamz.team = "Nobody"));
    await expect(syncGamz(fetcher, NOW)).rejects.toThrow(/no games found/);
    expect(Object.keys(useStore.getState().events)).toHaveLength(0);
    expect(useStore.getState().settings.gamz.lastError).toMatch(/no games found/);
  });
});
