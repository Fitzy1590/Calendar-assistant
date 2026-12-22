import { parseAmount, parseDate, type Txn } from "./bankStatement";

/** Reads bank PDFs laid out as a table with separate Withdrawal and Deposit columns and wrapped descriptions. Pure. */

export interface PdfItem {
  str: string;
  x: number; // left edge
  end: number; // right edge
  y: number; // baseline, larger = higher on the page
  page: number;
}

export interface StatementSummary {
  startCents?: number;
  endCents?: number;
  outCents?: number; // total withdrawals, positive
  inCents?: number; // total deposits, positive
}

const MONEY = /^[-+]?\(?\$?\s?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}\)?$/;
const OUT_HEAD = /^(withdrawals?|debits?|paid out|money out)$/i;
const IN_HEAD = /^(deposits?|credits?|paid in|money in)$/i;
const DESC_HEAD = /^(description|details|narrative)$/i;
const FOOTER = /^(copyright|abn |date created|page \d+ of \d+)/i;
const cents = (n: number) => Math.round(n * 100);

/** Items on one baseline joined left to right, top of page first. */
export function itemsToLines(items: PdfItem[]): string[] {
  const out: string[] = [];
  const pages = [...new Set(items.map((i) => i.page))].sort((a, b) => a - b);
  for (const p of pages) {
    const rows: { y: number; parts: PdfItem[] }[] = [];
    for (const it of items.filter((i) => i.page === p && i.str.trim())) {
      const row = rows.find((r) => Math.abs(r.y - it.y) < 2.5) ?? (rows.push({ y: it.y, parts: [] }), rows[rows.length - 1]);
      row.parts.push(it);
    }
    for (const r of rows.sort((a, b) => b.y - a.y))
      out.push(
        r.parts
          .sort((a, b) => a.x - b.x)
          .map((q) => q.str.trim())
          .join(" "),
      );
  }
  return out;
}

/** Start/end balance and totals printed above the table. */
export function parseSummary(lines: string[]): StatementSummary {
  const amt = "\\s*([-+]?\\(?\\$?\\s?[\\d,]+\\.\\d{2}\\)?)";
  const find = (re: RegExp) => {
    for (const l of lines) {
      const m = l.match(re);
      const n = m ? parseAmount(m[1]) : null;
      if (n !== null) return cents(n);
    }
    return undefined;
  };
  const abs = (n?: number) => (n === undefined ? undefined : Math.abs(n));
  return {
    startCents: find(new RegExp(`(?:start|opening) balance${amt}`, "i")),
    endCents: find(new RegExp(`(?:end|closing) balance${amt}`, "i")),
    outCents: abs(find(new RegExp(`total (?:withdrawals?|debits?)${amt}`, "i"))),
    inCents: abs(find(new RegExp(`total (?:deposits?|credits?)${amt}`, "i"))),
  };
}

interface Cols {
  descX: number;
  out: number;
  inn: number;
  bal: number | null;
}

function findCols(items: PdfItem[]): { cols: Cols; y: number } | null {
  for (const h of items) {
    if (!OUT_HEAD.test(h.str.trim())) continue;
    const same = items.filter((i) => Math.abs(i.y - h.y) < 2.5);
    const inn = same.find((i) => IN_HEAD.test(i.str.trim()));
    const desc = same.find((i) => DESC_HEAD.test(i.str.trim()));
    if (!inn || !desc) continue;
    const bal = same.find((i) => /^balance$/i.test(i.str.trim()));
    return { cols: { descX: desc.x, out: h.end, inn: inn.end, bal: bal ? bal.end : null }, y: h.y };
  }
  return null;
}

/** Transactions from a table with Withdrawal and Deposit columns, or null when the layout is not that. */
export function parsePdfTable(items: PdfItem[]): Txn[] | null {
  const out: Txn[] = [];
  let found = false;
  const pages = [...new Set(items.map((i) => i.page))].sort((a, b) => a - b);
  for (const p of pages) {
    const pg = items.filter((i) => i.page === p && i.str.trim());
    const head = findCols(pg);
    if (!head) continue;
    found = true;
    const { cols } = head;
    const body = pg.filter((i) => i.y < head.y - 2 && !FOOTER.test(i.str.trim()));
    const rowsL: { y: number; parts: PdfItem[] }[] = [];
    for (const it of body.filter((i) => i.x < cols.descX - 2)) {
      const r = rowsL.find((q) => Math.abs(q.y - it.y) < 2.5) ?? (rowsL.push({ y: it.y, parts: [] }), rowsL[rowsL.length - 1]);
      r.parts.push(it);
    }
    const rows: { y: number; date: string; desc: PdfItem[]; out: number | null; inn: number | null; bal: number | null }[] = [];
    for (const r of rowsL) {
      const d = parseDate(
        r.parts
          .sort((a, b) => a.x - b.x)
          .map((q) => q.str.trim())
          .join(" "),
      );
      if (d) rows.push({ y: r.y, date: d, desc: [], out: null, inn: null, bal: null });
    }
    if (!rows.length) continue;
    for (const it of body) {
      if (it.x < cols.descX - 2) continue;
      const row = rows.reduce((best, r) => (Math.abs(r.y - it.y) < Math.abs(best.y - it.y) ? r : best));
      const s = it.str.trim();
      const near = (c: number | null) => c !== null && Math.abs(it.end - c) < 15;
      if (MONEY.test(s) && (near(cols.out) || near(cols.inn) || near(cols.bal))) {
        const n = parseAmount(s);
        if (n === null) continue;
        if (near(cols.out)) row.out = Math.abs(n);
        else if (near(cols.inn)) row.inn = Math.abs(n);
        else row.bal = n;
      } else row.desc.push(it);
    }
    for (const r of rows) {
      const description = r.desc
        .sort((a, b) => b.y - a.y || a.x - b.x)
        .map((q) => q.str.trim())
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      const amount = r.out !== null ? -r.out : r.inn;
      if (!description || amount === null) continue;
      out.push({ date: r.date, amount, description, ...(r.bal !== null ? { balance: r.bal } : {}) });
    }
  }
  return found ? out : null;
}
