import type { CalEvent } from "../types";

/**
 * South Australian public holidays, shown on the calendar as read-only all-day events (like birthdays, nothing is
 * stored, so they never sync to Google or into backups). Sources: SafeWork SA / Fair Work Ombudsman lists for 2026 and
 * 2027 where stated. The King's Birthday and Labour Day dates are the usual SA rule (2nd Monday in June, 1st Monday in
 * October) checked against the 2025 list; verify them with SafeWork SA before relying on them.
 */

export const HOLIDAY_COLOR = "#2f7d6d";
export const isHolidayEvent = (e: Pick<CalEvent, "id">) => e.id.startsWith("holiday:");

export interface Holiday {
  date: string; // yyyy-mm-dd
  name: string;
  note?: string; // substitute or extra day
}

export const SA_HOLIDAYS: Holiday[] = [
  // 2026
  { date: "2026-01-01", name: "New Year's Day" },
  { date: "2026-01-26", name: "Australia Day" },
  { date: "2026-03-09", name: "Adelaide Cup Day" },
  { date: "2026-04-03", name: "Good Friday" },
  { date: "2026-04-05", name: "Easter Sunday" },
  { date: "2026-04-06", name: "Easter Monday" },
  { date: "2026-04-25", name: "Anzac Day", note: "Saturday; no substitute day in SA" },
  { date: "2026-06-08", name: "King's Birthday" },
  { date: "2026-10-05", name: "Labour Day" },
  { date: "2026-12-25", name: "Christmas Day" },
  { date: "2026-12-26", name: "Proclamation Day (Boxing Day)", note: "Saturday" },
  { date: "2026-12-28", name: "Proclamation Day (substitute)", note: "Extra day for Proclamation Day on a Saturday" },
  // 2027
  { date: "2027-01-01", name: "New Year's Day" },
  { date: "2027-01-26", name: "Australia Day" },
  { date: "2027-03-08", name: "Adelaide Cup Day" },
  { date: "2027-03-26", name: "Good Friday" },
  { date: "2027-03-28", name: "Easter Sunday" },
  { date: "2027-03-29", name: "Easter Monday" },
  { date: "2027-04-25", name: "Anzac Day", note: "Sunday; no substitute day in SA" },
  { date: "2027-06-14", name: "King's Birthday" },
  { date: "2027-10-04", name: "Labour Day" },
  { date: "2027-12-25", name: "Christmas Day", note: "Saturday" },
  { date: "2027-12-26", name: "Proclamation Day (Boxing Day)", note: "Sunday" },
  { date: "2027-12-27", name: "Christmas Day (substitute)", note: "Extra day for Christmas on a Saturday" },
  { date: "2027-12-28", name: "Proclamation Day (substitute)", note: "Extra day for Proclamation Day on a Sunday" },
];

export const holidayYears = () => [...new Set(SA_HOLIDAYS.map((h) => +h.date.slice(0, 4)))].sort();

/** Holidays as all-day calendar events. Pure: takes the list so tests can pass their own. */
export function holidayEvents(list: Holiday[] = SA_HOLIDAYS): CalEvent[] {
  return list.map((h) => {
    const d = new Date(`${h.date}T00:00`);
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const ymdOf = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    return {
      id: `holiday:${h.date}`,
      updatedAt: 0,
      title: h.name,
      start: `${h.date}T00:00`,
      end: `${ymdOf(next)}T00:00`,
      allDay: true,
      color: HOLIDAY_COLOR,
      notes: h.note,
      source: "manual",
    };
  });
}
