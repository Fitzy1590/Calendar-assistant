import { describe, expect, it } from "vitest";
import { financialYear, taxCsv, taxGroupOf, taxSummary } from "./taxVault";
import type { TxnRow } from "./types";

const t = (id: string, date: string, cents: number, desc: string, tax?: string): TxnRow => ({ id, date, cents, desc, tax });

describe("tax vault", () => {
  it("financial year edges", () => {
    expect(financialYear("2026-06-30")).toBe(2026);
    expect(financialYear("2026-07-01")).toBe(2027);
    expect(financialYear("2026-12-20")).toBe(2027);
  });
  it("guesses groups and respects your choice", () => {
    expect(taxGroupOf(t("1", "2026-08-01", -9900, "LINKEDIN PREMIUM"))).toBe("Professional subscriptions");
    expect(taxGroupOf(t("2", "2026-08-01", -9900, "LINKT TOLL"))).toBe("Novated lease / car");
    expect(taxGroupOf(t("3", "2026-08-01", -9900, "ORIGIN ENERGY"))).toBe("Home office");
    expect(taxGroupOf(t("4", "2026-08-01", -9900, "LINKEDIN", "none"))).toBeNull();
    expect(taxGroupOf(t("5", "2026-08-01", -9900, "WOOLWORTHS", "Work expenses"))).toBe("Work expenses");
    expect(taxGroupOf(t("6", "2026-08-01", 9900, "LINKEDIN refund"))).toBeNull();
    expect(taxGroupOf(t("7", "2026-08-01", -9900, "WOOLWORTHS"))).toBeNull();
  });
  it("summary is per financial year and csv escapes quotes", () => {
    const s = taxSummary(
      [t("1", "2026-08-01", -9900, 'LINKEDIN "PRO"'), t("2", "2026-05-01", -5000, "LINKEDIN"), t("3", "2026-09-01", -1050, "ORIGIN")],
      2027,
    );
    expect(s.totalCents).toBe(10950);
    expect(s.byGroup.map((g) => g.group)).toEqual(["Home office", "Professional subscriptions"]);
    const csv = taxCsv(s);
    expect(csv).toContain('"LINKEDIN ""PRO"""');
    expect(csv).toContain("Total,2,109.50,");
  });
});
