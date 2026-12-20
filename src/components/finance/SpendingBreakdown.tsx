import { fmtCents } from "../../lib/finance/money";
import { AMAZON, merchantReport, UBER_EATS, type MerchantSpec } from "../../lib/finance/merchantAnalytics";
import type { TxnRow } from "../../lib/finance/types";

function Merchant({ rows, spec, feeLabel }: { rows: TxnRow[]; spec: MerchantSpec; feeLabel: string }) {
  const r = merchantReport(rows, spec);
  if (!r) return <div className="muted">No {spec.name} lines in the imported statements.</div>;
  const max = Math.max(1, ...r.perMonth.map((m) => m.cents));
  return (
    <div className="stack">
      <div className="fin-stats">
        <div className="fin-stat">
          <span className="faint">Orders</span>
          <b className="mono">{r.orders}</b>
          <span className="faint">{r.ordersPerMonth} a month</span>
        </div>
        <div className="fin-stat">
          <span className="faint">Spent</span>
          <b className="mono">{fmtCents(r.totalCents)}</b>
          <span className="faint">
            average {fmtCents(r.avgCents)}, biggest {fmtCents(r.biggestCents)}
          </span>
        </div>
        <div className="fin-stat">
          <span className="faint">{feeLabel}</span>
          <b className="mono">{fmtCents(r.feeCents)}</b>
          {r.refundCents > 0 && <span className="faint">refunded {fmtCents(r.refundCents)}</span>}
        </div>
      </div>
      <div className="mbars" role="img" aria-label={`${spec.name} spend by month`}>
        {r.perMonth.map((m) => (
          <div key={m.month} className="mbar" title={`${m.month}: ${m.orders} orders, ${fmtCents(m.cents)}`}>
            <span style={{ height: `${Math.round((m.cents * 100) / max)}%` }} />
            <small className="faint mono">{m.month.slice(5)}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Merchant deep dives from the imported statements: Uber Eats and Amazon. Only what the statement shows. */
export function SpendingBreakdown({ rows }: { rows: TxnRow[] }) {
  return (
    <section className="card fin-wide" aria-label="Merchant breakdown">
      <div className="fin-head">
        <h2>Uber Eats and Amazon</h2>
      </div>
      <h3 className="faint" style={{ margin: "0 0 var(--sp-1)" }}>
        Uber Eats
      </h3>
      <Merchant rows={rows} spec={UBER_EATS} feeLabel="Uber One and fee lines" />
      <h3 className="faint" style={{ margin: "var(--sp-3) 0 var(--sp-1)" }}>
        Amazon
      </h3>
      <Merchant rows={rows} spec={AMAZON} feeLabel="Prime lines" />
    </section>
  );
}
