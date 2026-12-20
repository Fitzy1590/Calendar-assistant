import { cancelGuide, KNOWN, type CancelGuide } from "../subscriptions";
import { fromYmd } from "../util";
import { brandFor, type Brand } from "./brandIcons";
import { isPriceHike, hikePercent, monthlyCents, type SubRecord } from "./subscriptionTracker";
import type { Cents } from "./types";

/** Active subscriptions ready for the logo grid, each with a cancel link and steps. Pure. Nothing is ever cancelled for you. */

export interface SubTile {
  id: string;
  name: string;
  cents: Cents;
  monthlyCents: Cents;
  cadence: SubRecord["cadence"];
  nextDate: string;
  daysToRenewal: number;
  hikePercent?: number;
  brand: Brand | null;
  cancelUrl?: string; // the provider's own account page, when known
  guide: CancelGuide;
}

export function subscriptionTiles(records: SubRecord[], today: string): SubTile[] {
  return records
    .map((r) => {
      const known = KNOWN.find((k) => k.name === r.name || k.match.test(r.name));
      const name = known?.name ?? r.name;
      return {
        id: r.id,
        name: r.name,
        cents: r.cents,
        monthlyCents: monthlyCents(r),
        cadence: r.cadence,
        nextDate: r.nextDate,
        daysToRenewal: Math.round((fromYmd(r.nextDate).getTime() - fromYmd(today).getTime()) / 864e5),
        hikePercent:
          r.previousCents !== undefined && isPriceHike(r.previousCents, r.cents) ? hikePercent(r.previousCents, r.cents) : undefined,
        brand: brandFor(name),
        cancelUrl: known?.manage,
        guide: cancelGuide({ name, known: !!known, via: undefined }),
      };
    })
    .sort((a, b) => b.monthlyCents - a.monthlyCents || a.name.localeCompare(b.name));
}

export const totalMonthly = (tiles: SubTile[]): Cents => tiles.reduce((n, t) => n + t.monthlyCents, 0);
