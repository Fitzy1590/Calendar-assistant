import { describe, expect, it } from "vitest";
import { holidayEvents, holidayYears, isHolidayEvent, SA_HOLIDAYS } from "./holidays";

describe("South Australian public holidays", () => {
  it("covers 2026 and 2027", () => {
    expect(holidayYears()).toEqual([2026, 2027]);
  });

  it("has the 2026 Christmas, Proclamation Day and substitute days", () => {
    const dates = SA_HOLIDAYS.filter((h) => h.date.startsWith("2026-12")).map((h) => h.date);
    expect(dates).toEqual(["2026-12-25", "2026-12-26", "2026-12-28"]);
  });

  it("has the 2027 Christmas and Proclamation Day substitutes", () => {
    const dates = SA_HOLIDAYS.filter((h) => h.date.startsWith("2027-12")).map((h) => h.date);
    expect(dates).toEqual(["2027-12-25", "2027-12-26", "2027-12-27", "2027-12-28"]);
  });

  it("makes read-only all-day events that do not clash with each other", () => {
    const evs = holidayEvents();
    expect(evs).toHaveLength(SA_HOLIDAYS.length);
    const xmas = evs.find((e) => e.id === "holiday:2026-12-25")!;
    expect(xmas).toMatchObject({ title: "Christmas Day", allDay: true, start: "2026-12-25T00:00", end: "2026-12-26T00:00" });
    expect(evs.every((e) => isHolidayEvent(e))).toBe(true);
    expect(new Set(evs.map((e) => e.id)).size).toBe(evs.length);
  });
});
