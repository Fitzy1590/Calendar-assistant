import { addDays } from "date-fns";
import { fromYmd, ymd } from "../util";
import { dueDates, monthlyEquivalent } from "./cashflowEngine";
import { findRecurring } from "./recurring";
import type { Cents, Every, Schedule, TxnRow } from "./types";

/** Net pay per pay cycle (from imported statement lines) and the fixed commitments that come out of it. Pure. */

export interface PayCycle {
  name: string;
  cents: Cents; // latest net pay for one cycle
  every: Every;
  monthlyCents: Cents;
  lastSeen: string;
  next: string;
}

/** Paydays found in statement credits: the repeating money-in lines, weekly, fortnightly or monthly. */
export function payCycles(rows: TxnRow[]): PayCycle[] {
  return findRecurring(rows)
    .filter((f) => f.kind === "income" && f.every && f.every !== "yearly")
    .map((f) => ({
      name: f.name,
      cents: f.cents,
      every: f.every!,
      monthlyCents: monthlyEquivalent(f.cents, f.every!),
      lastSeen:
        rows
          .filter((r) => r.cents > 0 && r.desc.toLowerCase().includes(f.name.toLowerCase().slice(0, 12)))
          .map((r) => r.date)
          .sort()
          .pop() ?? f.next,
      next: f.next,
    }))
    .sort((a, b) => b.monthlyCents - a.monthlyCents);
}

export type CommitmentGroup = "Housing" | "Strata" | "Novated lease" | "Utilities";

const GROUPS: [CommitmentGroup, RegExp][] = [
  ["Strata", /\b(strata|body corp|owners corp|levy|levies)\b/i],
  ["Novated lease", /\b(novated|novation|salary packag|lease)\b/i],
  ["Housing", /\b(mortgage|rent|home loan|loan repayment)\b/i],
  ["Utilities", /\b(electric|energy|origin|agl|gas|water|sewer|council|rates|internet|nbn|phone|mobile|telstra|optus|vodafone)\b/i],
];

const SHOW: CommitmentGroup[] = ["Housing", "Strata", "Novated lease", "Utilities"];

export const groupOf = (name: string): CommitmentGroup | null => GROUPS.find(([, re]) => re.test(name))?.[0] ?? null;

export interface Commitment {
  group: CommitmentGroup;
  monthlyCents: Cents;
  items: { name: string; cents: Cents; every: Every }[];
}

/** Fixed commitments from the bill schedules, with their average monthly cost. Bills that match no group are left out. */
export function fixedCommitments(schedules: Schedule[]): Commitment[] {
  const by = new Map<CommitmentGroup, Commitment>();
  for (const s of schedules) {
    if (s.kind !== "bill" || s.every === "once") continue;
    const g = groupOf(s.name);
    if (!g) continue;
    const c = by.get(g) ?? { group: g, monthlyCents: 0, items: [] };
    c.monthlyCents += monthlyEquivalent(s.cents, s.every);
    c.items.push({ name: s.name, cents: s.cents, every: s.every });
    by.set(g, c);
  }
  return SHOW.map((g) => by.get(g)).filter((c): c is Commitment => !!c);
}

/** Share of monthly income taken by commitments, in whole percent (0 when there is no income). */
export function commitmentShare(commitments: Commitment[], incomeMonthlyCents: Cents): number {
  const total = commitments.reduce((n, c) => n + c.monthlyCents, 0);
  return incomeMonthlyCents > 0 ? Math.round((total * 100) / incomeMonthlyCents) : 0;
}

/** Next `count` paydays after `from` (inclusive), by the schedules' own repeat rule (not weekend-shifted). */
export function nextPaydays(schedules: Schedule[], from: string, days = 62): { date: string; name: string; cents: Cents }[] {
  const out: { date: string; name: string; cents: Cents }[] = [];
  const end = ymd(addDays(fromYmd(from), days));
  for (const s of schedules) {
    if (s.kind !== "income") continue;
    for (const d of dueDates(s, from, end)) out.push({ date: d, name: s.name, cents: s.cents });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
