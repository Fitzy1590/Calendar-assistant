import { merchantKey } from "../subscriptions";
import { categoryOf } from "./categorise";
import { hikePercent, isPriceHike } from "./subscriptionTracker";
import type { Cents, TxnRow } from "./types";

/** Price rises on recurring bills and software subscriptions, against your own history. Pure. Only flags. */

/** Fixed-price plans use the app's 3% rule. Usage bills (electricity, water, gas) swing with use, so they need 10% over the baseline. */
export const USAGE_BILL_THRESHOLD_PCT = 10;
const USAGE = /\b(electric|energy|origin|agl|gas|water|sewer)\b/i;

export interface PriceHike {
  key: string;
  name: string; // description of the latest charge
  latestCents: Cents;
  baselineCents: Cents; // median of up to 3 charges before the latest
  percent: number; // rounded
  date: string; // date of the latest charge
  usageBill: boolean;
}

const median = (n: number[]) => {
  const s = [...n].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
};

/** Needs at least 3 charges from the same merchant (2 to set the baseline + the latest) in Bills & utilities or Subscriptions. */
export function priceHikes(rows: TxnRow[]): PriceHike[] {
  const groups = new Map<string, TxnRow[]>();
  for (const r of rows) {
    if (r.cents >= 0) continue;
    const c = categoryOf(r);
    if (c !== "Bills & utilities" && c !== "Subscriptions") continue;
    const k = merchantKey(r.desc);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out: PriceHike[] = [];
  for (const [key, list] of groups) {
    if (list.length < 3) continue;
    list.sort((a, b) => a.date.localeCompare(b.date));
    const latest = list[list.length - 1];
    const base = median(list.slice(-4, -1).map((r) => -r.cents));
    const now = -latest.cents;
    const usageBill = USAGE.test(latest.desc);
    const hiked = usageBill ? now * 100 > base * (100 + USAGE_BILL_THRESHOLD_PCT) : isPriceHike(base, now);
    if (hiked)
      out.push({
        key,
        name: latest.desc,
        latestCents: now,
        baselineCents: base,
        percent: hikePercent(base, now),
        date: latest.date,
        usageBill,
      });
  }
  return out.sort((a, b) => b.percent - a.percent || a.key.localeCompare(b.key));
}
