import { merchantKey } from "../subscriptions";
import { categoryOf } from "./categorise";
import type { Cents, TxnRow } from "./types";

/** Money to and from other people (Osko / PayID), grouped by person: rent, shared bills, who owes what. Pure. */

export interface PersonMonth {
  month: string;
  inCents: Cents;
  outCents: Cents; // positive
}
export interface Person {
  key: string;
  name: string;
  inCents: Cents;
  outCents: Cents; // positive
  count: number;
  lastDate: string;
  lastDesc: string;
  months: PersonMonth[]; // newest first
}

const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function peopleLedger(rows: TxnRow[]): Person[] {
  const m = new Map<string, Person>();
  for (const r of rows) {
    if (!/\b(osko|payid)\b/i.test(r.desc) || categoryOf(r) === "Transfers") continue;
    const key = merchantKey(r.desc);
    const p = m.get(key) ?? { key, name: titleCase(key), inCents: 0, outCents: 0, count: 0, lastDate: "", lastDesc: "", months: [] };
    const month = r.date.slice(0, 7);
    const pm =
      p.months.find((x) => x.month === month) ?? (p.months.push({ month, inCents: 0, outCents: 0 }), p.months[p.months.length - 1]);
    if (r.cents >= 0) ((p.inCents += r.cents), (pm.inCents += r.cents));
    else ((p.outCents -= r.cents), (pm.outCents -= r.cents));
    p.count++;
    if (r.date >= p.lastDate) ((p.lastDate = r.date), (p.lastDesc = r.desc));
    m.set(key, p);
  }
  for (const p of m.values()) p.months.sort((a, b) => b.month.localeCompare(a.month));
  return [...m.values()].sort((a, b) => b.inCents + b.outCents - (a.inCents + a.outCents));
}
