import { format } from "date-fns";
import { useMemo } from "react";
import type { useFinanceData } from "./useFinanceData";
import { balanceSeries, lowestPoint, type BalancePoint } from "../../lib/finance/balance";
import { foreignSummary } from "../../lib/finance/foreign";
import { peopleLedger } from "../../lib/finance/ledger";
import { fmtCents } from "../../lib/finance/money";
import { biggestChange, monthByMonth } from "../../lib/finance/monthly";
import { repeatCharges } from "../../lib/finance/repeats";
import { fromYmd } from "../../lib/util";
import { useStore } from "../../store";

type Data = ReturnType<typeof useFinanceData>;

const W = 700;
const H = 200;
const L = 52;
const B = 22;
const T = 8;
const day = (d: string) => format(fromYmd(d), "d MMM");
const monthName = (m: string) => format(fromYmd(`${m}-01`), "MMMM yyyy");

function Line({ pts, buffer }: { pts: BalancePoint[]; buffer: number }) {
  const bals = pts.map((p) => p.cents);
  const lo = Math.min(0, ...bals) - 5000;
  const hi = Math.max(buffer, ...bals) + 5000;
  const x = (i: number) => L + (i * (W - L - 8)) / Math.max(1, pts.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const low = lowestPoint(pts);
  const ticks = [0, Math.floor(pts.length / 3), Math.floor((2 * pts.length) / 3), pts.length - 1];
  return (
    <svg
      className="fin-chart"
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      role="img"
      aria-label={`Balance from ${day(pts[0].date)} to ${day(pts[pts.length - 1].date)}. Lowest ${fmtCents(low?.cents ?? 0)} on ${low ? day(low.date) : ""}`}
    >
      <line className="fin-axis" x1={L} x2={W - 8} y1={y(0)} y2={y(0)} />
      <line className="fin-buffer" x1={L} x2={W - 8} y1={y(buffer)} y2={y(buffer)} />
      <text x={4} y={y(buffer) - 4}>
        {fmtCents(buffer)}
      </text>
      <text x={4} y={y(0) + 12}>
        $0
      </text>
      <path className="fin-line" d={pts.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.cents)}`).join(" ")} />
      {pts.map((p, i) => (p.cents < buffer ? <circle key={p.date} className="fin-low" cx={x(i)} cy={y(p.cents)} r={3} /> : null))}
      {ticks.map((i) => (
        <text key={i} x={Math.min(x(i) - 14, W - 40)} y={H - 6}>
          {day(pts[i].date)}
        </text>
      ))}
    </svg>
  );
}

/** What your balance really did, from the running balance on each statement line. */
export function BalanceTile({ data }: { data: Data }) {
  const buffer = useStore((s) => s.settings.finance.bufferCents);
  const pts = useMemo(() => balanceSeries(data.txns), [data.txns]);
  if (pts.length < 2) return null;
  const low = lowestPoint(pts)!;
  const under = pts.filter((p) => p.cents < buffer).length;
  return (
    <section className="card fin-wide" aria-label="Balance over time">
      <div className="fin-head">
        <h2>Balance over time</h2>
        <span className="faint">
          {day(pts[0].date)} to {day(pts[pts.length - 1].date)}
        </span>
      </div>
      <Line pts={pts} buffer={buffer} />
      <div className="faint" style={{ fontSize: 12.5 }}>
        Lowest <span className="mono">{fmtCents(low.cents)}</span> on {day(low.date)} · {under} day{under === 1 ? "" : "s"} below your{" "}
        <span className="mono">{fmtCents(buffer)}</span> warning
      </div>
    </section>
  );
}

/** Four months side by side. */
export function MonthsTile({ data }: { data: Data }) {
  const months = useMemo(() => monthByMonth(data.txns), [data.txns]);
  if (months.length < 2) return null;
  const rows = [...months].reverse();
  return (
    <section className="card fin-wide" aria-label="Month by month">
      <div className="fin-head">
        <h2>Month by month</h2>
        <span className="faint">Own-account transfers left out</span>
      </div>
      {rows.map((m, i) => {
        const prev = rows[i + 1];
        const ch = prev ? biggestChange(prev, m) : null;
        return (
          <div key={m.month} className="fin-row">
            <span>
              {monthName(m.month)}
              <br />
              <span className="faint">
                In <span className="mono">{fmtCents(m.incomeCents)}</span> · Out <span className="mono">{fmtCents(m.spentCents)}</span>
                {ch && (
                  <>
                    {" "}
                    · Biggest change: {ch.category} {ch.deltaCents > 0 ? "up" : "down"}{" "}
                    <span className="mono">{fmtCents(Math.abs(ch.deltaCents))}</span>
                  </>
                )}
              </span>
            </span>
            <span
              className="mono"
              style={{ whiteSpace: "nowrap" }}
              aria-label={`Net ${m.netCents < 0 ? "minus " : ""}${fmtCents(Math.abs(m.netCents))}`}
            >
              {m.netCents < 0 ? "−" : "+"}
              {fmtCents(Math.abs(m.netCents))}
            </span>
          </div>
        );
      })}
    </section>
  );
}

/** Rent and shared costs: money to and from other people, by person. */
export function PeopleTile({ data }: { data: Data }) {
  const people = useMemo(() => peopleLedger(data.txns), [data.txns]);
  if (!people.length) return null;
  return (
    <section className="card fin-wide" aria-label="Rent and shared costs">
      <div className="fin-head">
        <h2>Rent and shared costs</h2>
        <span className="faint">Osko and PayID, by person</span>
      </div>
      {people.map((p) => (
        <details key={p.key} className="fin-env">
          <summary className="fin-row">
            <span>
              {p.name}
              <br />
              <span className="faint">
                {p.count} payment{p.count === 1 ? "" : "s"} · last {day(p.lastDate)}
              </span>
            </span>
            <span className="mono">
              {p.inCents > 0 && <>In {fmtCents(p.inCents)}</>}
              {p.inCents > 0 && p.outCents > 0 && " · "}
              {p.outCents > 0 && <>Out {fmtCents(p.outCents)}</>}
            </span>
          </summary>
          {p.months.map((m) => (
            <div key={m.month} className="fin-row">
              <span>{monthName(m.month)}</span>
              <span className="mono">
                {m.inCents > 0 && <>In {fmtCents(m.inCents)}</>}
                {m.inCents > 0 && m.outCents > 0 && " · "}
                {m.outCents > 0 && <>Out {fmtCents(m.outCents)}</>}
              </span>
            </div>
          ))}
          <div className="faint" style={{ fontSize: 12.5 }}>
            Latest: {p.lastDesc}
          </div>
        </details>
      ))}
    </section>
  );
}

/** Overseas fees and charges that look doubled. Flags only. */
export function ChecksTile({ data }: { data: Data }) {
  const fx = useMemo(() => foreignSummary(data.txns, "all"), [data.txns]);
  const reps = useMemo(() => repeatCharges(data.txns).slice(0, 8), [data.txns]);
  if (!fx.count && !reps.length) return null;
  return (
    <section className="card fin-wide" aria-label="Worth a look">
      <div className="fin-head">
        <h2>Worth a look</h2>
        <span className="faint">Flags only</span>
      </div>
      {fx.count > 0 && (
        <div className="fin-row">
          <span>
            Overseas card purchases
            <br />
            <span className="faint">
              {fx.count} purchase{fx.count === 1 ? "" : "s"} ·{" "}
              {fx.byCurrency.map((c) => `${c.currency} ${c.original.toFixed(2)}`).join(", ")} before conversion
            </span>
          </span>
          <span className="mono" style={{ whiteSpace: "nowrap" }}>
            Fees {fmtCents(fx.feeCents)}
          </span>
        </div>
      )}
      {reps.map((r) => (
        <div key={`${r.date}-${r.key}-${r.cents}`} className="fin-row">
          <span>
            {r.label}
            <br />
            <span className="faint">
              {day(r.date)} · charged {r.count} times the same day
            </span>
          </span>
          <span className="mono" style={{ whiteSpace: "nowrap" }}>
            {fmtCents(r.cents)} each
          </span>
        </div>
      ))}
    </section>
  );
}
