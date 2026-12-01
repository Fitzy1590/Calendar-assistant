import { describe, expect, it } from "vitest";
import { currentBalance, nextCharge, summarise } from "./summary";
import { toRows } from "./statementImport";
import type { FinAccount, Schedule } from "./types";

const acct = (asOf: string, openingCents: number): FinAccount => ({ id: "a", name: "Everyday", openingCents, asOf });
const bill = (name: string, cents: number, start: string, every: Schedule["every"] = "monthly"): Schedule => ({
  id: name,
  accountId: "a",
  name,
  kind: "bill",
  cents,
  start,
  every,
});

describe("currentBalance", () => {
  const txns = toRows([
    { date: "2026-11-26", amount: -10, description: "A", balance: 90 },
    { date: "2026-11-27", amount: -20, description: "B", balance: 70 },
  ]);
  it("prefers a statement balance newer than the account balance", () => {
    expect(currentBalance([acct("2026-08-01", 80000)], txns)).toEqual({ balanceCents: 7000, asOf: "2026-11-27", source: "statement" });
  });
  it("uses the accounts when they are newer, and says so when there is nothing", () => {
    expect(currentBalance([acct("2026-11-30", 5000)], txns)).toMatchObject({ balanceCents: 5000, source: "accounts" });
    expect(currentBalance([], [])).toEqual({ balanceCents: 0, asOf: null, source: "none" });
  });
});

describe("nextCharge", () => {
  it("rolls a stale date forward by the rhythm", () => {
    expect(nextCharge({ nextDate: "2026-09-11", cadence: "monthly" }, "2026-11-30")).toBe("2026-12-11");
    expect(nextCharge({ nextDate: "2026-12-05", cadence: "monthly" }, "2026-11-30")).toBe("2026-12-05");
  });
});

describe("summarise", () => {
  const base = { accounts: [acct("2026-11-01", 100000)], txns: [], today: "2026-11-30", days: 14 };
  it("totals what is due soon and what is left, counting a subscription once", () => {
    const s = summarise({
      ...base,
      schedules: [bill("Rent", 50000, "2026-12-01"), bill("Telco", 8000, "2026-12-20"), bill("Streamer", 1799, "2026-12-05")],
      subs: [
        { id: "s", name: "Streamer", cents: 1799, cadence: "monthly", nextDate: "2026-12-05" },
        { id: "t", name: "Cloud", cents: 999, cadence: "monthly", nextDate: "2026-12-10" },
      ],
    });
    expect(s.upcoming.map((u) => [u.date, u.name])).toEqual([
      ["2026-12-01", "Rent"],
      ["2026-12-07", "Streamer"],
      ["2026-12-10", "Cloud"],
    ]);
    expect(s.dueCents).toBe(50000 + 1799 + 999);
    expect(s.leftCents).toBe(100000 - 52798);
    expect(s.billsMonthlyCents).toBe(50000 + 8000 + 1799);
    expect(s.subsMonthlyCents).toBe(1799 + 999);
  });
  it("goes negative when bills outweigh the balance", () => {
    expect(summarise({ ...base, schedules: [bill("Rent", 150000, "2026-12-01")], subs: [] }).leftCents).toBe(-50000);
  });
});
