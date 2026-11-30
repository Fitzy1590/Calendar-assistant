import { describe, expect, it } from "vitest";
import { autoCategory, breakdown } from "./categorise";
import { findRecurring } from "./recurring";
import { toRows } from "./statementImport";

const t = (date: string, amount: number, description: string) => ({ date, amount, description });

describe("Westpac-style descriptions", () => {
  it("keeps own-account transfers out of income and spending, but not Osko from other people", () => {
    expect(autoCategory("DEPOSIT ONLINE 1000001 TFR Westpac eSa", 300000)).toBe("Transfers");
    expect(autoCategory("WITHDRAWAL MOBILE 1000002 TFR Westpac Cho", -5000)).toBe("Transfers");
    expect(autoCategory("DEPOSIT-OSKO PAYMENT 1000003 PAT EXAMPLE Rent", 28500)).toBe("Income");
    expect(autoCategory("WITHDRAWAL-OSKO PAYMENT 1000004 P EXAMPLE", -7000)).toBe("Payments to people");
  });
  it("sorts BPAY strata as housing, not cash", () => {
    expect(autoCategory("WITHDRAWAL ONLINE 1000005 BPAY DEFT PAYME Strata", -100000)).toBe("Housing");
  });
  it("ignores the foreign fee text when picking a type", () => {
    expect(autoCategory("DEBIT CARD PURCHASE ANTHROPIC SAN FRANCISC USA USD 20.00 incl. Foreign Transaction Fee AUD $1.00", -3000)).toBe(
      "Subscriptions",
    );
  });
  it("knows common shops", () => {
    expect(autoCategory("DEBIT CARD PURCHASE PAYPAL *YOUFOODZ 1111111111 AUS", -9000)).toBe("Groceries");
    expect(autoCategory("DEBIT CARD PURCHASE Chargefox Sydney AUS", -4000)).toBe("Transport");
  });
});

describe("breakdown money in", () => {
  const rows = toRows([
    t("2026-11-06", 1500, "DEPOSIT ONLINE 1000006 TFR Westpac eSa"),
    t("2026-11-12", 285, "DEPOSIT-OSKO PAYMENT 1000007 PAT EXAMPLE Rent"),
    t("2026-11-13", -20, "DEBIT CARD PURCHASE COLES 1"),
  ]);
  it("counts only other people's money as income and reports own transfers apart", () => {
    const b = breakdown(rows, "2026-11");
    expect(b.incomeCents).toBe(28500);
    expect(b.transfersInCents).toBe(150000);
    expect(b.income.map((i) => i.totalCents)).toEqual([28500]);
  });
});

describe("findRecurring", () => {
  const weekly = ["2026-10-02", "2026-10-09", "2026-10-16", "2026-10-23", "2026-10-30", "2026-11-06"].map((d) =>
    t(d, 285, "DEPOSIT-OSKO PAYMENT 1000007 PAT EXAMPLE Rent"),
  );
  const monthly = ["2026-08-11", "2026-09-11", "2026-10-11", "2026-11-11"].map((d, i) =>
    t(d, -80, `DEBIT CARD PURCHASE TELCO ONE SYDNEY AUS ${i}`),
  );
  const rows = toRows([
    ...weekly,
    ...monthly,
    t("2026-11-06", 1500, "DEPOSIT ONLINE 1000006 TFR Westpac eSa"),
    t("2026-10-06", 1500, "DEPOSIT ONLINE 1000008 TFR Westpac eSa"),
  ]);
  const found = findRecurring(rows);
  it("finds a weekly payday and a monthly bill, and no transfers", () => {
    const pay = found.find((f) => f.kind === "income");
    expect(pay).toMatchObject({ cents: 28500, cadence: "weekly", every: "weekly" });
    expect(found.find((f) => f.kind === "bill")).toMatchObject({ cents: 8000, cadence: "monthly", every: "monthly" });
    expect(found.some((f) => f.cents === 150000)).toBe(false);
  });
  it("puts a known streaming service under subscriptions", () => {
    const r = toRows(["2026-09-09", "2026-10-09", "2026-11-09"].map((d) => t(d, -17.99, "DEBIT CARD PURCHASE PARAMOUNT+ SYDNEY AUS")));
    expect(findRecurring(r)[0]).toMatchObject({ kind: "subscription", cents: 1799 });
  });
});
