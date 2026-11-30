import type { Txn } from "../bankStatement";
import { detectSubscriptions, type Cadence, type Subscription } from "../subscriptions";
import { autoCategory, categoryOf } from "./categorise";
import type { Every, TxnRow } from "./types";

/** Repeating paydays, bills and subscriptions found in imported lines, ready to offer one tap each. Pure. */

export type FoundKind = "income" | "bill" | "subscription";

export interface Found {
  id: string;
  kind: FoundKind;
  name: string;
  cents: number; // latest amount, positive
  cadence: Cadence;
  every: Every | null; // null when the schedule engine has no such step (quarterly)
  next: string; // yyyy-MM-dd
  count: number;
  sub?: Subscription;
}

const EVERY: Record<Cadence, Every | null> = {
  weekly: "weekly",
  fortnightly: "fortnightly",
  monthly: "monthly",
  quarterly: null,
  yearly: "yearly",
};

const HABITS = ["Groceries", "Eating out", "Shopping", "Transport", "Cash", "Travel"];

const asTxn = (r: TxnRow, sign: 1 | -1): Txn => ({ date: r.date, amount: (sign * r.cents) / 100, description: r.desc });

export function findRecurring(rows: TxnRow[]): Found[] {
  const own = rows.filter((r) => categoryOf(r) !== "Transfers");
  const out: Found[] = [];
  // detectSubscriptions reads money out, so money in is passed with its sign flipped
  for (const s of detectSubscriptions(own.filter((r) => r.cents > 0).map((r) => asTxn(r, -1)))) out.push(make(s, "income"));
  for (const s of detectSubscriptions(own.filter((r) => r.cents < 0).map((r) => asTxn(r, 1)))) {
    const c = autoCategory(s.name, -1);
    if (!s.known && HABITS.includes(c)) continue; // weekly shopping, food or fuel is a habit, not a bill
    out.push(make(s, s.known || c === "Subscriptions" || c === "Entertainment" ? "subscription" : "bill"));
  }
  return out.sort((a, b) => Number(a.kind === "subscription") - Number(b.kind === "subscription") || b.cents - a.cents);
}

function make(s: Subscription, kind: FoundKind): Found {
  return {
    id: `${kind}:${s.id}`,
    kind,
    name: s.name,
    cents: Math.round(s.amount * 100),
    cadence: s.cadence,
    every: EVERY[s.cadence],
    next: s.nextDate,
    count: s.count,
    sub: kind === "subscription" ? s : undefined,
  };
}
