import { categoryOf } from "./categorise";
import type { Cents, TxnRow } from "./types";

/** Overseas card purchases: the original amount and the fee are printed in the description. Pure. */

export interface Foreign {
  currency: string;
  original: number;
  feeCents: Cents;
}

const RE = /\b([A-Z]{3}) (\d+(?:\.\d+)?) incl\.? foreign transaction fee AUD \$?(\d+(?:\.\d+)?)/i;

export function foreignOf(desc: string): Foreign | null {
  const m = desc.match(RE);
  return m ? { currency: m[1].toUpperCase(), original: parseFloat(m[2]), feeCents: Math.round(parseFloat(m[3]) * 100) } : null;
}

export interface ForeignSummary {
  count: number;
  feeCents: Cents;
  spentCents: Cents; // what the overseas purchases cost in AUD, fees included
  byCurrency: { currency: string; original: number; count: number }[];
}

export function foreignSummary(rows: TxnRow[], month: string): ForeignSummary {
  const out: ForeignSummary = { count: 0, feeCents: 0, spentCents: 0, byCurrency: [] };
  for (const r of rows) {
    if (r.cents >= 0 || (month !== "all" && !r.date.startsWith(month)) || categoryOf(r) === "Transfers") continue;
    const f = foreignOf(r.desc);
    if (!f) continue;
    out.count++;
    out.feeCents += f.feeCents;
    out.spentCents -= r.cents;
    const c =
      out.byCurrency.find((x) => x.currency === f.currency) ??
      (out.byCurrency.push({ currency: f.currency, original: 0, count: 0 }), out.byCurrency[out.byCurrency.length - 1]);
    c.original = Math.round((c.original + f.original) * 100) / 100;
    c.count++;
  }
  return out;
}
