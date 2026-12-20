import { useMemo, useState } from "react";
import { fmtCents } from "../../lib/finance/money";
import { commitmentShare, fixedCommitments, payCycles } from "../../lib/finance/payCalculator";
import { priceHikes } from "../../lib/finance/priceHikeAlerts";
import { financialYear, NOT_DEDUCTIBLE, TAX_GROUPS, taxCsv, taxSummary } from "../../lib/finance/taxVault";
import { monthlyEquivalent } from "../../lib/finance/cashflowEngine";
import { todayYmd } from "../../lib/util";
import { toast } from "../../store";
import type { useFinanceData } from "./useFinanceData";

type Data = ReturnType<typeof useFinanceData>;

/** Net pay per cycle from the statements, and the fixed commitments taken out of it. */
export function CommitmentsTile({ data }: { data: Data }) {
  const cycles = useMemo(() => payCycles(data.txns), [data.txns]);
  const fromSchedules = data.schedules.filter((s) => s.kind === "income").reduce((n, s) => n + monthlyEquivalent(s.cents, s.every), 0);
  const income = cycles.length ? cycles.reduce((n, c) => n + c.monthlyCents, 0) : fromSchedules;
  const commitments = useMemo(() => fixedCommitments(data.schedules), [data.schedules]);
  const share = commitmentShare(commitments, income);
  return (
    <section className="card" aria-label="Pay and fixed commitments">
      <div className="fin-head">
        <h2>Pay and fixed commitments</h2>
      </div>
      {cycles.length === 0 && <div className="muted">Import two or more statements to see your net pay each cycle.</div>}
      {cycles.map((c) => (
        <div key={c.name} className="fin-row">
          <span>
            {c.name}
            <br />
            <span className="faint">
              {c.every}, net, last {c.lastSeen}
            </span>
          </span>
          <span className="mono fin-in">{fmtCents(c.cents)}</span>
        </div>
      ))}
      {commitments.length === 0 && (
        <div className="muted">Rent or mortgage, strata, a novated lease and utilities show here once they are bills.</div>
      )}
      {commitments.map((c) => (
        <div key={c.group} className="fin-row">
          <span>
            {c.group}
            <br />
            <span className="faint">{c.items.map((i) => i.name).join(", ")}</span>
          </span>
          <span className="mono">{fmtCents(c.monthlyCents)} / month</span>
        </div>
      ))}
      {commitments.length > 0 && income > 0 && (
        <div className="faint" role="status">
          Fixed commitments take {share}% of your {fmtCents(income)} monthly income.
        </div>
      )}
    </section>
  );
}

/** Tax-deductible expenses guessed from statement lines. You can move a line to another group or take it out. A guide, not tax advice. */
export function TaxVaultTile({ data }: { data: Data }) {
  const thisFy = financialYear(todayYmd());
  const [fy, setFy] = useState(thisFy);
  const sum = useMemo(() => taxSummary(data.txns, fy), [data.txns, fy]);
  const txnById = useMemo(() => new Map(data.txns.map((t) => [t.id, t])), [data.txns]);
  const set = (id: string, tax: string) => {
    const t = txnById.get(id);
    if (t) void data.save("transactions", { ...t, tax }).catch((e) => toast(String(e)));
  };
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([taxCsv(sum)], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `tax-summary-FY${fy}.csv` });
    a.click();
    URL.revokeObjectURL(url);
    toast("Tax summary saved to your downloads.");
  };
  return (
    <section className="card fin-wide" aria-label="Tax-deductible expenses">
      <div className="fin-head">
        <h2>Tax-deductible expenses</h2>
        <div className="seg" role="group" aria-label="Financial year">
          {[thisFy - 1, thisFy].map((y) => (
            <button key={y} aria-pressed={fy === y} onClick={() => setFy(y)}>
              FY{y - 1}-{String(y).slice(2)}
            </button>
          ))}
        </div>
        <button className="btn sm fin-btn" disabled={!sum.lines.length} onClick={exportCsv}>
          Export tax summary
        </button>
      </div>
      {sum.lines.length === 0 && (
        <div className="muted">
          Nothing found for this year yet. Lines from novated lease, home office utilities and work subscriptions appear after a statement
          import.
        </div>
      )}
      {sum.byGroup.map((g) => (
        <div key={g.group} className="fin-row">
          <span>
            {g.group}{" "}
            <span className="faint">
              {g.count} line{g.count === 1 ? "" : "s"}
            </span>
          </span>
          <span className="mono">{fmtCents(g.cents)}</span>
        </div>
      ))}
      {sum.lines.length > 0 && (
        <>
          <div className="fin-row">
            <b>Total</b>
            <b className="mono">{fmtCents(sum.totalCents)}</b>
          </div>
          <details>
            <summary className="faint">Check the {sum.lines.length} lines</summary>
            {sum.lines.map((l) => (
              <div key={l.id} className="fin-row">
                <span className="ellipsis">
                  {l.desc}
                  <br />
                  <span className="faint">
                    {l.date} {l.guessed ? "· guessed" : "· yours"}
                  </span>
                </span>
                <span className="mono">{fmtCents(l.cents)}</span>
                <select className="input" aria-label={`Group for ${l.desc}`} value={l.group} onChange={(e) => set(l.id, e.target.value)}>
                  {TAX_GROUPS.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                  <option value={NOT_DEDUCTIBLE}>Not deductible</option>
                </select>
              </div>
            ))}
          </details>
        </>
      )}
      <div className="faint">A guide for your records. Check what you can claim with the tax office or an accountant.</div>
    </section>
  );
}

/** Bills and subscriptions that cost more than your own history says they should. */
export function PriceHikeTile({ data }: { data: Data }) {
  const hikes = useMemo(() => priceHikes(data.txns), [data.txns]);
  return (
    <section className="card" aria-label="Price rises">
      <div className="fin-head">
        <h2>Price rises</h2>
      </div>
      {hikes.length === 0 && <div className="muted">No bill or subscription is above its usual price.</div>}
      {hikes.map((h) => (
        <div key={h.key} className="fin-row">
          <span className="ellipsis">
            {h.name}
            <br />
            <span className="faint">
              was {fmtCents(h.baselineCents)}, now {fmtCents(h.latestCents)} on {h.date}
              {h.usageBill ? " (usage bill, 10% rule)" : ""}
            </span>
          </span>
          <span className="fin-flag bad">Up {h.percent}%</span>
        </div>
      ))}
    </section>
  );
}
