import { describe, expect, it } from "vitest";
import { AMAZON, merchantReport, UBER_EATS } from "./merchantAnalytics";
import type { TxnRow } from "./types";

const t = (date: string, cents: number, desc: string): TxnRow => ({ id: date + desc + cents, date, cents, desc });

describe("merchantReport", () => {
  const rows = [
    t("2026-09-03", -3250, "UBER *EATS SYDNEY"),
    t("2026-09-20", -4100, "UBER *EATS SYDNEY"),
    t("2026-11-02", -2800, "UBER EATS HELP.UBER.COM"),
    t("2026-11-02", -999, "UBER ONE MEMBERSHIP"),
    t("2026-11-05", 500, "UBER EATS REFUND"),
    t("2026-10-01", -5000, "WOOLWORTHS"),
  ];
  it("uber eats: orders, months with none, fees, refunds", () => {
    const r = merchantReport(rows, UBER_EATS)!;
    expect(r).toMatchObject({
      orders: 3,
      totalCents: 10150,
      avgCents: 3383,
      feeCents: 999,
      refundCents: 500,
      biggestCents: 4100,
      ordersPerMonth: 1,
    });
    expect(r.perMonth.map((m) => [m.month, m.orders])).toEqual([
      ["2026-09", 2],
      ["2026-10", 0],
      ["2026-11", 1],
    ]);
  });
  it("amazon, prime kept out of orders", () => {
    const r = merchantReport(
      [t("2026-12-01", -1999, "AMAZON AU MARKETPLACE"), t("2026-12-09", -2999, "AMZN Mktp AU"), t("2026-12-10", -999, "AMAZON PRIME AU")],
      AMAZON,
    )!;
    expect(r).toMatchObject({ orders: 2, totalCents: 4998, ordersPerMonth: 2 });
  });
  it("null when the merchant never appears", () => expect(merchantReport(rows, AMAZON)).toBeNull());
});
