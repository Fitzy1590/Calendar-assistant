import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  differenceInCalendarDays,
  differenceInMinutes,
  getDay,
  isAfter,
  isBefore,
  startOfDay,
  startOfWeek,
} from "date-fns";
import type { CalEvent } from "../types";
import { fromYmd, localIso, ymd } from "./util";

export interface Occurrence {
  event: CalEvent;
  start: Date;
  end: Date;
  key: string; // eventId@yyyy-mm-dd, stable per instance
}

const MAX_ITER = 5000;

/** Expand an event (single or recurring) into concrete occurrences overlapping [from, to). */
export function occurrences(ev: CalEvent, from: Date, to: Date): Occurrence[] {
  if (ev.deleted) return [];
  const start0 = fromYmd(ev.start);
  const end0 = fromYmd(ev.end);
  const dur = Math.max(differenceInMinutes(end0, start0), 0);
  // all-day events span whole calendar days, so a 23 or 25 hour DST day can't spill into the next one
  const days = ev.allDay ? differenceInCalendarDays(end0, start0) : 0;
  const make = (s: Date): Occurrence => ({
    event: ev,
    start: s,
    end: days > 0 ? addDays(s, days) : new Date(s.getTime() + dur * 60000),
    key: `${ev.id}@${ymd(s)}`,
  });
  const overlaps = (s: Date) => {
    const e = new Date(s.getTime() + Math.max(dur, 1) * 60000);
    return isBefore(s, to) && isAfter(e, from);
  };

  const r = ev.recurrence;
  if (!r) return overlaps(start0) ? [make(start0)] : [];

  const out: Occurrence[] = [];
  const until = r.until ? addDays(fromYmd(r.until), 1) : undefined;
  const skip = new Set(ev.exceptions ?? []);
  const interval = Math.max(1, r.interval || 1);
  let emitted = 0;

  const consider = (s: Date) => {
    if (isBefore(s, start0)) return true;
    if (until && !isBefore(s, until)) return false;
    if (r.count && emitted >= r.count) return false;
    emitted++;
    if (!skip.has(ymd(s)) && overlaps(s)) out.push(make(s));
    return !isAfter(s, to);
  };

  if (r.freq === "weekly" && r.byWeekday?.length) {
    const days = [...r.byWeekday].sort();
    let week = addWeeks(startOfWeek(start0, { weekStartsOn: 0 }), skipTo(r, start0, from, dur, interval) * interval);
    for (let i = 0; i < MAX_ITER; i++) {
      for (const wd of days) {
        const d = addDays(week, wd);
        const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), start0.getHours(), start0.getMinutes());
        if (!consider(s)) return out;
      }
      week = addWeeks(week, interval);
    }
    return out;
  }

  const step = { daily: addDays, weekly: addWeeks, monthly: addMonths, yearly: addYears }[r.freq];
  const first = skipTo(r, start0, from, dur, interval);
  for (let i = first; i < first + MAX_ITER; i++) {
    let s = step(start0, i * interval);
    // a 29 February birthday is marked on 1 March in other years, the same day Reminders uses
    if (ev.id.startsWith("bday:") && start0.getDate() === 29 && s.getDate() === 28) s = addDays(s, 1);
    // addMonths clamps the 31st to month end; skip clamped dates so "31st monthly" behaves like calendars do.
    if ((r.freq === "monthly" || r.freq === "yearly") && s.getDate() !== start0.getDate() && !ev.id.startsWith("bday:")) continue;
    if (!consider(s)) return out;
  }
  return out;
}

/**
 * Index of the first step worth looking at, so an old daily or weekly series isn't walked from its first day on every
 * redraw (and doesn't run out of iterations after about 13 years). A series with a count has to be counted from the start.
 */
function skipTo(r: NonNullable<CalEvent["recurrence"]>, start0: Date, from: Date, durMins: number, interval: number) {
  if (r.count || (r.freq !== "daily" && r.freq !== "weekly")) return 0;
  const days = differenceInCalendarDays(from, start0) - Math.ceil(durMins / 1440);
  return Math.max(0, Math.floor(days / ((r.freq === "weekly" ? 7 : 1) * interval)) - 1);
}

export function occurrencesInRange(events: CalEvent[], from: Date, to: Date): Occurrence[] {
  return events.flatMap((e) => occurrences(e, from, to)).sort((a, b) => a.start.getTime() - b.start.getTime());
}

export function occurrencesOnDay(events: CalEvent[], day: Date) {
  const s = startOfDay(day);
  return occurrencesInRange(events, s, addDays(s, 1));
}

export function describeRecurrence(r?: CalEvent["recurrence"]) {
  if (!r) return "Does not repeat";
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const unit = { daily: "day", weekly: "week", monthly: "month", yearly: "year" }[r.freq];
  let s = r.interval > 1 ? `Every ${r.interval} ${unit}s` : `Every ${unit}`;
  if (r.freq === "weekly" && r.byWeekday?.length) s += ` on ${r.byWeekday.map((d) => names[d]).join(", ")}`;
  if (r.until) s += ` until ${r.until}`;
  if (r.count) s += `, ${r.count} times`;
  return s;
}

/** Shift a single occurrence start into the series' time while keeping its weekday; used by drag/move. */
export function withDate(ev: CalEvent, day: Date): Pick<CalEvent, "start" | "end"> {
  const s = fromYmd(ev.start);
  const e = fromYmd(ev.end);
  const ns = new Date(day.getFullYear(), day.getMonth(), day.getDate(), s.getHours(), s.getMinutes());
  return { start: localIso(ns), end: localIso(new Date(ns.getTime() + (e.getTime() - s.getTime()))) };
}

export const weekdayOf = (d: Date) => getDay(d);
