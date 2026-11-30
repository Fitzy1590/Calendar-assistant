import type { Txn } from "../bankStatement";
import type { StatementSummary } from "../pdfTable";

/** Compares the lines read with the totals the bank printed on the report. Pure. */

export interface Check {
  checked: boolean;
  ok: boolean;
  lines: number;
  missingOutCents: number; // bank total minus what was read; positive = lines missing
  missingInCents: number;
}

export function checkAgainstSummary(txns: Txn[], s: StatementSummary | undefined): Check {
  const out = txns.reduce((a, t) => (t.amount < 0 ? a - Math.round(t.amount * 100) : a), 0);
  const inn = txns.reduce((a, t) => (t.amount > 0 ? a + Math.round(t.amount * 100) : a), 0);
  if (!s || s.outCents === undefined || s.inCents === undefined)
    return { checked: false, ok: true, lines: txns.length, missingOutCents: 0, missingInCents: 0 };
  const missingOutCents = s.outCents - out;
  const missingInCents = s.inCents - inn;
  return { checked: true, ok: missingOutCents === 0 && missingInCents === 0, lines: txns.length, missingOutCents, missingInCents };
}

const money = (c: number) => `$${(Math.abs(c) / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function checkMessage(c: Check): string {
  if (!c.checked) return "";
  if (c.ok) return " Totals match the bank's report.";
  const parts: string[] = [];
  if (c.missingOutCents) parts.push(`${money(c.missingOutCents)} ${c.missingOutCents > 0 ? "of withdrawals" : "too many withdrawals"}`);
  if (c.missingInCents) parts.push(`${money(c.missingInCents)} ${c.missingInCents > 0 ? "of deposits" : "too many deposits"}`);
  return ` Doesn't match the bank's totals: ${parts.join(" and ")} off, so some lines were missed or doubled.`;
}
