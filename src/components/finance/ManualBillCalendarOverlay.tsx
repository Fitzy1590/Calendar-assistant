import { addDays } from "date-fns";
import { useEffect, useState } from "react";
import { manualBillsInRange, type BillWarning } from "../../lib/finance/paymentClassifier";
import type { Schedule } from "../../lib/finance/types";
import { listRows, openVault, vaultAvailable } from "../../lib/finance/vault";
import { useStore } from "../../store";
import { fromYmd, ymd } from "../../lib/util";
import { fmtCents } from "../../lib/finance/money";
import { IBell } from "../Icons";

/** Manual bill due dates drawn on the Calendar. Read from the encrypted vault at render time: never a calendar event, never synced. */
export function useManualBills(from: Date, to: Date): Map<string, BillWarning[]> {
  const on = useStore((s) => s.settings.finance.enabled) && vaultAvailable();
  const [rows, setRows] = useState<Schedule[]>([]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    void openVault()
      .then(() => listRows<Schedule>("schedules"))
      .then((r) => live && setRows(r))
      .catch(() => live && setRows([]));
    return () => {
      live = false;
    };
  }, [on]);
  const today = ymd(new Date());
  const map = new Map<string, BillWarning[]>();
  if (!on || !rows.length) return map;
  const last = ymd(addDays(to, -1));
  const hi = last > today ? last : today;
  // a bill is drawn on the day it is due, so keep only those inside this view
  for (const w of manualBillsInRange(rows, today, hi)) {
    const d = fromYmd(w.due);
    if (d < from || d >= to) continue;
    map.set(w.due, [...(map.get(w.due) ?? []), w]);
  }
  return map;
}

export function ManualBillBadge({ w }: { w: BillWarning }) {
  return (
    <div className={`pill bill-warn ${w.level}`} title={w.label} aria-label={w.label}>
      <IBell size={11} />
      <span>
        {w.level === "red" ? "Pay now: " : ""}
        {w.name} {fmtCents(w.cents)}
      </span>
    </div>
  );
}
