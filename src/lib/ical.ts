import ICAL from "ical.js";
import { addDays, addMonths } from "date-fns";
import type { CalEvent } from "../types";
import { parseRecurrence } from "./googleMap";
import { localIso, ymd } from "./util";

/**
 * iCalendar (.ics) text -> this app's events. Pure: no store, no network (unit-tested in ical.test.ts).
 *  - Times: VTIMEZONE blocks (Outlook's "AUS Eastern Standard Time"…), IANA TZIDs without a block, UTC and floating
 *    times all end up as this device's wall clock ("yyyy-MM-ddTHH:mm"). All-day events run midnight to next midnight.
 *  - Repeats: an RRULE our `Recurrence` can say exactly is kept as one repeating event (EXDATEs become `exceptions`).
 *    Anything richer ("2nd Tuesday", several month days…) is expanded into single events for `horizonMonths`.
 *  - A changed single occurrence (RECURRENCE-ID) is its own event and its series skips that date, as with Google.
 */

export interface IcalItem
  extends Pick<CalEvent, "title" | "start" | "end" | "allDay" | "location" | "notes" | "recurrence" | "exceptions"> {
  key: string; // stable per item: UID, UID@yyyy-mm-dd (changed occurrence) or UID#yyyy-mm-dd (expanded occurrence)
}

const MAX_EXPANDED = 500;
const pad = (n: number) => String(n).padStart(2, "0");

/** Is `tz` a time zone this device's Intl knows (an IANA name)? */
function knownZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Offset of `tz` from UTC at instant `ms`, in ms. */
function zoneOffset(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const v = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second")) - ms;
}

/** Wall-clock time in IANA zone `tz` -> instant. Re-checked once so a DST change between the guess and the answer is caught. */
function fromZone(t: ICAL.Time, tz: string) {
  const wall = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second);
  let ms = wall - zoneOffset(wall, tz);
  ms = wall - zoneOffset(ms, tz);
  return new Date(ms);
}

/** An ICAL time as an instant on this device. `tzid` is the property's TZID (used when no VTIMEZONE defined it). */
function toDate(t: ICAL.Time, tzid?: string): Date {
  if (t.isDate) return new Date(t.year, t.month - 1, t.day);
  const zone = t.zone?.tzid;
  if (zone && zone !== "floating") return t.toJSDate(); // UTC or a registered VTIMEZONE
  if (tzid && knownZone(tzid)) return fromZone(t, tzid);
  return new Date(t.year, t.month - 1, t.day, t.hour, t.minute, t.second); // floating: same wall clock everywhere
}

const ymdOf = (t: ICAL.Time, tzid?: string) => (t.isDate ? `${t.year}-${pad(t.month)}-${pad(t.day)}` : ymd(toDate(t, tzid)));

/** Can our Recurrence say this rule exactly? (freq, interval, weekly days, until, count; month day / month only when they match DTSTART) */
function fits(rule: ICAL.Recur, start: ICAL.Time) {
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(rule.freq)) return false;
  for (const [k, v] of Object.entries(rule.parts ?? {})) {
    const vals = (Array.isArray(v) ? v : [v]).map(String);
    if (k === "BYDAY" && rule.freq === "WEEKLY" && vals.every((d) => /^[A-Z]{2}$/.test(d))) continue;
    if (k === "BYMONTHDAY" && rule.freq !== "DAILY" && rule.freq !== "WEEKLY" && vals.length === 1 && +vals[0] === start.day) continue;
    if (k === "BYMONTH" && rule.freq === "YEARLY" && vals.length === 1 && +vals[0] === start.month) continue;
    return false;
  }
  return true;
}

/** "That isn't a calendar file" rather than a parser stack trace. */
function parseRoot(text: string): ICAL.Component {
  try {
    const root = new ICAL.Component(ICAL.parse(text));
    if (root.name !== "vcalendar") throw new Error("not a calendar");
    return root;
  } catch {
    throw new Error("That isn't an iCal (.ics) calendar.");
  }
}

export function parseIcal(text: string, opts: { now?: Date; horizonMonths?: number } = {}): IcalItem[] {
  const root = parseRoot(text);
  for (const tz of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(tz);
  const now = opts.now ?? new Date();
  const horizon = addMonths(now, opts.horizonMonths ?? 12);

  const vevents = root.getAllSubcomponents("vevent");
  const changed = new Map<string, Set<string>>(); // UID -> dates of occurrences that have their own VEVENT
  const out: IcalItem[] = [];

  const item = (v: ICAL.Component, ev: ICAL.Event, s: Date, e: Date, allDay: boolean, key: string): IcalItem => {
    if (e <= s) e = allDay ? addDays(s, 1) : new Date(s.getTime() + 3600e3); // no DTEND / DURATION
    const notes = ev.description?.trim().slice(0, 2000);
    return {
      key,
      title: ev.summary?.trim() || "Untitled",
      start: localIso(s),
      end: localIso(e),
      allDay,
      location: ev.location?.trim() || undefined,
      notes: notes || undefined,
    };
  };

  // 1. changed single occurrences
  for (const v of vevents) {
    const ev = new ICAL.Event(v);
    if (!ev.uid || !ev.recurrenceId) continue;
    const rid = v.getFirstProperty("recurrence-id");
    const day = ymdOf(ev.recurrenceId, rid?.getParameter("tzid") as string | undefined);
    changed.set(ev.uid, (changed.get(ev.uid) ?? new Set()).add(day));
    if (String(v.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED") continue;
    const tzid = v.getFirstProperty("dtstart")?.getParameter("tzid") as string | undefined;
    out.push(item(v, ev, toDate(ev.startDate, tzid), toDate(ev.endDate, tzid), ev.startDate.isDate, `${ev.uid}@${day}`));
  }

  // 2. single events and series
  vevents.forEach((v, i) => {
    const ev = new ICAL.Event(v);
    if (ev.recurrenceId || !ev.startDate) return;
    if (String(v.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED") return;
    const uid = ev.uid || `noid-${i}`;
    const tzid = v.getFirstProperty("dtstart")?.getParameter("tzid") as string | undefined;
    const allDay = ev.startDate.isDate;
    const s0 = toDate(ev.startDate, tzid);
    const e0 = toDate(ev.endDate, tzid);
    const skip = changed.get(uid) ?? new Set<string>();
    const rule = v.getFirstPropertyValue("rrule") as ICAL.Recur | null;

    if (!rule) {
      out.push(item(v, ev, s0, e0, allDay, uid));
      return;
    }
    if (fits(rule, ev.startDate) && !v.hasProperty("rdate")) {
      const exdates = v
        .getAllProperties("exdate")
        .flatMap((p) => p.getValues().map((t) => ymdOf(t as ICAL.Time, p.getParameter("tzid") as string | undefined)));
      const { recurrence } = parseRecurrence([`RRULE:${rule.toString()}`]);
      const exceptions = [...new Set([...exdates, ...skip])].sort();
      out.push({ ...item(v, ev, s0, e0, allDay, uid), recurrence, exceptions: exceptions.length ? exceptions : undefined });
      return;
    }
    // expand: occurrences from a month ago up to the horizon
    const dur = Math.max(e0.getTime() - s0.getTime(), 0);
    const from = addMonths(now, -1);
    const it = ev.iterator();
    for (let n = 0, made = 0; n < 20000 && made < MAX_EXPANDED; n++) {
      const t = it.next();
      if (!t) break;
      const s = toDate(t, tzid);
      if (s > horizon) break;
      const day = ymdOf(t, tzid);
      if (s.getTime() + dur < from.getTime() || skip.has(day)) continue;
      out.push(item(v, ev, s, new Date(s.getTime() + dur), allDay, `${uid}#${day}`));
      made++;
    }
  });

  return out.sort((a, b) => a.start.localeCompare(b.start));
}

/** webcal:// links are plain https underneath; anything other than http(s) is refused. */
export function normaliseFeedUrl(raw: string): string {
  const u = raw.trim().replace(/^webcals?:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(u);
  } catch {
    throw new Error("That isn't a web link. It should start with https:// or webcal://");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only https:// and webcal:// links can be added.");
  return url.toString();
}
