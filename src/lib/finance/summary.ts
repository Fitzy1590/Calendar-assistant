import { addDays, addMonths, addWeeks, addYears } from "date-fns";
import { fromYmd, ymd } from "../util";
import { balanceSeries } from "./balance";
import { expand, monthlyEquivalent } from "./cashflowEngine";
import { monthlyCents, type SubRecord } from "./subscriptionTracker";
import type { Cents, FinAccount, Schedule, TxnRow } from "./types";

/** The Finance overview: what you have, what goes out, what is coming up and what is left. Pure. */

export interface Upcoming {
  date: string;
  name: string;
  cents: Cents; // positive
  kind: "bill" | "subscription";
}

export interface Summary {
  balanceCents: Cents;
  asOf: string | null; // yyyy-MM-dd of the balance, null when there is no account or statement
  source: "statement" | "accounts" | "none";
  billsMonthlyCents: Cents;
  subsMonthlyCents: Cents;
  upcoming: Upcoming[]; // next `days` days, soonest first
  dueCents: Cents; // total of `upcoming`
  leftCents: Cents; // balance minus what is due; paydays are not counted
  days: number;
}

const STEP = {
  weekly: (d: Date) => addWeeks(d, 1),
  fortnightly: (d: Date) => addWeeks(d, 2),
  monthly: (d: Date) => addMonths(d, 1),
  quarterly: (d: Date) => addMonths(d, 3),
  yearly: (d: Date) => addYears(d, 1),
} as const;

/** The next charge on or after `today`, rolling a stale date forward by the billing rhythm. */
export function nextCharge(r: Pick<SubRecord, "nextDate" | "cadence">, today: string): string {
  let d = fromYmd(r.nextDate);
  for (let i = 0; i < 5000 && ymd(d) < today; i++) d = STEP[r.cadence](d);
  return ymd(d);
}

/** Latest known balance: the newest statement balance, or the account balances if those are newer. */
export function currentBalance(accounts: FinAccount[], txns: TxnRow[]): Pick<Summary, "balanceCents" | "asOf" | "source"> {
  const pts = balanceSeries(txns);
  const last = pts[pts.length - 1];
  const accountAsOf = accounts.reduce((m, a) => (a.asOf > m ? a.asOf : m), "");
  if (last && last.date >= accountAsOf) return { balanceCents: last.cents, asOf: last.date, source: "statement" };
  if (accounts.length) return { balanceCents: accounts.reduce((n, a) => n + a.openingCents, 0), asOf: accountAsOf, source: "accounts" };
  return { balanceCents: 0, asOf: null, source: "none" };
}

export function summarise(i: {
  accounts: FinAccount[];
  schedules: Schedule[];
  subs: SubRecord[];
  txns: TxnRow[];
  today: string;
  days: number;
}): Summary {
  const end = ymd(addDays(fromYmd(i.today), i.days - 1));
  const bills = i.schedules.filter((s) => s.kind === "bill");
  const upcoming: Upcoming[] = expand(bills, i.today, end).map((c) => ({ date: c.effective, name: c.name, cents: c.cents, kind: "bill" }));
  const billNames = new Set(bills.map((b) => b.name.toLowerCase()));
  for (const r of i.subs) {
    if (billNames.has(r.name.toLowerCase())) continue;
    // every charge in the window, not just the next one (weekly ones repeat)
    let d = fromYmd(nextCharge(r, i.today));
    for (let n = 0; n < 400 && ymd(d) <= end; n++, d = STEP[r.cadence](d))
      upcoming.push({ date: ymd(d), name: r.name, cents: r.cents, kind: "subscription" });
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date) || b.cents - a.cents);
  const dueCents = upcoming.reduce((n, u) => n + u.cents, 0);
  const bal = currentBalance(i.accounts, i.txns);
  return {
    ...bal,
    billsMonthlyCents: bills.reduce((n, b) => n + monthlyEquivalent(b.cents, b.every), 0),
    subsMonthlyCents: i.subs.reduce((n, r) => n + monthlyCents(r), 0),
    upcoming,
    dueCents,
    leftCents: bal.balanceCents - dueCents,
    days: i.days,
  };
}
