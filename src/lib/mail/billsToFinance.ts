import { scanBillText } from "../finance/emailBillScanner";
import { isManual } from "../finance/paymentClassifier";
import type { FinAccount, Schedule } from "../finance/types";
import { deleteRow, listRows, openVault, putRow, vaultAvailable } from "../finance/vault";
import { useStore } from "../../store";
import type { MailMessage } from "./types";

/**
 * Copies unpaid bills that must be paid by hand (BPAY / transfer) from the mail cache into the encrypted finance vault,
 * so the Calendar can warn about them. Only vendor, amount, due date, reference and method are saved; never the email.
 * Safe to run again: each bill is one row, `mail:<message id>`. A bill marked paid, or no longer manual, is removed.
 */
export async function syncBillsToFinance(messages: MailMessage[]): Promise<number> {
  if (!vaultAvailable() || !useStore.getState().settings.finance.enabled) return 0;
  await openVault();
  const [accounts, rows] = await Promise.all([listRows<FinAccount>("accounts"), listRows<Schedule>("schedules")]);
  const mine = new Map(rows.filter((r) => r.source === "email").map((r) => [r.id, r]));
  let changed = 0;
  const keep = new Set<string>();
  for (const m of messages) {
    if (!m.bill || m.paid || m.muted) continue;
    const s = scanBillText(m.subject, m.from.name || m.from.address, m.text ?? m.preview, new Date(m.receivedAt));
    const due = m.dueDate ?? s.due;
    const cents = m.amount !== undefined ? Math.round(m.amount * 100) : s.cents;
    if (!isManual(s.method) || !due || !cents || !accounts.length) continue;
    const id = `mail:${m.id}`;
    keep.add(id);
    const row: Schedule = {
      id,
      accountId: mine.get(id)?.accountId ?? accounts[0].id,
      name: s.vendor,
      kind: "bill",
      cents,
      start: due,
      every: "once",
      method: s.method,
      reference: s.reference,
      source: "email",
    };
    const old = mine.get(id);
    if (!old || old.cents !== cents || old.start !== due || old.method !== s.method || old.name !== s.vendor) {
      await putRow("schedules", id, row);
      changed++;
    }
  }
  for (const id of mine.keys())
    if (!keep.has(id)) {
      await deleteRow("schedules", id);
      changed++;
    }
  return changed;
}
