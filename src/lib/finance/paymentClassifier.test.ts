import { describe, expect, it } from "vitest";
import { classifyMethod, classifyStatementLine, isManual, manualWarnings } from "./paymentClassifier";
import type { Schedule } from "./types";

const bill = (o: Partial<Schedule>): Schedule => ({
  id: "b1",
  accountId: "a",
  name: "Electricity",
  kind: "bill",
  cents: 24000,
  start: "2026-12-23",
  every: "once",
  method: "bpay",
  ...o,
});

describe("classifyMethod", () => {
  it("reads BPAY, transfer, direct debit, autopay", () => {
    expect(classifyMethod("Pay with BPAY biller code 1234")).toBe("bpay");
    expect(classifyMethod("Pay by bank transfer BSB 062-000")).toBe("transfer");
    expect(classifyMethod("Your bill will be debited on 5 Jan")).toBe("direct_debit");
    expect(classifyMethod("Auto-pay is on, card on file")).toBe("card_autopay");
    expect(classifyMethod("Your Netflix membership")).toBe("card_autopay");
    expect(classifyMethod("Hello")).toBe("unknown");
  });
  it("direct debit wins over a BPAY footer", () => {
    expect(classifyMethod("Direct debit on 5 Jan. BPAY also available, biller code 1")).toBe("direct_debit");
  });
  it("statement lines", () => {
    expect(classifyStatementLine("BPAY ORIGIN ENERGY")).toBe("bpay");
    expect(classifyStatementLine("DIRECT DEBIT AGL")).toBe("direct_debit");
    expect(classifyStatementLine("SPOTIFY P1234")).toBe("card_autopay");
    expect(isManual("bpay") && isManual("transfer") && !isManual("unknown") && !isManual(undefined)).toBe(true);
  });
});

describe("manualWarnings", () => {
  it("amber at 3 days, red at 1 day and today", () => {
    expect(manualWarnings([bill({})], "2026-12-20")[0].level).toBe("amber");
    expect(manualWarnings([bill({})], "2026-12-20")[0].label).toBe("Manual BPAY due in 3 days: Electricity ($240.00)");
    const r = manualWarnings([bill({})], "2026-12-22")[0];
    expect(r.level).toBe("red");
    expect(r.label).toBe("Action required: Electricity manual BPAY due tomorrow ($240.00)");
    expect(manualWarnings([bill({})], "2026-12-23")[0].label).toContain("due today");
  });
  it("nothing 4 days out", () => expect(manualWarnings([bill({})], "2026-12-19")).toEqual([]));
  it("skips automatic, unknown, missing method and income", () => {
    for (const m of ["direct_debit", "card_autopay", "unknown", undefined] as const)
      expect(manualWarnings([bill({ method: m })], "2026-12-22")).toEqual([]);
    expect(manualWarnings([bill({ kind: "income" })], "2026-12-22")).toEqual([]);
  });
  it("overdue one-off stays red; overdue repeat does not", () => {
    expect(manualWarnings([bill({})], "2026-12-25")[0]).toMatchObject({ level: "red", days: -2 });
    expect(manualWarnings([bill({ every: "monthly", start: "2026-11-20" })], "2026-12-25")).toEqual([]);
  });
});

describe("manualBillsInRange", () => {
  it("marks farther bills later", async () => {
    const { manualBillsInRange } = await import("./paymentClassifier");
    const r = manualBillsInRange([bill({ start: "2026-12-30" })], "2026-12-20", "2026-12-31");
    expect(r[0]).toMatchObject({ level: "later", days: 10 });
  });
});
