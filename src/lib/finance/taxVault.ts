import { fmtCents } from "./money";
import type { Cents, TxnRow } from "./types";

/** Tax-deductible expense groups, guessed from statement lines and fixed by you. Pure. A guide for your records, not tax advice. */

export type TaxGroup = "Work expenses" | "Novated lease / car" | "Home office" | "Professional subscriptions" | "Donations" | "Other";

export const TAX_GROUPS: TaxGroup[] = [
  "Work expenses",
  "Novated lease / car",
  "Home office",
  "Professional subscriptions",
  "Donations",
  "Other",
];

const RULES: [TaxGroup, RegExp][] = [
  ["Novated lease / car", /\b(novated|salary packag|fleet|toll|linkt|etoll|rego|registration nsw|car service|tyre)\b/i],
  [
    "Professional subscriptions",
    /\b(linkedin|github|jetbrains|adobe|microsoft 365|notion|slack|zoom|figma|aws|digitalocean|namecheap|union|membership|ieee|acm)\b/i,
  ],
  ["Home office", /\b(origin|agl|energy ?australia|electric|nbn|internet|telstra|optus|aussie broadband|desk|monitor|ergonomic)\b/i],
  [
    "Work expenses",
    /\b(officeworks|bunnings.*tool|uniform|safety|work ?wear|bing lee|jb hi-?fi|courses?|training|udemy|coursera|conference)\b/i,
  ],
  ["Donations", /\b(red cross|salvation army|oxfam|unicef|donation|wwf|cancer council|beyond blue)\b/i],
];

export const NOT_DEDUCTIBLE = "none";

/** The group for one line: your choice wins ("none" removes it), otherwise a guess from the description. Money in is never a deduction. */
export function taxGroupOf(t: TxnRow): TaxGroup | null {
  if (t.cents >= 0) return null;
  if (t.tax === NOT_DEDUCTIBLE) return null;
  if (t.tax && (TAX_GROUPS as string[]).includes(t.tax)) return t.tax as TaxGroup;
  return RULES.find(([, re]) => re.test(t.desc))?.[0] ?? null;
}

/** Australian financial year (1 July to 30 June) that a date falls in, as its ending year: 2026-12-20 -> 2027. */
export const financialYear = (date: string): number => Number(date.slice(0, 4)) + (Number(date.slice(5, 7)) >= 7 ? 1 : 0);

export interface TaxLine {
  id: string;
  date: string;
  desc: string;
  group: TaxGroup;
  cents: Cents; // positive amount spent
  guessed: boolean;
}

export interface TaxSummary {
  year: number;
  lines: TaxLine[];
  byGroup: { group: TaxGroup; cents: Cents; count: number }[];
  totalCents: Cents;
}

export function taxSummary(rows: TxnRow[], year: number): TaxSummary {
  const lines: TaxLine[] = [];
  for (const t of rows) {
    if (financialYear(t.date) !== year) continue;
    const group = taxGroupOf(t);
    if (group) lines.push({ id: t.id, date: t.date, desc: t.desc, group, cents: -t.cents, guessed: !t.tax });
  }
  lines.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const byGroup = TAX_GROUPS.map((group) => {
    const l = lines.filter((x) => x.group === group);
    return { group, cents: l.reduce((n, x) => n + x.cents, 0), count: l.length };
  }).filter((g) => g.count);
  return { year, lines, byGroup, totalCents: lines.reduce((n, x) => n + x.cents, 0) };
}

const q = (s: string) => `"${s.replace(/"/g, '""')}"`;

/** One-press export text: a CSV with the groups first, then every line. Opens in Excel. */
export function taxCsv(s: TaxSummary): string {
  const out = [
    `Tax summary FY${s.year - 1}-${String(s.year).slice(2)} (1 Jul ${s.year - 1} to 30 Jun ${s.year}),,,`,
    "Group,Count,Total,",
    ...s.byGroup.map((g) => `${q(g.group)},${g.count},${fmtCents(g.cents).replace("$", "")},`),
  ];
  out.push(`Total,${s.lines.length},${fmtCents(s.totalCents).replace("$", "")},`, "", "Date,Description,Group,Amount,Your check");
  for (const l of s.lines)
    out.push(`${l.date},${q(l.desc)},${q(l.group)},${fmtCents(l.cents).replace("$", "")},${l.guessed ? "guessed" : "yours"}`);
  return out.join("\r\n") + "\r\n";
}
