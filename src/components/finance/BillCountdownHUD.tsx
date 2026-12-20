import { format } from "date-fns";
import { useMemo } from "react";
import { billCountdown, type Safety } from "../../lib/finance/billCountdown";
import { fmtCents } from "../../lib/finance/money";
import { fromYmd, todayYmd } from "../../lib/util";
import { useStore } from "../../store";
import type { useFinanceData } from "./useFinanceData";

const SAFETY: Record<Safety, { text: string; cls: string }> = {
  safe: { text: "Covered", cls: "ok" },
  tight: { text: "Tight", cls: "warn" },
  short: { text: "Short", cls: "bad" },
};

/** Manual bills against your next payday: will the balance cover each one on the day it is due? */
export function BillCountdownHUD({ data }: { data: ReturnType<typeof useFinanceData> }) {
  const buffer = useStore((s) => s.settings.finance.bufferCents);
  const today = todayYmd();
  const rows = useMemo(() => billCountdown(data.accounts, data.schedules, today, buffer), [data.accounts, data.schedules, today, buffer]);
  const next = rows[0]?.nextPayday;
  return (
    <section className="card fin-wide" aria-label="Manual bills and payday">
      <div className="fin-head">
        <h2>Manual bills and payday</h2>
        {next && (
          <span className="faint mono">
            Payday {next.days === 0 ? "today" : `in ${next.days} day${next.days === 1 ? "" : "s"}`} · {fmtCents(next.cents)}
          </span>
        )}
      </div>
      {rows.length === 0 && (
        <div className="muted">
          No bill to pay by hand in the next 30 days. When you add a bill, choose BPAY or bank transfer and it shows here and on the
          calendar.
        </div>
      )}
      {rows.map((r) => (
        <div key={r.bill.id} className="fin-row bill-hud">
          <span>
            {r.bill.name}
            <br />
            <span className="faint">
              {format(fromYmd(r.bill.due), "EEE d MMM")} ·{" "}
              {r.daysToBill < 0
                ? `overdue ${-r.daysToBill}d`
                : r.daysToBill === 0
                  ? "today"
                  : `${r.daysToBill} day${r.daysToBill === 1 ? "" : "s"}`}
              {r.bill.reference ? ` · ${r.bill.reference}` : ""}
            </span>
            <br />
            <span className="faint">{r.paydayBeforeBill ? "Payday lands first" : "Due before your next payday"}</span>
          </span>
          <span className="bill-hud-amt">
            <span className="mono">{fmtCents(r.bill.cents)}</span>
            <span className="faint mono">left {fmtCents(r.balanceAfterCents)}</span>
          </span>
          <span className={"fin-flag " + SAFETY[r.safety].cls}>{SAFETY[r.safety].text}</span>
        </div>
      ))}
    </section>
  );
}
