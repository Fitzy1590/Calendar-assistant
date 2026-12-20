import { describe, expect, it } from "vitest";
import { billCountdown } from "./billCountdown";
import type { FinAccount, Schedule } from "./types";

const acct: FinAccount = { id: "a", name: "Everyday", openingCents: 50000, asOf: "2026-12-20" };
const bill: Schedule = {
  id: "b",
  accountId: "a",
  name: "Strata",
  kind: "bill",
  cents: 125000,
  start: "2026-12-23",
  every: "once",
  method: "transfer",
};
const pay: Schedule = { id: "p", accountId: "a", name: "Pay", kind: "income", cents: 245000, start: "2026-12-25", every: "fortnightly" };

describe("billCountdown", () => {
  it("short when the bill lands before payday", () => {
    const [r] = billCountdown([acct], [bill, pay], "2026-12-20", 25000);
    expect(r.safety).toBe("short");
    expect(r.balanceAfterCents).toBe(-75000);
    expect(r.paydayBeforeBill).toBe(false);
    expect(r.nextPayday?.days).toBe(5);
  });
  it("safe when payday lands first", () => {
    const early = { ...pay, start: "2026-12-22" };
    const [r] = billCountdown([acct], [bill, early], "2026-12-20", 25000);
    expect(r).toMatchObject({ safety: "safe", paydayBeforeBill: true, balanceAfterCents: 170000 });
  });
  it("tight below the buffer", () => {
    const [r] = billCountdown([{ ...acct, openingCents: 140000 }], [bill], "2026-12-20", 25000);
    expect(r.safety).toBe("tight");
  });
  it("ignores automatic bills", () => {
    expect(billCountdown([acct], [{ ...bill, method: "direct_debit" }], "2026-12-20", 25000)).toEqual([]);
  });
});
