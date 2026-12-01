import { addDays, format } from "date-fns";
import { useMemo } from "react";
import type { useFinanceData } from "./useFinanceData";
import { breakdown, monthsOf } from "../../lib/finance/categorise";
import { fmtCents } from "../../lib/finance/money";
import { summarise } from "../../lib/finance/summary";
import { fromYmd, todayYmd, ymd } from "../../lib/util";
import { toast } from "../../store";

type Data = ReturnType<typeof useFinanceData>;
const day = (d: string) => format(fromYmd(d), "d MMM");

/** The first thing on the page: what you have, what goes out, what is coming up and what is left. */
export function OverviewTile({ data }: { data: Data }) {
  const today = todayYmd();
  const { accounts, schedules, subs, txns } = data;
  const s = useMemo(() => summarise({ accounts, schedules, subs, txns, today, days: 14 }), [accounts, schedules, subs, txns, today]);
  const latest = monthsOf(txns)[0];
  const b = useMemo(() => (latest ? breakdown(txns, latest) : null), [txns, latest]);
  if (s.source === "none" && !txns.length) return null;

  const acct = accounts.length === 1 ? accounts[0] : null;
  const nextDay = s.asOf ? ymd(addDays(fromYmd(s.asOf), 1)) : "";
  const canSync = s.source === "statement" && acct && acct.asOf < nextDay;
  const sync = async () => {
    if (!acct) return;
    try {
      await data.save("accounts", { ...acct, openingCents: s.balanceCents, asOf: nextDay });
    } catch (e) {
      toast(String(e));
    }
  };
  const out = s.billsMonthlyCents + s.subsMonthlyCents;
  const top = b?.spent.slice(0, 5) ?? [];

  return (
    <section className="card fin-full" aria-label="Overview">
      <div className="fin-stats">
        <div className="fin-stat">
          <span className="faint">Current balance</span>
          <b className="mono">{fmtCents(s.balanceCents)}</b>
          <span className="faint">
            {s.source === "statement"
              ? `From your statement, ${day(s.asOf!)}`
              : s.asOf
                ? `Account balance, ${day(s.asOf)}`
                : "No balance yet"}
          </span>
          {canSync && (
            <button className="btn sm fin-btn" onClick={() => void sync()}>
              Use for the projection
            </button>
          )}
        </div>
        <div className="fin-stat">
          <span className="faint">Going out each month</span>
          <b className="mono">{fmtCents(out)}</b>
          <span className="faint">
            {out === 0
              ? "No bills or subscriptions added yet"
              : `Bills ${fmtCents(s.billsMonthlyCents)} · Subscriptions ${fmtCents(s.subsMonthlyCents)}`}
          </span>
        </div>
        <div className="fin-stat">
          <span className="faint">Due in the next {s.days} days</span>
          <b className="mono">{fmtCents(s.dueCents)}</b>
          <span className="faint">
            {s.upcoming.length} payment{s.upcoming.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="fin-stat">
          <span className="faint">Left after those</span>
          <b className="mono">{fmtCents(s.leftCents)}</b>
          {s.leftCents < 0 ? (
            <span className="fin-flag bad">Short by {fmtCents(-s.leftCents)}</span>
          ) : (
            <span className="faint">Balance minus what is due; paydays not counted</span>
          )}
        </div>
      </div>
      <div className="fin-two">
        <div>
          <h3 style={{ margin: "0 0 var(--sp-1)", fontSize: 14 }}>Coming up</h3>
          {s.upcoming.length === 0 ? (
            <div className="muted">Nothing due in the next {s.days} days.</div>
          ) : (
            s.upcoming.slice(0, 6).map((u) => (
              <div key={`${u.date}-${u.name}`} className="fin-row">
                <span>
                  {u.name}
                  <br />
                  <span className="faint">
                    {day(u.date)} · {u.kind === "bill" ? "Bill" : "Subscription"}
                  </span>
                </span>
                <span className="mono">{fmtCents(u.cents)}</span>
              </div>
            ))
          )}
        </div>
        <div>
          <h3 style={{ margin: "0 0 var(--sp-1)", fontSize: 14 }}>
            {latest ? `Where it went in ${format(fromYmd(`${latest}-01`), "MMMM")}` : "Where it went"}
          </h3>
          {top.length === 0 ? (
            <div className="muted">Import a statement to see where the money goes.</div>
          ) : (
            top.map((c) => {
              const pct = Math.round((c.totalCents * 100) / b!.spentCents);
              return (
                <div key={c.category} className="fin-env">
                  <div className="fin-row" style={{ minHeight: 0, border: 0, padding: 0 }}>
                    <span>
                      {c.category} <span className="faint">{pct}%</span>
                    </span>
                    <span className="mono">{fmtCents(c.totalCents)}</span>
                  </div>
                  <div className="fin-gauge" role="img" aria-label={`${c.category}: ${pct}% of spending`}>
                    <i style={{ width: `${Math.max(2, pct)}%` }} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
