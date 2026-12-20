import { addDays } from "date-fns";
import { fromYmd, ymd } from "../util";
import { dueDates } from "./cashflowEngine";
import { fmtCents } from "./money";
import type { Cents, PayMethod, Schedule } from "./types";

/** Manual (you must pay) vs automatic (it pays itself). Pure. Unclear text is "unknown", which never warns. */

const AUTO_DEBIT =
  /\b(direct debit|direct-debit|will be debited|auto[- ]?debit|debited (?:from|on)|automatic(?:ally)? (?:payment|deducted|charged))\b/i;
const AUTO_CARD =
  /\b(auto[- ]?pay|autopay|card on file|(?:will|has) (?:be|been) charged to (?:your )?card|recurring payment|auto[- ]?renew|renews? automatically)\b/i;
const BPAY = /\bb-?pay\b|\bbiller code\b/i;
const TRANSFER =
  /\b(bank transfer|eft|pay(?:ment)? by transfer|(?:bsb|account number|acc(?:ount)? no)\b|pay to (?:the )?account|internet banking|pay by)\b/i;
/** Names that renew by themselves: never a calendar warning even with unclear text. */
const SUBSCRIPTION =
  /\b(netflix|spotify|disney|youtube premium|apple\.com\/bill|prime video|stan\b|binge|kayo|paramount|adobe|microsoft 365|dropbox|icloud|google one|chatgpt|openai)\b/i;

export function classifyMethod(text: string): PayMethod {
  if (AUTO_DEBIT.test(text)) return "direct_debit";
  if (AUTO_CARD.test(text) || SUBSCRIPTION.test(text)) return "card_autopay";
  if (BPAY.test(text)) return "bpay";
  if (TRANSFER.test(text)) return "transfer";
  return "unknown";
}

/** A statement line tells you how a past bill was paid. */
export function classifyStatementLine(desc: string): PayMethod {
  if (/\bb-?pay\b/i.test(desc)) return "bpay";
  if (/\b(direct debit|d\/d|dd )\b/i.test(desc)) return "direct_debit";
  if (SUBSCRIPTION.test(desc) || /\b(visa purchase|card purchase|recurring)\b/i.test(desc)) return "card_autopay";
  if (/\b(transfer to|osko|payid|pay anyone|internet transfer|online transfer)\b/i.test(desc)) return "transfer";
  return "unknown";
}

export const isManual = (m: PayMethod | undefined): boolean => m === "bpay" || m === "transfer";

export type WarnLevel = "amber" | "red" | "later";

export interface BillWarning {
  id: string;
  name: string;
  cents: Cents;
  due: string;
  days: number; // whole days from today; negative = overdue
  level: WarnLevel;
  method: PayMethod;
  reference?: string;
  /** "Manual BPAY due soon: Electricity ($240.00)" or "Action required: ..." */
  label: string;
}

const METHOD_NAME: Record<PayMethod, string> = {
  bpay: "BPAY",
  transfer: "transfer",
  direct_debit: "direct debit",
  card_autopay: "card",
  unknown: "",
};

/** Only the bills that need a warning now: amber within 3 days, red within 1 day or overdue. */
export const manualWarnings = (schedules: Schedule[], today: string): BillWarning[] =>
  manualBillsInRange(schedules, today, ymd(addDays(fromYmd(today), 3))).filter((w) => w.level !== "later");

/** Manual bills due up to `horizon` (overdue one-offs stay red, farther ones are "later"). Autopay and unknown methods are left out. */
export function manualBillsInRange(schedules: Schedule[], today: string, horizon: string): BillWarning[] {
  const back = ymd(addDays(fromYmd(today), -30));
  const out: BillWarning[] = [];
  for (const s of schedules) {
    if (s.kind !== "bill" || !isManual(s.method)) continue;
    for (const due of dueDates(s, back, horizon)) {
      const days = Math.round((fromYmd(due).getTime() - fromYmd(today).getTime()) / 864e5);
      if (days < 0 && s.every !== "once") continue; // only a one-off bill can still be unpaid in the past
      const level: WarnLevel = days <= 1 ? "red" : days <= 3 ? "amber" : "later";
      const m = METHOD_NAME[s.method!];
      const when =
        days < 0
          ? `overdue by ${-days} day${days === -1 ? "" : "s"}`
          : days === 0
            ? "due today"
            : days === 1
              ? "due tomorrow"
              : `due in ${days} days`;
      const label =
        level === "red"
          ? `Action required: ${s.name} manual ${m} ${when} (${fmtCents(s.cents)})`
          : `Manual ${m} ${when}: ${s.name} (${fmtCents(s.cents)})`;
      out.push({ id: `${s.id}@${due}`, name: s.name, cents: s.cents, due, days, level, method: s.method!, reference: s.reference, label });
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id));
}
