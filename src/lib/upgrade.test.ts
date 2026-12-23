import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStore } from "../store";
import { syncCalendarWith, type GoogleApi } from "./googleSync";
import { occurrences } from "./recurrence";
import { birthdayEvent } from "./birthdays";
import type { CalEvent, Contact } from "../types";

const ev = (p: Partial<CalEvent>): CalEvent =>
  ({ id: "e", updatedAt: 1, title: "x", start: "2026-01-01T09:00", end: "2026-01-01T10:00", allDay: false, ...p }) as CalEvent;
const days = (e: CalEvent, from: Date, to: Date) => occurrences(e, from, to).map((o) => o.key.split("@")[1]);

describe("recurrence", () => {
  it("shows a 29 February birthday on 1 March in other years", () => {
    const b = birthdayEvent({ id: "c", name: "Leap", birthday: "2000-02-29", updatedAt: 1 } as Contact)!;
    expect(days(b, new Date(2027, 1, 1), new Date(2027, 3, 1))).toEqual(["2027-03-01"]);
    expect(days(b, new Date(2028, 1, 1), new Date(2028, 3, 1))).toEqual(["2028-02-29"]);
  });
  it("keeps a daily series going after decades", () => {
    const e = ev({ start: "2000-01-01T09:00", end: "2000-01-01T10:00", recurrence: { freq: "daily", interval: 1 } });
    expect(days(e, new Date(2026, 5, 1), new Date(2026, 5, 3))).toEqual(["2026-06-01", "2026-06-02"]);
  });
  it("keeps the phase of a fortnightly series after skipping ahead", () => {
    const e = ev({ start: "2000-01-03T09:00", end: "2000-01-03T10:00", recurrence: { freq: "weekly", interval: 2, byWeekday: [1] } });
    expect(days(e, new Date(2026, 5, 1), new Date(2026, 6, 1))).toEqual(["2026-06-01", "2026-06-15", "2026-06-29"]);
  });
});

describe("Google sync while the person keeps editing", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T09:00:00"));
    useStore.setState({ events: {} });
    useStore.getState().updateSettings((s) => void ((s.google.syncToken = undefined), (s.google.lastCalendarSync = 0)));
  });

  it("pushes an edit made during a run on the next run", async () => {
    const titles: string[] = [];
    let during: (() => void) | undefined;
    const api: GoogleApi = async (_url, init) => {
      vi.setSystemTime(Date.now() + 1000);
      if (!init?.method) return { items: [], nextSyncToken: "t" };
      titles.push(JSON.parse(init.body as string).summary);
      during?.();
      during = undefined;
      return { id: "g1", etag: "1" };
    };
    const { id } = useStore.getState().upsert("events", ev({ id: "a", title: "old", start: "2026-11-20T09:00", end: "2026-11-20T10:00" }));
    during = () => void useStore.getState().upsert("events", { id, title: "new" });
    await syncCalendarWith(api);
    vi.setSystemTime(Date.now() + 1000);
    await syncCalendarWith(api);
    expect(titles).toEqual(["old", "new"]);
  });

  it("keeps every deleted date when two occurrences of a series go at once", async () => {
    useStore.getState().upsert("events", ev({ id: "s", googleId: "m", recurrence: { freq: "daily", interval: 1 } }));
    const gone = (d: string) => ({ id: `m_${d}`, status: "cancelled", recurringEventId: "m", originalStartTime: { date: d } });
    await syncCalendarWith(async (_u, init) => (init?.method ? {} : { items: [gone("2026-11-12"), gone("2026-11-13")] }));
    expect(useStore.getState().events.s.exceptions).toEqual(["2026-11-12", "2026-11-13"]);
  });
});
