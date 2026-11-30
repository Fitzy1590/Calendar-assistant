import { merchantKey } from "../subscriptions";
import { categoryOf } from "./categorise";
import type { Cents, TxnRow } from "./types";

/** Same shop, same amount, same day, more than once. Only flags: nothing is disputed or cancelled for you. Pure. */

export interface Repeat {
  key: string;
  label: string;
  date: string;
  cents: Cents; // each charge, positive
  count: number;
}

export function repeatCharges(rows: TxnRow[], month = "all"): Repeat[] {
  const g = new Map<string, Repeat>();
  for (const r of rows) {
    if (r.cents >= 0 || (month !== "all" && !r.date.startsWith(month)) || categoryOf(r) === "Transfers") continue;
    const key = merchantKey(r.desc);
    const id = `${r.date}|${-r.cents}|${key}`;
    const cur = g.get(id) ?? { key, label: r.desc, date: r.date, cents: -r.cents, count: 0 };
    cur.count++;
    g.set(id, cur);
  }
  return [...g.values()].filter((x) => x.count > 1).sort((a, b) => b.date.localeCompare(a.date) || b.cents - a.cents);
}
