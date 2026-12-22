import { addDays } from "date-fns";
import { fromYmd, ymd } from "../util";
import { project, shiftWeekend } from "./cashflowEngine";
import { manualBillsInRange, type BillWarning } from "./paymentClassifier";
import { nextPaydays } from "./payCalculator";
import type { Cents, FinAccount, Schedule } from "./types";

/** Manual bills lined up against paydays: will the balance cover each one on the day it is due? Pure. */

export type Safety = "safe" | "tight" | "short";

export interface CountdownRow {
  bill: BillWarning;
  daysToBill: number;
  nextPayday?: { date: string; days: number; cents: Cents };
  paydayBeforeBill: boolean;
  balanceAfterCents: Cents; // projected balance at the end of the due day (the bill is already taken off)
  safety: Safety; // short = below zero, tight = below the buffer
}

export function billCountdown(
  accounts: FinAccount[],
  schedules: Schedule[],
  today: string,
  bufferCents: Cents,
  horizonDays = 30,
): CountdownRow[] {
  const end = ymd(addDays(fromYmd(today), horizonDays));
  const days = new Map(project(accounts, schedules, today, ymd(addDays(fromYmd(end), 2)), bufferCents).map((d) => [d.date, d]));
  const paydays = nextPaydays(schedules, today, horizonDays);
  const diff = (a: string) => Math.round((fromYmd(a).getTime() - fromYmd(today).getTime()) / 864e5);
  return manualBillsInRange(schedules, today, end).map((bill) => {
    const effectiveDay = days.get(shiftWeekend(bill.due, "bill")) ?? days.get(end);
    const bal = effectiveDay?.balanceCents ?? 0;
    const pd = paydays[0];
    return {
      bill,
      daysToBill: bill.days,
      nextPayday: pd && { date: pd.date, days: diff(pd.date), cents: pd.cents },
      paydayBeforeBill: !!paydays.find((p) => p.date <= bill.due),
      balanceAfterCents: bal,
      safety: bal < 0 ? "short" : bal < bufferCents ? "tight" : "safe",
    };
  });
}
