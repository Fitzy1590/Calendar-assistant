import { describe, expect, it, vi } from "vitest";
import { useStore } from "../store";
import { crossConflicts, extract, parseIcs } from "./email";
import { attendeeFromText, inviteText, mapsLink, rsvpReachableWarning } from "./invites";
import { autoFix, pruneStorage } from "./autofix";
import type { CalEvent } from "../types";

const ev = { id: "e", title: "Dinner", start: "2030-03-05T19:00", end: "2030-03-05T21:00", allDay: false, updatedAt: 1 } as CalEvent;

describe("invites", () => {
  it("reads a typed guest as email, phone or name", () => {
    expect(attendeeFromText(" sam@example.com ")).toMatchObject({ name: "sam", email: "sam@example.com" });
    expect(attendeeFromText("+44 7700 900123")).toMatchObject({ phone: "+44 7700 900123" });
    expect(attendeeFromText("Alex Doe")).toMatchObject({ name: "Alex Doe", status: "pending" });
    expect(attendeeFromText("Alex").token).toMatch(/^[0-9a-f]{32}$/);
  });
  it("adds the reply line when the event's own message leaves it out", () => {
    const { subject, body } = inviteText({ ...ev, inviteMessage: "Hi {name}, {title}{where}" }, attendeeFromText("Alex Doe"));
    expect(subject).toContain("Dinner");
    expect(body).toContain("Hi Alex, Dinner");
    expect(body).toContain("Let me ");
  });
  it("warns when RSVP links point at a private address", () => {
    useStore.getState().updateSettings((s) => {
      s.invites.rsvpLinks = true;
      s.sync = { ...s.sync, enabled: true, serverUrl: "ws://192.168.1.5:8787/sync" };
    });
    expect(rsvpReachableWarning()).toContain("192.168.1.5");
    expect(mapsLink("A & B")).toContain("A%20%26%20B");
  });
});

describe("events found in mail and .ics text", () => {
  const ics = [
    "BEGIN:VEVENT",
    "UID:1",
    "SUMMARY:Lunch\\, then",
    "  walk",
    "DTSTART:20300305T120000",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "DTSTART;VALUE=DATE:20300306",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "SUMMARY:no start",
    "END:VEVENT",
  ].join("\r\n");
  it("unfolds lines, defaults the end and skips entries with no start", () => {
    const [timed, day, ...rest] = parseIcs(ics);
    expect(rest).toEqual([]);
    expect(timed.title).toBe("Lunch, then walk");
    expect(timed.end.getTime() - timed.start.getTime()).toBe(3600e3);
    expect(day.allDay).toBe(true);
    expect(day.end.getDate()).toBe(7);
    expect(crossConflicts([timed, { ...timed, id: "2" }])).toHaveLength(1);
  });
  it("ignores mail with no future date", () => {
    expect(extract("x", "Hello", "nothing to see", "Gmail")).toEqual([]);
    expect(extract("x", "Re: Booking confirmation", "see you 5 March 2030 at 7pm", "Gmail")[0].allDay).toBe(false);
  });
});

describe("automatic fixes", () => {
  it("leaves unknown errors alone", async () => {
    expect(await autoFix(new Error("boom"))).toBeNull();
  });
  it("trims backups and price history but keeps the items", () => {
    const mem = new Map([["snapshots", JSON.stringify([1, 2, 3, 4, 5])]]);
    vi.stubGlobal("sessionStorage", { clear: () => {} });
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    });
    useStore.getState().upsert("shopping", { id: "s", title: "tv", track: { history: Array(70).fill({ at: 1, price: 1 }) } } as never);
    expect(pruneStorage()).toContain("price history");
    expect(JSON.parse(mem.get("snapshots")!)).toEqual([1, 2, 3]);
    expect(useStore.getState().shopping.s.track!.history).toHaveLength(60);
    vi.unstubAllGlobals();
  });
});
