import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStore } from "../store";
import { forgetRange } from "./actions";
import { runAssistant, runLocal } from "./assistant";
import { clearJournal, parseUndo } from "./journal";
import { parseDateRange } from "./nlp";

const now = new Date(2026, 11, 2, 10, 0); // Wed 2 Dec 2026
const live = () => Object.values(useStore.getState().events).filter((e) => !e.deleted);

beforeEach(() => {
  useStore.setState({ events: {} });
  clearJournal();
  forgetRange();
});

describe("parseDateRange", () => {
  it("reads 'from 19th of December to 3rd of Jan 2027', borrowing the year", () => {
    const r = parseDateRange("add annual leave days to calendar from 19th of December to 3rd of Jan 2027", now)!;
    expect([r.from.getFullYear(), r.from.getMonth(), r.from.getDate()]).toEqual([2026, 11, 19]);
    expect([r.to.getFullYear(), r.to.getMonth(), r.to.getDate()]).toEqual([2027, 0, 3]);
    expect(r.rest).toBe("add annual leave days to calendar");
  });
  it("ignores a time range and plain sentences", () => {
    expect(parseDateRange("meet at 3pm to 5pm", now)).toBeUndefined();
    expect(parseDateRange("Dentist tomorrow at 3pm", now)).toBeUndefined();
  });
});

describe("parseUndo", () => {
  it("understands the phrasings from the chat", () => {
    expect(parseUndo("undo the last 2 actions")).toBe(2);
    expect(parseUndo("can you delete the last 2 actions?")).toBe(2);
    expect(parseUndo("undo")).toBe(1);
    expect(parseUndo("delete the dentist event")).toBeNull();
  });
});

describe("assistant: days in a range", () => {
  // runLocal reads the real clock, so pin it
  beforeEach(() => void vi.useFakeTimers({ now, toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  it("adds ONE all-day event that spans the dates", async () => {
    const r = await runLocal("add annual leave days to calendar from 19th of December to 3rd of Jan 2027");
    expect(r.text).toMatch(/"Annual leave" as one event.*16 days/);
    const evs = live();
    expect(evs).toHaveLength(1);
    expect(evs[0]).toMatchObject({ title: "Annual leave", allDay: true, start: "2026-12-19T00:00", end: "2027-01-04T00:00" });
    expect(evs[0].recurrence).toBeUndefined();
  });
  it("reads the wordy rephrase and drops the trailing complaint", async () => {
    await runLocal(
      "can you update the calendar to show from 19th of December to 3rd of Jan 2027 that each day is annual leave? Not just an event on the first day",
    );
    expect(live().map((e) => e.title)).toEqual(["Annual leave"]);
  });
  it("takes the title from 'just to show X'", async () => {
    await runLocal("change annual leave events in december just to show annual leave from 19th of December to 3rd of Jan 2027");
    expect(live().map((e) => e.title)).toEqual(["Annual leave"]);
  });
  it("keeps 'weekdays' as one repeating event that stops on the end date", async () => {
    await runLocal("add leave weekdays from 21 Dec to 25 Dec");
    expect(live()).toHaveLength(1);
    expect(live()[0].recurrence).toMatchObject({ freq: "weekly", byWeekday: [1, 2, 3, 4, 5], until: "2026-12-25" });
  });
  it("gives a timed span one event per day", async () => {
    await runLocal("add course at 9am from 21 Dec to 23 Dec");
    expect(live()).toHaveLength(3);
  });
  it("follows up: rename the span just added", async () => {
    await runLocal("add leave from 19 Dec to 21 Dec");
    expect(live().map((e) => e.title)).toEqual(["Leave"]);
    await runLocal("just write annual leave on each of the days");
    expect(live().map((e) => e.title)).toEqual(["Annual leave"]);
    await runLocal('change events on those days to "Holiday"');
    expect(live().map((e) => e.title)).toEqual(["Holiday"]);
  });
});

/** The mess older versions left: one command-sentence event per day. */
function seedMess() {
  const { upsert } = useStore.getState();
  for (let d = 19; d <= 31; d++) {
    const day = `2026-12-${d}`;
    const base = {
      start: `${day}T00:00`,
      end: d === 31 ? "2027-01-01T00:00" : `2026-12-${d + 1}T00:00`,
      allDay: true,
      source: "assistant" as const,
    };
    upsert("events", { ...base, title: "Just add an annual leave event" });
    upsert("events", { ...base, title: "Update the calendar to show annual leave" });
    upsert("events", { ...base, title: "Annual leave" });
    upsert("events", { ...base, title: "Annual leave" }); // duplicate
  }
  upsert("events", { title: "Adelaide 36ers v X", start: "2026-12-02T19:00", end: "2026-12-02T21:00", allDay: false, source: "sports" });
  upsert("events", { title: "Dentist", start: "2026-12-10T15:00", end: "2026-12-10T16:00", allDay: false, source: "manual" });
}

describe("assistant: clean up", () => {
  it("removes duplicates and leftover sentences, then joins the days into one event", async () => {
    seedMess();
    const r = await runLocal("remove the duplicate annual leave related events on these days");
    expect(r.text).toMatch(/Cleaned up/);
    const al = live().filter((e) => e.title === "Annual leave");
    expect(al).toHaveLength(1);
    expect(al[0]).toMatchObject({ start: "2026-12-19T00:00", end: "2027-01-01T00:00" });
    expect(
      live()
        .map((e) => e.title)
        .sort(),
    ).toEqual(["Adelaide 36ers v X", "Annual leave", "Dentist"]);
  });
  it("'make annual leave one event' joins separate days", async () => {
    for (const d of [21, 22, 23, 28])
      useStore
        .getState()
        .upsert("events", { title: "Annual leave", start: `2026-12-${d}T00:00`, end: `2026-12-${d + 1}T00:00`, allDay: true });
    await runLocal("make annual leave one event");
    expect(
      live()
        .map((e) => [e.start, e.end])
        .sort(),
    ).toEqual([
      ["2026-12-21T00:00", "2026-12-24T00:00"],
      ["2026-12-28T00:00", "2026-12-29T00:00"],
    ]);
  });
  it("deletes all but birthdays and sports for a month, and undo restores", async () => {
    seedMess();
    const r = await runAssistant("remove all non-birthday and sporting events for december");
    expect(r.text).toMatch(/Deleted 53 events/);
    expect(live().map((e) => e.title)).toEqual(["Adelaide 36ers v X"]);
    await runAssistant("undo");
    expect(live()).toHaveLength(54);
  });
  it("asks for dates instead of deleting everything", async () => {
    seedMess();
    const r = await runLocal("remove all non-sporting events");
    expect(r.text).toMatch(/Which dates/);
    expect(live()).toHaveLength(54);
  });
  it("deletes by topic within a month, including events that span into it", async () => {
    await runLocal("add annual leave from 19 Dec to 3 Jan 2027");
    const r = await runLocal("remove all annual leave events in january");
    expect(r.text).toMatch(/Deleted 1 event/);
    expect(live()).toHaveLength(0);
  });
  it("does not turn an unclear instruction into an event", async () => {
    const r = await runLocal("update the calendar please");
    expect(r.text).toMatch(/changed nothing/);
    expect(live()).toHaveLength(0);
  });
});

describe("assistant: undo", () => {
  it("undoes the last two commands, in order", async () => {
    await runAssistant("Dentist tomorrow at 3pm");
    await runAssistant("add annual leave from 19 Dec to 21 Dec");
    await runAssistant("add Soccer every Wednesday at 6pm");
    expect(live()).toHaveLength(3);
    const r = await runAssistant("undo the last 2 actions");
    expect(r.text).toMatch(/Undid 2 actions/);
    expect(live().map((e) => e.title)).toEqual(["Dentist"]);
    expect((await runAssistant("undo")).text).toMatch(/Undid 1 action/);
    expect(live()).toHaveLength(0);
    expect((await runAssistant("undo")).text).toMatch(/Nothing to undo/);
  });
  it("brings back a deleted event with its original fields", async () => {
    await runAssistant("Dentist tomorrow at 3pm");
    const before = live()[0];
    await runAssistant("delete all dentist");
    expect(live()).toHaveLength(0);
    await runAssistant("undo that");
    expect(live()[0]).toMatchObject({ id: before.id, title: "Dentist", start: before.start });
  });
});

describe("assistant: clean up repeating junk (as seen in 0.3.19)", () => {
  const seed = () => {
    const { upsert } = useStore.getState();
    const daily = { freq: "daily" as const, interval: 1 };
    upsert("events", {
      title: "Just add an annual leave day event",
      start: "2026-12-02T00:00",
      end: "2026-12-03T00:00",
      allDay: true,
      recurrence: daily,
      source: "assistant",
    });
    upsert("events", {
      title: "Update the calendar to show annual leave",
      start: "2026-12-21T00:00",
      end: "2026-12-22T00:00",
      allDay: true,
      recurrence: daily,
    });
    upsert("events", { title: "Adelaide 36ers v X", start: "2026-12-02T19:00", end: "2026-12-02T21:00", allDay: false, source: "sports" });
  };
  it("'remove the duplicate annual leave events' removes repeating sentence events too", async () => {
    seed();
    await runLocal("remove the duplicate annual leave events");
    expect(live().map((e) => e.title)).toEqual(["Adelaide 36ers v X"]);
  });
  it("matches a quoted title", async () => {
    seed();
    const r = await runLocal("remove all 'Just add an annual leave day event' events");
    expect(r.text).toMatch(/Deleted 1 event/);
  });
  it("reads 'for december and jan' and drops the filler words", async () => {
    seed();
    await runLocal("add annual leave from 19 Dec to 3 Jan 2027");
    const r = await runLocal("remove any annual leave events for december and jan");
    expect(r.text).toMatch(/Deleted 3 events/);
    expect(live().map((e) => e.title)).toEqual(["Adelaide 36ers v X"]);
  });
});
