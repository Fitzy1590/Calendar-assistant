import { describe, expect, it } from "vitest";
import { autoCategory, breakdown, categoryOf, monthsOf, withCategory } from "./categorise";
import { toRows } from "./statementImport";
import type { TxnRow } from "./types";

const row = (date: string, cents: number, desc: string, category?: string): TxnRow => ({
  id: `${date}${desc}${cents}`,
  date,
  cents,
  desc,
  category,
});

describe("categorise", () => {
  it("guesses the type of spending from the description", () => {
    const cases: [string, string][] = [
      ["WOOLWORTHS 1234 SYDNEY", "Groceries"],
      ["UBER *EATS HELP.UBER.COM", "Eating out"],
      ["UBER TRIP SYDNEY", "Transport"],
      ["CALTEX WOOLLOOMOOLOO", "Transport"],
      ["NETFLIX.COM", "Subscriptions"],
      ["TELSTRA BILL PAYMENT", "Bills & utilities"],
      ["CHEMIST WAREHOUSE", "Health"],
      ["MONTHLY ACCOUNT KEEPING FEE", "Fees & interest"],
      ["ATM WITHDRAWAL CBD", "Cash"],
      ["RENT 12 SMITH ST", "Housing"],
      ["BUNNINGS 456", "Shopping"],
      ["SOME UNKNOWN SHOP", "Other"],
    ];
    for (const [d, want] of cases) expect([d, autoCategory(d, -1000)]).toEqual([d, want]);
  });

  it("treats money in as income, and own-account moves as transfers", () => {
    expect(autoCategory("SALARY ACME PTY LTD", 200000)).toBe("Income");
    expect(autoCategory("TRANSFER FROM SAVINGS", 5000)).toBe("Transfers");
    expect(autoCategory("TRANSFER TO SAVINGS", -5000)).toBe("Transfers");
  });

  it("lets the person's choice win, and ignores a category it doesn't know", () => {
    expect(categoryOf(row("2026-11-03", -1000, "WOOLWORTHS", "Shopping"))).toBe("Shopping");
    expect(categoryOf(row("2026-11-03", -1000, "WOOLWORTHS", "nonsense"))).toBe("Groceries");
  });

  it("moves every line from one merchant and only the lines that change", () => {
    const rows = [
      row("2026-11-01", -1000, "KMART 123"),
      row("2026-11-08", -2000, "KMART 456"),
      row("2026-11-09", -500, "WOOLWORTHS 1", "Shopping"),
    ];
    const key = "kmart";
    const out = withCategory(rows, key, "Entertainment");
    expect(out.map((r) => r.desc)).toEqual(["KMART 123", "KMART 456"]);
    expect(out.every((r) => r.category === "Entertainment")).toBe(true);
    expect(withCategory(out, key, "Entertainment")).toEqual([]);
  });

  it("totals a month by type, leaves transfers out and splits needs from wants", () => {
    const rows = [
      row("2026-11-02", -10000, "WOOLWORTHS 1"),
      row("2026-11-09", -5000, "COLES 2"),
      row("2026-11-03", -2299, "NETFLIX.COM"),
      row("2026-11-04", -4000, "SOME UNKNOWN SHOP"),
      row("2026-11-05", 300000, "SALARY ACME"),
      row("2026-11-06", -50000, "TRANSFER TO SAVINGS"),
      row("2026-10-30", -9999, "WOOLWORTHS 1"),
    ];
    const b = breakdown(rows, "2026-11");
    expect(b.spent.map((c) => [c.category, c.totalCents])).toEqual([
      ["Groceries", 15000],
      ["Other", 4000],
      ["Subscriptions", 2299],
    ]);
    expect(b.spentCents).toBe(21299);
    expect(b.incomeCents).toBe(300000);
    expect(b.needsCents).toBe(15000);
    expect(b.wantsCents).toBe(2299);
    expect(b.spent[0].merchants).toHaveLength(2);
    expect(breakdown(rows, "all").spentCents).toBe(21299 + 9999);
  });

  it("lists months newest first", () => {
    expect(monthsOf([row("2026-09-01", -1, "a"), row("2026-11-01", -1, "b"), row("2026-11-20", -1, "c")])).toEqual(["2026-11", "2026-09"]);
  });

  it("keeps the category field when rows are rebuilt from a statement", () => {
    expect(toRows([{ date: "2026-11-01", amount: -5, description: "COLES" }])[0].category).toBeUndefined();
  });
});
