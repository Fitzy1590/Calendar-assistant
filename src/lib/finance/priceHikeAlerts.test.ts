import { describe, expect, it } from "vitest";
import { priceHikes } from "./priceHikeAlerts";
import type { TxnRow } from "./types";

const t = (date: string, cents: number, desc: string): TxnRow => ({ id: date + desc, date, cents: -cents, desc });
const monthly = (desc: string, amounts: number[]) => amounts.map((a, i) => t(`2026-${String(7 + i).padStart(2, "0")}-05`, a, desc));

describe("priceHikes", () => {
  it("flags a subscription more than 3% above baseline", () => {
    const r = priceHikes(monthly("SPOTIFY P1A2B3", [1299, 1299, 1299, 1399]));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ baselineCents: 1299, latestCents: 1399, percent: 8, usageBill: false });
  });
  it("exactly 3% is not a hike", () => expect(priceHikes(monthly("NETFLIX.COM", [1000, 1000, 1000, 1030]))).toEqual([]));
  it("usage bills need 10%", () => {
    expect(priceHikes(monthly("ORIGIN ENERGY", [20000, 21000, 20500, 22000]))).toEqual([]);
    expect(priceHikes(monthly("ORIGIN ENERGY", [20000, 20000, 20000, 23000]))[0]).toMatchObject({ percent: 15, usageBill: true });
  });
  it("needs history", () => expect(priceHikes(monthly("SPOTIFY", [1299, 1499]))).toEqual([]));
  it("ignores money in", () =>
    expect(priceHikes(monthly("SPOTIFY", [1299, 1299, 1299, 1499]).map((r) => ({ ...r, cents: -r.cents })))).toEqual([]));
});
