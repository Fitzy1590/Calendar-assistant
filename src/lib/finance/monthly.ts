import { breakdown, monthsOf, type Category } from "./categorise";
import type { Cents, TxnRow } from "./types";

/** Money in, money out and each type of spending, month by month. Own-account transfers are left out of both. Pure. */

export interface MonthRow {
  month: string; // yyyy-MM
  incomeCents: Cents;
  spentCents: Cents;
  netCents: Cents;
  byCategory: { category: Category; cents: Cents }[];
}

/** Oldest month first. */
export function monthByMonth(rows: TxnRow[]): MonthRow[] {
  return monthsOf(rows)
    .reverse()
    .map((month) => {
      const b = breakdown(rows, month);
      return {
        month,
        incomeCents: b.incomeCents,
        spentCents: b.spentCents,
        netCents: b.incomeCents - b.spentCents,
        byCategory: b.spent.map((c) => ({ category: c.category, cents: c.totalCents })),
      };
    });
}

/** The type of spending that moved most between two months (positive delta = spent more). */
export function biggestChange(prev: MonthRow, cur: MonthRow): { category: Category; deltaCents: Cents } | null {
  const was = new Map(prev.byCategory.map((c) => [c.category, c.cents]));
  const now = new Map(cur.byCategory.map((c) => [c.category, c.cents]));
  let best: { category: Category; deltaCents: Cents } | null = null;
  for (const c of new Set([...was.keys(), ...now.keys()])) {
    const deltaCents = (now.get(c) ?? 0) - (was.get(c) ?? 0);
    if (deltaCents !== 0 && (!best || Math.abs(deltaCents) > Math.abs(best.deltaCents))) best = { category: c, deltaCents };
  }
  return best;
}
