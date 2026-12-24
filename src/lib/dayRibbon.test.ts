import { describe, expect, it } from "vitest";
import { ribbonLayout } from "./dayRibbon";

const day = new Date(2026, 11, 24);
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m);
const item = (key: string, start: Date, end: Date) => ({ key, title: key, start, end });

describe("ribbonLayout", () => {
  it("shows 07:00 to 21:00 when the day is empty", () => {
    expect(ribbonLayout([], day)).toMatchObject({ first: 7, last: 21, lanes: 1 });
  });
  it("stacks overlapping items and reuses a free lane", () => {
    const r = ribbonLayout([item("a", at(24, 9), at(24, 11)), item("b", at(24, 10), at(24, 12)), item("c", at(24, 11), at(24, 12))], day);
    expect(r.blocks.map((b) => b.lane)).toEqual([0, 1, 0]);
    expect(r.lanes).toBe(2);
  });
  it("clips items that cross midnight and widens the range", () => {
    const r = ribbonLayout([item("late", at(23, 22), at(24, 1)), item("night", at(24, 23), at(25, 2))], day);
    expect(r.blocks.map((b) => [b.from, b.to])).toEqual([
      [0, 1],
      [23, 24],
    ]);
    expect([r.first, r.last]).toEqual([0, 24]);
  });
});
