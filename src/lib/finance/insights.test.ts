import { describe, expect, it } from "vitest";
import { balanceSeries, lowestPoint } from "./balance";
import { foreignOf, foreignSummary } from "./foreign";
import { peopleLedger } from "./ledger";
import { biggestChange, monthByMonth } from "./monthly";
import { repeatCharges } from "./repeats";
import { mergeImport, toRows } from "./statementImport";

const t = (date: string, amount: number, description: string, balance?: number) => ({ date, amount, description, balance });

describe("balanceSeries", () => {
  it("takes the last line of a day even when the file lists newest first", () => {
    // 05 Nov: 100 -> 90 (coffee) -> 60 (lunch); file order is newest first
    const rows = toRows([t("2026-11-05", -30, "LUNCH", 60), t("2026-11-05", -10, "COFFEE", 90), t("2026-11-04", 0.5, "INTEREST", 100)]);
    expect(balanceSeries(rows)).toEqual([
      { date: "2026-11-04", cents: 10000 },
      { date: "2026-11-05", cents: 6000 },
    ]);
  });
  it("ignores lines with no balance and finds the lowest day", () => {
    const rows = toRows([t("2026-11-02", -5, "A"), t("2026-11-03", -5, "B", 40), t("2026-11-04", 50, "C", 90)]);
    expect(lowestPoint(balanceSeries(rows))).toEqual({ date: "2026-11-03", cents: 4000 });
  });
});

describe("mergeImport", () => {
  it("adds new lines and fills in a missing balance without touching the person's category", () => {
    const old = [{ ...toRows([t("2026-11-03", -4, "COFFEE")])[0], category: "Eating out" }];
    const incoming = toRows([t("2026-11-03", -4, "COFFEE", 96), t("2026-11-04", -9, "LUNCH", 87)]);
    const out = mergeImport(old, incoming);
    expect(out).toHaveLength(2);
    expect(out.find((r) => r.desc === "COFFEE")).toMatchObject({ balanceCents: 9600, category: "Eating out" });
  });
  it("adds nothing when everything is already saved", () => {
    const rows = toRows([t("2026-11-03", -4, "COFFEE", 96)]);
    expect(mergeImport(rows, rows)).toEqual([]);
  });
});

describe("foreign", () => {
  const d = "DEBIT CARD PURCHASE SHOP US USD 15.99 incl. Foreign Transaction Fee AUD $0.72";
  it("reads the original amount and the fee", () => {
    expect(foreignOf(d)).toEqual({ currency: "USD", original: 15.99, feeCents: 72 });
    expect(foreignOf("DEBIT CARD PURCHASE COLES")).toBeNull();
  });
  it("totals fees for the month", () => {
    const rows = toRows([t("2026-11-02", -24, d), t("2026-11-09", -41, d.replace("0.72", "1.20")), t("2026-10-09", -9, d)]);
    expect(foreignSummary(rows, "2026-11")).toMatchObject({ count: 2, feeCents: 192, spentCents: 6500 });
  });
});

describe("repeatCharges", () => {
  it("flags the same shop and amount twice on one day, not on different days", () => {
    const rows = toRows([
      t("2026-11-12", -27, "DEBIT CARD PURCHASE BIGSHOP RETAIL SYDNEY AUS"),
      t("2026-11-12", -27, "DEBIT CARD PURCHASE BIGSHOP RETAIL SYDNEY AUS"),
      t("2026-11-13", -27, "DEBIT CARD PURCHASE BIGSHOP RETAIL SYDNEY AUS"),
      t("2026-11-12", -50, "DEBIT CARD PURCHASE BIGSHOP RETAIL SYDNEY AUS"),
    ]);
    expect(repeatCharges(rows)).toMatchObject([{ date: "2026-11-12", cents: 2700, count: 2 }]);
  });
});

describe("monthByMonth", () => {
  const rows = toRows([
    t("2026-10-05", -100, "DEBIT CARD PURCHASE COLES 1"),
    t("2026-10-06", 500, "DEPOSIT-OSKO PAYMENT 1000007 PAT EXAMPLE Rent"),
    t("2026-11-05", -60, "DEBIT CARD PURCHASE COLES 1"),
    t("2026-11-07", -90, "DEBIT CARD PURCHASE KMART 1"),
    t("2026-11-08", 900, "DEPOSIT ONLINE 1000001 TFR Westpac eSa"),
  ]);
  it("lists months oldest first and leaves own transfers out", () => {
    const m = monthByMonth(rows);
    expect(m.map((x) => [x.month, x.incomeCents, x.spentCents, x.netCents])).toEqual([
      ["2026-10", 50000, 10000, 40000],
      ["2026-11", 0, 15000, -15000],
    ]);
  });
  it("names the type that changed most", () => {
    const [a, b] = monthByMonth(rows);
    expect(biggestChange(a, b)).toEqual({ category: "Shopping", deltaCents: 9000 });
  });
});

describe("peopleLedger", () => {
  it("groups Osko money by person with monthly in and out", () => {
    const rows = toRows([
      t("2026-10-02", 285, "DEPOSIT-OSKO PAYMENT 1000007 PAT EXAMPLE Rent"),
      t("2026-11-02", 285, "DEPOSIT-OSKO PAYMENT 1000009 PAT EXAMPLE Rent + Internet"),
      t("2026-11-03", -60, "WITHDRAWAL-OSKO PAYMENT 1000004 PAT EXAMPLE"),
      t("2026-11-04", -9, "DEBIT CARD PURCHASE COLES 1"),
    ]);
    const [p, ...rest] = peopleLedger(rows);
    expect(rest).toEqual([]);
    expect(p).toMatchObject({ name: "Pat Example", inCents: 57000, outCents: 6000, count: 3, lastDate: "2026-11-03" });
    expect(p.months.map((m) => m.month)).toEqual(["2026-11", "2026-10"]);
  });
});
