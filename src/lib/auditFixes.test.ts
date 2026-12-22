import { describe, expect, it } from "vitest";
import { parsePdfLines } from "./bankStatement";
import { parseDateRange, parseWhen } from "./nlp";
import { occurrences } from "./recurrence";
import type { CalEvent } from "../types";

const now = new Date(2026, 11, 22, 10, 0);

describe("audit fixes", () => {
  it("reads PDF amounts without a thousands comma", () => {
    expect(parsePdfLines(["01/12/2026 RENT 1850.00 5000.00"])[0]).toMatchObject({ description: "RENT" });
  });
  it("keeps a span that is already under way in this year", () => {
    expect(parseDateRange("leave from 21 Dec to 25 Dec", now)!.from.getFullYear()).toBe(2026);
  });
  it("reads 'day after tomorrow' and 'tonight at 8'", () => {
    expect(parseWhen("dentist day after tomorrow", now).date!.getDate()).toBe(24);
    expect(parseWhen("dinner tonight at 8", now).hour).toBe(20);
  });
  it("keeps a weekly all-day event to one day over a DST change", () => {
    const ev = { id: "a", title: "x", start: "2026-09-06T00:00", end: "2026-09-07T00:00", allDay: true, recurrence: { freq: "weekly" } };
    for (const o of occurrences(ev as CalEvent, new Date(2026, 8, 1), new Date(2027, 3, 30))) expect(o.end.getHours()).toBe(0);
  });
});
