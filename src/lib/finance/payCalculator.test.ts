import { describe, expect, it } from "vitest";
import { commitmentShare, fixedCommitments, groupOf, nextPaydays, payCycles } from "./payCalculator";
import type { Schedule, TxnRow } from "./types";

const pay = (date: string, i: number): TxnRow => ({ id: `p${i}`, date, cents: 245000, desc: "SALARY ACME PTY LTD" });
const sch = (name: string, cents: number, every: Schedule["every"], kind: Schedule["kind"] = "bill"): Schedule => ({
  id: name,
  accountId: "a",
  name,
  kind,
  cents,
  start: "2026-12-01",
  every,
});

describe("payCycles", () => {
  it("finds a fortnightly net pay", () => {
    const rows = [0, 14, 28, 42].map((d, i) => pay(new Date(Date.UTC(2026, 9, 2 + d)).toISOString().slice(0, 10), i));
    const c = payCycles(rows);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ cents: 245000, every: "fortnightly", monthlyCents: Math.round((245000 * 26) / 12) });
  });
  it("no repeating credit, no cycle", () => expect(payCycles([pay("2026-10-02", 0)])).toEqual([]));
});

describe("fixedCommitments", () => {
  it("groups and totals per month", () => {
    const c = fixedCommitments([
      sch("Rent", 200000, "fortnightly"),
      sch("Strata levy", 120000, "yearly"),
      sch("Origin Energy", 24000, "monthly"),
      sch("Water", 9000, "monthly"),
      sch("Novated lease", 80000, "monthly"),
      sch("Gym", 5000, "monthly"),
      sch("One off rates", 1, "once"),
    ]);
    expect(c.map((x) => x.group)).toEqual(["Housing", "Strata", "Novated lease", "Utilities"]);
    expect(c[3].monthlyCents).toBe(33000);
    expect(c[1].monthlyCents).toBe(10000);
  });
  it("order of the group rules: strata levy is Strata, not Utilities", () => expect(groupOf("Strata levy")).toBe("Strata"));
  it("share", () => expect(commitmentShare([{ group: "Housing", monthlyCents: 50000, items: [] }], 200000)).toBe(25));
  it("share with no income", () => expect(commitmentShare([{ group: "Housing", monthlyCents: 50000, items: [] }], 0)).toBe(0));
});

describe("nextPaydays", () => {
  it("lists upcoming paydays", () => {
    const p = nextPaydays([{ ...sch("Pay", 245000, "fortnightly", "income"), start: "2026-12-04" }], "2026-12-20", 20);
    expect(p.map((x) => x.date)).toEqual(["2026-12-18", "2027-01-01"].filter((d) => d >= "2026-12-20"));
  });
});
