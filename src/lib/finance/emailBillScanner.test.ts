import { describe, expect, it } from "vitest";
import { scanBillText } from "./emailBillScanner";

const at = new Date(2026, 11, 10);

describe("scanBillText", () => {
  it("Origin BPAY bill", () => {
    const r = scanBillText(
      "Your Origin Energy bill",
      "Origin Energy <no-reply@origin.example>",
      "Amount due $240.00. Due 23/12/2026. Pay with BPAY biller code 1234 reference 9876 5432 1",
      at,
    );
    expect(r).toMatchObject({
      vendor: "Origin Energy",
      cents: 24000,
      due: "2026-12-23",
      method: "bpay",
      reference: "biller 1234 ref 9876 5432 1",
    });
  });
  it("direct debit bill is automatic", () => {
    const r = scanBillText("AGL bill", "AGL", "Total $98.50 will be debited from your account on 5 January 2027", at);
    expect(r).toMatchObject({ vendor: "AGL", cents: 9850, method: "direct_debit", due: undefined });
  });
  it("strata transfer with reference", () => {
    const r = scanBillText(
      "Strata levy notice",
      "Manager",
      "Levy $1,250.00 due 30 December 2026. Pay by bank transfer, BSB 062-000. Payment reference: 445566",
      at,
    );
    expect(r).toMatchObject({ vendor: "Strata", cents: 125000, due: "2026-12-30", method: "transfer", reference: "445566" });
  });
  it("unknown vendor falls back to sender, empty fields stay empty", () => {
    expect(scanBillText("Hi", "Bob <bob@x.example>", "no money here", at)).toEqual({
      vendor: "Bob",
      method: "unknown",
      cents: undefined,
      due: undefined,
      reference: undefined,
    });
  });
});
