import type { Cents, TxnRow } from "./types";

/** Deep dives on single merchants from imported statement lines. Pure. Only what the statement shows: no guessed fee rates. */

export interface MerchantMonth {
  month: string; // yyyy-MM
  orders: number;
  cents: Cents;
}

export interface MerchantReport {
  name: string;
  orders: number;
  totalCents: Cents;
  avgCents: Cents;
  perMonth: MerchantMonth[]; // oldest first, months with no orders included
  ordersPerMonth: number; // average over the months from first to last order, 1 decimal
  feeCents: Cents; // membership and fee lines the statement shows separately (Uber One, delivery or service fee)
  refundCents: Cents;
  biggestCents: Cents;
}

export interface MerchantSpec {
  name: string;
  match: RegExp;
  fee?: RegExp; // lines that are fees or memberships, not orders
}

export const UBER_EATS: MerchantSpec = {
  name: "Uber Eats",
  match: /uber ?\*? ?(eats|one)|ubereats/i,
  fee: /uber ?\*? ?one|delivery fee|service fee|membership/i,
};
export const AMAZON: MerchantSpec = { name: "Amazon", match: /\bamzn\b|amazon(?! prime)|amazon\.com/i, fee: /prime/i };

const monthsBetween = (a: string, b: string): string[] => {
  const out: string[] = [];
  let [y, m] = a.split("-").map(Number);
  const [ey, em] = b.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    if (++m > 12) ((m = 1), y++);
  }
  return out;
};

export function merchantReport(rows: TxnRow[], spec: MerchantSpec): MerchantReport | null {
  const mine = rows.filter((r) => spec.match.test(r.desc));
  if (!mine.length) return null;
  const spend = mine.filter((r) => r.cents < 0);
  const fees = spend.filter((r) => spec.fee?.test(r.desc));
  const orders = spend.filter((r) => !spec.fee?.test(r.desc));
  const refundCents = mine.filter((r) => r.cents > 0).reduce((n, r) => n + r.cents, 0);
  const total = orders.reduce((n, r) => n - r.cents, 0);
  const keys = orders.map((r) => r.date.slice(0, 7)).sort();
  const perMonth = keys.length
    ? monthsBetween(keys[0], keys[keys.length - 1]).map((month) => {
        const l = orders.filter((r) => r.date.startsWith(month));
        return { month, orders: l.length, cents: l.reduce((n, r) => n - r.cents, 0) };
      })
    : [];
  return {
    name: spec.name,
    orders: orders.length,
    totalCents: total,
    avgCents: orders.length ? Math.round(total / orders.length) : 0,
    perMonth,
    ordersPerMonth: perMonth.length ? Math.round((orders.length * 10) / perMonth.length) / 10 : 0,
    feeCents: fees.reduce((n, r) => n - r.cents, 0),
    refundCents,
    biggestCents: orders.reduce((n, r) => Math.max(n, -r.cents), 0),
  };
}
