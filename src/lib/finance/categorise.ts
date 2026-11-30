import { merchantKey } from "../subscriptions";
import type { Cents, TxnRow } from "./types";

/** Sorts statement lines into types of spending by what the description says. Pure, runs on this PC, nothing is uploaded. */

export const SPEND_CATEGORIES = [
  "Groceries",
  "Eating out",
  "Transport",
  "Housing",
  "Bills & utilities",
  "Subscriptions",
  "Shopping",
  "Health",
  "Entertainment",
  "Travel",
  "Fees & interest",
  "Cash",
  "Other",
] as const;
export const OTHER_CATEGORIES = ["Income", "Transfers"] as const;
export const ALL_CATEGORIES = [...SPEND_CATEGORIES, ...OTHER_CATEGORIES] as const;
export type SpendCategory = (typeof SPEND_CATEGORIES)[number];
export type Category = (typeof ALL_CATEGORIES)[number];

const NEEDS: Category[] = ["Groceries", "Transport", "Housing", "Bills & utilities", "Health", "Fees & interest"];
const WANTS: Category[] = ["Eating out", "Subscriptions", "Shopping", "Entertainment", "Travel"];
export const bucketOf = (c: Category): "needs" | "wants" | "other" => (NEEDS.includes(c) ? "needs" : WANTS.includes(c) ? "wants" : "other");

/** First match wins, so the specific rules come before the broad ones. */
const RULES: [Category, RegExp][] = [
  ["Transfers", /\b(transfer|osko|payid|internal|to savings|from savings|credit card payment|card payment)\b/],
  ["Cash", /\b(atm|cash out|cash withdrawal|withdrawal)\b/],
  ["Fees & interest", /\b(fee|interest charge|overdrawn|overdrawing|account keeping|late payment|dishonour)\b/],
  [
    "Subscriptions",
    /netflix|spotify|disney|stan\b|binge|foxtel|kayo|paramount|prime video|youtube ?premium|apple\.com\/bill|icloud|google ?\*? ?(one|storage)|dropbox|adobe|openai|chatgpt|anthropic|claude\.ai|github|canva|audible|patreon|xbox|playstation|nintendo|gym|anytime fitness|membership|subscription/,
  ],
  [
    "Groceries",
    /woolworths|woolies|coles|aldi|iga\b|harris farm|foodworks|costco|supermarket|grocer|fruit|butcher|bakery|bakers delight|drakes|spar\b/,
  ],
  [
    "Eating out",
    /mcdonald|kfc|hungry jack|subway|domino|pizza|guzman|nando|grill'?d|oporto|red rooster|starbucks|gloria jean|cafe|coffee|restaurant|kitchen|bistro|sushi|thai|noodle|burger|uber ?\*? ?eats|doordash|menulog|deliveroo|bar\b|pub\b|hotel|tavern|bottle ?o|dan murphy|liquorland|bws/,
  ],
  [
    "Transport",
    /\b(uber|ola|didi|opal|myki|go card|translink|metro|transperth|ptv|taxi|13cabs|parking|toll|linkt|e-?toll|caltex|ampol|bp\b|shell|7-?eleven|united petrol|puma|viva energy|petrol|fuel|servo|racv|nrma|rego|registration|car wash)\b|service nsw|vicroads/,
  ],
  ["Housing", /\b(rent|mortgage|strata|body corporate|council|rates|real estate|realestate|landlord|bond)\b/],
  [
    "Bills & utilities",
    /telstra|optus|vodafone|tpg|aussie broadband|belong|boost mobile|amaysim|internet|nbn|agl|origin energy|energy australia|alinta|red energy|simply energy|electricity|gas\b|sydney water|water bill|insurance|aami|allianz|nrma ins|medibank|bupa|hcf|nib|ahm|bpay|centrelink|ato\b/,
  ],
  [
    "Health",
    /chemist|pharmacy|priceline|terry white|amcal|doctor|medical|dental|dentist|physio|optometr|specsavers|opsm|hospital|pathology|clinic|health/,
  ],
  ["Entertainment", /cinema|hoyts|event cinemas|ticketek|ticketmaster|moshtix|steam|bowling|zoo|museum|theatre|concert|timezone/],
  [
    "Travel",
    /qantas|jetstar|virgin australia|rex\b|airline|airbnb|booking\.com|hotels?\.com|expedia|flight|webjet|trivago|hostel|resort|motel/,
  ],
  [
    "Shopping",
    /amazon|ebay|kmart|target|big w|bunnings|jb hi-?fi|officeworks|harvey norman|ikea|myer|david jones|uniqlo|cotton on|h&m|zara|the iconic|catch\.com|temu|aliexpress|paypal|apple store|best ?& ?less|rebel|anaconda|bcf|supercheap|repco|mitre ?10|spotlight|dymocks|kinokuniya|booktopia/,
  ],
];

export function autoCategory(desc: string, cents: Cents): Category {
  const d = desc.toLowerCase();
  const hit = RULES.find(([, re]) => re.test(d))?.[0];
  if (cents > 0) return hit === "Transfers" ? "Transfers" : "Income";
  return hit ?? "Other";
}

/** The person's own choice wins over the automatic guess. */
export const categoryOf = (r: TxnRow): Category =>
  (ALL_CATEGORIES as readonly string[]).includes(r.category ?? "") ? (r.category as Category) : autoCategory(r.desc, r.cents);

/** Rows to save after moving every line from one merchant into `category`. */
export function withCategory(rows: TxnRow[], key: string, category: Category): TxnRow[] {
  return rows.filter((r) => merchantKey(r.desc) === key && categoryOf(r) !== category).map((r) => ({ ...r, category }));
}

/** Months (yyyy-MM) that have lines, newest first. */
export const monthsOf = (rows: TxnRow[]): string[] => [...new Set(rows.map((r) => r.date.slice(0, 7)))].sort().reverse();

export interface MerchantTotal {
  key: string;
  label: string;
  totalCents: Cents; // positive: money out
  count: number;
}
export interface CategoryTotal {
  category: Category;
  totalCents: Cents; // positive: money out
  count: number;
  merchants: MerchantTotal[];
}
export interface Breakdown {
  spent: CategoryTotal[]; // biggest first
  spentCents: Cents; // all money out except transfers
  incomeCents: Cents;
  needsCents: Cents;
  wantsCents: Cents;
}

/** Where the money went in one month ("all" = every imported line). Transfers between your own accounts are left out of spending. */
export function breakdown(rows: TxnRow[], month: string): Breakdown {
  const cats = new Map<Category, CategoryTotal>();
  let incomeCents = 0;
  for (const r of rows) {
    if (month !== "all" && !r.date.startsWith(month)) continue;
    const c = categoryOf(r);
    if (c === "Transfers") continue;
    if (r.cents >= 0) {
      incomeCents += r.cents;
      continue;
    }
    const cat = cats.get(c) ?? { category: c, totalCents: 0, count: 0, merchants: [] };
    cat.totalCents -= r.cents;
    cat.count++;
    const key = merchantKey(r.desc);
    let m = cat.merchants.find((x) => x.key === key);
    if (!m) cat.merchants.push((m = { key, label: r.desc, totalCents: 0, count: 0 }));
    m.totalCents -= r.cents;
    m.count++;
    cats.set(c, cat);
  }
  const spent = [...cats.values()].sort((a, b) => b.totalCents - a.totalCents);
  for (const c of spent) c.merchants.sort((a, b) => b.totalCents - a.totalCents);
  const sum = (f: (c: CategoryTotal) => boolean) => spent.filter(f).reduce((n, c) => n + c.totalCents, 0);
  return {
    spent,
    spentCents: sum(() => true),
    incomeCents,
    needsCents: sum((c) => bucketOf(c.category) === "needs"),
    wantsCents: sum((c) => bucketOf(c.category) === "wants"),
  };
}
