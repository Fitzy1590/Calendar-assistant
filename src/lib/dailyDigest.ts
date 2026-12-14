import { addDays, format, startOfDay } from "date-fns";
import { useStore } from "../store";
import { isAndroid, isTauri, notify } from "./platform";
import { upcomingReminders, type Reminder } from "./reminders";
import { ymd } from "./util";

/**
 * One "due today" notification a day, sent at the start of a time window (default 10:00-14:00, this device's local
 * time). Android also schedules the next week's notifications with the OS, so they arrive with the app closed.
 */

export interface Digest {
  day: string; // yyyy-MM-dd
  title: string;
  body: string;
  count: number;
}

const MAX_LINES = 6;

/** What is due on `day`: reminders that alert that day, plus (for today) tasks that are overdue. */
export function dueOn(items: Reminder[], day: Date, today: Date): Reminder[] {
  const start = startOfDay(day).getTime();
  const end = start + 864e5;
  const isToday = ymd(day) === ymd(today);
  return items.filter((r) => (r.at.getTime() >= start && r.at.getTime() < end) || (isToday && r.kind === "task" && r.at.getTime() < start));
}

export function digestFor(items: Reminder[], day: Date): Digest | null {
  if (!items.length) return null;
  const lines = items
    .slice(0, MAX_LINES)
    .map((r) => `${r.kind === "task" ? "Task" : r.kind === "birthday" ? "Birthday" : "Event"}: ${r.title}`);
  if (items.length > MAX_LINES) lines.push(`+${items.length - MAX_LINES} more`);
  return {
    day: ymd(day),
    title: `Due ${format(day, "EEEE d MMM")}: ${items.length} ${items.length === 1 ? "item" : "items"}`,
    body: lines.join("\n"),
    count: items.length,
  };
}

/** The next `days` days' digests (empty days left out). */
export function digestsFor(items: Reminder[], now: Date, days = 7): Digest[] {
  const out: Digest[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(startOfDay(now), i);
    const d = digestFor(dueOn(items, day, now), day);
    if (d) out.push(d);
  }
  return out;
}

export const inWindow = (now: Date, from: number, to: number) => now.getHours() >= from && now.getHours() < to;

const BASE_ID = 9100; // notification ids 9100..9106 belong to the scheduled digests

async function scheduleNative(now: Date, hour: number, digests: Digest[]) {
  const n = await import("@tauri-apps/plugin-notification");
  if (!(await n.isPermissionGranted()) && (await n.requestPermission()) !== "granted") return;
  await n.cancel(Array.from({ length: 7 }, (_, i) => BASE_ID + i));
  for (const d of digests) {
    const at = new Date(`${d.day}T00:00`);
    at.setHours(hour, 0, 0, 0);
    if (at.getTime() <= now.getTime()) continue;
    const i = Math.round((startOfDay(at).getTime() - startOfDay(now).getTime()) / 864e5);
    n.sendNotification({ id: BASE_ID + i, title: d.title, body: d.body, schedule: n.Schedule.at(at, false, false) });
  }
}

/** Call on open and every few minutes: sends today's digest if its window is open, and (Android) refreshes the schedule. */
export async function runDailyDigest(now = new Date()) {
  const st = useStore.getState();
  const s = st.settings;
  const cfg = s.digest;
  if (!s.onboarded || !cfg.enabled) return;
  const today = ymd(now);
  const digests = digestsFor(upcomingReminders(8, now), now);
  const mark = () => st.updateSettings((x) => void (x.digest.last = today));
  if (isTauri() && isAndroid()) {
    const slotOpen = now.getHours() < cfg.from;
    await scheduleNative(now, cfg.from, digests).catch(() => {});
    if (slotOpen && cfg.last !== today) return mark();
  }
  const mine = digests.find((d) => d.day === today);
  if (cfg.last === today || !mine || !inWindow(now, cfg.from, cfg.to)) return;
  mark();
  await notify(mine.title, mine.body);
}
