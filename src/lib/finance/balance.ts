import type { Cents, TxnRow } from "./types";

/** End-of-day balance from the running balance printed on each statement line. Pure. */

export interface BalancePoint {
  date: string;
  cents: Cents;
}

/** The last line of a day: the one whose balance is not the "before" balance of another line that day. */
function lastOfDay(day: TxnRow[]): TxnRow {
  if (day.length === 1) return day[0];
  const last = day.filter((r) => !day.some((s) => s !== r && s.balanceCents! - s.cents === r.balanceCents));
  return last[0] ?? day[day.length - 1];
}

export function balanceSeries(rows: TxnRow[]): BalancePoint[] {
  const days = new Map<string, TxnRow[]>();
  for (const r of rows) if (r.balanceCents !== undefined) days.set(r.date, [...(days.get(r.date) ?? []), r]);
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, day]) => ({ date, cents: lastOfDay(day).balanceCents! }));
}

export const lowestPoint = (pts: BalancePoint[]): BalancePoint | null =>
  pts.reduce<BalancePoint | null>((m, p) => (!m || p.cents < m.cents ? p : m), null);
