import { parseAmount, parseDueDate } from "../mail/bills";
import { classifyMethod } from "./paymentClassifier";
import type { PayMethod } from "./types";

/** Reads a bill email's text on this PC. Pure: no network, nothing stored. Best effort, a miss leaves the field empty. */

export interface ScannedBill {
  vendor: string;
  cents?: number;
  due?: string;
  reference?: string; // payment reference, or "biller 12345 ref 9876543" for BPAY
  method: PayMethod;
}

/** Known billers: the first match names the vendor. Data only; add a line and a test to add one. */
const VENDORS: [string, RegExp][] = [
  ["Origin Energy", /origin(?: energy)?/i],
  ["AGL", /\bagl\b/i],
  ["Telstra", /telstra/i],
  ["Optus", /optus/i],
  ["EnergyAustralia", /energy ?australia/i],
  ["Sydney Water", /sydney water/i],
  ["Council rates", /\bcouncil\b|\brates notice\b/i],
  ["Water", /\bwater (?:corporation|bill|usage)\b|\bwater\b.*\bbill\b/i],
  ["Strata", /strata|body corporate|owners corporation/i],
];

const BILLER = /biller code[:\s]*(\d{3,6})/i;
const REF = /(?:payment |customer |bpay |invoice )?(?:reference|ref)(?: ?(?:no\.?|number|#))?[:\s]+(\d[\d ]{4,22}\d)/i;

export function scanBillText(subject: string, from: string, text: string, received = new Date()): ScannedBill {
  const all = `${subject}\n${text}`;
  const vendor =
    VENDORS.find(([, re]) => re.test(from) || re.test(subject) || re.test(text.slice(0, 400)))?.[0] ?? from.replace(/<.*>/, "").trim();
  const amount = parseAmount(all);
  const code = BILLER.exec(all)?.[1];
  const ref = REF.exec(all)?.[1]?.replace(/\s+/g, " ").trim();
  const reference = code && ref ? `biller ${code} ref ${ref}` : code ? `biller ${code}` : ref;
  return {
    vendor,
    cents: amount === undefined ? undefined : Math.round(amount * 100),
    due: parseDueDate(all, received),
    reference,
    method: classifyMethod(all),
  };
}
