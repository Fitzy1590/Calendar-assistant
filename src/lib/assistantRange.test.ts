import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "../store";
import { runAssistant, runLocal } from "./assistant";
import { clearJournal, parseUndo } from "./journal";
import { parseDateRange } from "./nlp";

const now = new Date(2026, 11, 2, 10, 0); // Wed 2 Dec 2026
const live = () => Object.values(useStore.getState().events).filter((e) => !e.deleted);

beforeEach(() => {
  useStore.setState({ events: {} });
  clearJournal();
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
  it("adds one all-day event per day, titled sensibly", async () => {
    const r = await runLocal("add annual leave days to calendar from 19th of December to 3rd of Jan 2027");
    expect(r.text).toMatch(/"Annual leave" on each of 16 days/);
    const evs = live();
    expect(evs).toHaveLength(16);
    expect(evs.every((e) => e.title === "Annual leave" && e.allDay && !e.recurrence)).toBe(true);
  });
  it("reads the wordy rephrase and drops the trailing complaint", async () => {
    await runLocal(
      "can you update the calendar to show from 19th of December to 3rd of Jan 2027 that each day is annual leave? Not just an event on the first day",
    );
    expect(new Set(live().map((e) => e.title))).toEqual(new Set(["Annual leave"]));
    expect(live()).toHaveLength(16);
  });
  it("follows up: rename the days just added", async () => {
    await runLocal("add leave from 19 Dec to 21 Dec");
    expect(live().map((e) => e.title)).toEqual(["Leave", "Leave", "Leave"]);
    await runLocal("just write annual leave on each of the days");
    expect(live().map((e) => e.title)).toEqual(["Annual leave", "Annual leave", "Annual leave"]);
    await runLocal('change events on those days to "Holiday"');
    expect(new Set(live().map((e) => e.title))).toEqual(new Set(["Holiday"]));
  });
});

describe("assistant: undo", () => {
  it("undoes the last two commands, in order", async () => {
    await runAssistant("Dentist tomorrow at 3pm");
    await runAssistant("add annual leave from 19 Dec to 21 Dec");
    await runAssistant("add Soccer every Wednesday at 6pm");
    expect(live()).toHaveLength(5);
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
