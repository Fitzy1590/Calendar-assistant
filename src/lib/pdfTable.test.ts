import { describe, expect, it } from "vitest";
import { checkAgainstSummary, checkMessage } from "./finance/statementCheck";
import { itemsToLines, parsePdfTable, parseSummary, type PdfItem } from "./pdfTable";

const it_ = (str: string, x: number, end: number, y: number, page = 1): PdfItem => ({ str, x, end, y, page });
const head = (page = 1): PdfItem[] => [
  it_("Date", 58, 80, 700, page),
  it_("Description", 184, 240, 700, page),
  it_("Withdrawal", 477, 532, 700, page),
  it_("Deposit", 605, 643, 700, page),
  it_("Balance", 728, 768, 700, page),
];

// Wrapped descriptions: the date and amounts sit on the row's middle line, not on a description line.
const page1 = (): PdfItem[] => [
  ...head(),
  it_("DEBIT CARD PURCHASE SHOP ONE", 184, 360, 656),
  it_("ORDER 1111111111 AUS", 184, 340, 644),
  it_("27 Nov 2026", 58, 120, 650),
  it_("-$88.91", 495, 532, 650),
  it_("$927.16", 730, 768, 650),
  it_("DEPOSIT 1234567 FLATMATE Rent", 184, 400, 606),
  it_("(25.11.26)", 184, 230, 594),
  it_("26 Nov 2026", 58, 120, 600),
  it_("$486.25", 610, 643, 600),
  it_("$1,020.87", 722, 768, 600),
  it_("DEBIT CARD PURCHASE GAMEHUB", 184, 380, 556),
  it_("INC PO PHOENIX USA USD 15.99", 184, 420, 544),
  it_("incl. Foreign Transaction Fee AUD $0.72", 184, 430, 532),
  it_("25 Nov 2026", 58, 120, 544),
  it_("-$24.90", 495, 532, 544),
  it_("$331.81", 730, 768, 544),
  it_("Copyright © 2025 Westpac Banking Corporation", 50, 260, 40),
  it_("Page 1 of 18", 690, 776, 20),
];

describe("parsePdfTable", () => {
  it("reads wrapped rows, signs from the column, and the running balance", () => {
    expect(parsePdfTable(page1())).toEqual([
      { date: "2026-11-27", amount: -88.91, description: "DEBIT CARD PURCHASE SHOP ONE ORDER 1111111111 AUS", balance: 927.16 },
      { date: "2026-11-26", amount: 486.25, description: "DEPOSIT 1234567 FLATMATE Rent (25.11.26)", balance: 1020.87 },
      {
        date: "2026-11-25",
        amount: -24.9,
        description: "DEBIT CARD PURCHASE GAMEHUB INC PO PHOENIX USA USD 15.99 incl. Foreign Transaction Fee AUD $0.72",
        balance: 331.81,
      },
    ]);
  });
  it("reads every page that has the header", () => {
    const p2 = page1().map((i) => ({ ...i, page: 2 }));
    expect(parsePdfTable([...page1(), ...p2])?.length).toBe(6);
  });
  it("returns null when there is no Withdrawal/Deposit table", () => {
    expect(parsePdfTable([it_("03 Nov", 10, 40, 500), it_("COLES", 60, 90, 500), it_("45.20", 200, 230, 500)])).toBeNull();
  });
});

describe("parseSummary", () => {
  const lines = itemsToLines([
    it_("Start Balance", 445, 530, 456),
    it_("+$1,000.00", 700, 768, 456),
    it_("Total Withdrawals", 445, 553, 495),
    it_("-$2,000.50", 690, 768, 495),
    it_("Total Deposits", 445, 530, 535),
    it_("+$1,900.25", 690, 768, 535),
    it_("End Balance", 445, 520, 574),
    it_("+$899.75", 700, 768, 574),
  ]);
  it("reads the printed totals", () => {
    expect(parseSummary(lines)).toEqual({ startCents: 100000, endCents: 89975, outCents: 200050, inCents: 190025 });
  });
});

describe("checkAgainstSummary", () => {
  const s = { outCents: 11391, inCents: 48625 };
  const rows = [
    { date: "2026-11-27", amount: -88.91, description: "A" },
    { date: "2026-11-26", amount: 486.25, description: "B" },
  ];
  it("passes when the lines add up to the bank totals", () => {
    const c = checkAgainstSummary([...rows, { date: "2026-11-25", amount: -25, description: "C" }], s);
    expect(c.ok).toBe(true);
    expect(checkMessage(c)).toContain("match");
  });
  it("says how much is missing", () => {
    const c = checkAgainstSummary(rows, s);
    expect(c.ok).toBe(false);
    expect(c.missingOutCents).toBe(2500);
    expect(checkMessage(c)).toContain("$25.00 of withdrawals");
  });
  it("stays quiet when the file has no totals", () => {
    expect(checkMessage(checkAgainstSummary(rows, undefined))).toBe("");
  });
});
