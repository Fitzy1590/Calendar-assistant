import { describe, expect, it } from "vitest";
import { digestsFor, dueOn, inWindow } from "./dailyDigest";
import type { Reminder } from "./reminders";

const r = (kind: Reminder["kind"], title: string, at: string): Reminder => ({
  key: title,
  kind,
  title,
  detail: "",
  at: new Date(at),
  refId: title,
});
const now = new Date("2026-12-14T08:00");

describe("daily digest", () => {
  const items = [
    r("task", "Old task", "2026-12-10T08:00"),
    r("task", "Pay rent", "2026-12-14T08:00"),
    r("event", "Dentist", "2026-12-15T09:30"),
  ];
  it("today holds overdue tasks and today's items, not tomorrow's", () => {
    expect(dueOn(items, now, now).map((x) => x.title)).toEqual(["Old task", "Pay rent"]);
    expect(dueOn(items, new Date("2026-12-15T00:00"), now).map((x) => x.title)).toEqual(["Dentist"]);
  });
  it("builds one digest per busy day and skips empty days", () => {
    const d = digestsFor(items, now, 7);
    expect(d.map((x) => x.day)).toEqual(["2026-12-14", "2026-12-15"]);
    expect(d[0].title).toBe("Due Monday 14 Dec: 2 items");
    expect(d[0].body).toBe("Task: Old task\nTask: Pay rent");
  });
  it("caps the lines and says how many more", () => {
    const many = Array.from({ length: 9 }, (_, i) => r("task", `t${i}`, "2026-12-14T08:00"));
    expect(digestsFor(many, now, 1)[0].body.split("\n").pop()).toBe("+3 more");
  });
  it("the window is from <= hour < to", () => {
    expect(inWindow(new Date("2026-12-14T09:59"), 10, 14)).toBe(false);
    expect(inWindow(new Date("2026-12-14T10:00"), 10, 14)).toBe(true);
    expect(inWindow(new Date("2026-12-14T14:00"), 10, 14)).toBe(false);
  });
});
