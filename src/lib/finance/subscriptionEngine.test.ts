import { describe, expect, it } from "vitest";
import { brandFor } from "./brandIcons";
import { subscriptionTiles, totalMonthly } from "./subscriptionEngine";
import type { SubRecord } from "./subscriptionTracker";

const rec = (o: Partial<SubRecord>): SubRecord => ({
  id: "s",
  name: "Netflix",
  cents: 2299,
  cadence: "monthly",
  nextDate: "2026-12-25",
  ...o,
});

describe("subscription tiles", () => {
  it("brand, cancel link, guide, hike, order", () => {
    const t = subscriptionTiles([rec({ id: "a", name: "Local gym", cents: 1000 }), rec({ id: "b", previousCents: 1699 })], "2026-12-20");
    expect(t.map((x) => x.id)).toEqual(["b", "a"]);
    expect(t[0]).toMatchObject({ daysToRenewal: 5, hikePercent: 35 });
    expect(t[0].brand?.title).toBe("Netflix");
    expect(t[0].cancelUrl).toContain("netflix.com");
    expect(t[0].guide.steps.length).toBeGreaterThan(2);
    expect(t[1].brand).toBeNull();
    expect(t[1].cancelUrl).toBeUndefined();
    expect(totalMonthly(t)).toBe(3299);
  });
  it("exactly 3% is not a hike", () => {
    expect(subscriptionTiles([rec({ cents: 1030, previousCents: 1000 })], "2026-12-20")[0].hikePercent).toBeUndefined();
  });
  it("brands: known and unknown", () => {
    expect(brandFor("Spotify Premium")?.path.length).toBeGreaterThan(20);
    expect(brandFor("Adobe Creative Cloud")).toBeNull();
  });
});
