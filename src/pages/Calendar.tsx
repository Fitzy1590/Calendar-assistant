import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  differenceInMinutes,
  format,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  getWeek,
} from "date-fns";
import { ManualBillBadge, useManualBills } from "../components/finance/ManualBillCalendarOverlay";
import { calendarEvents, isBirthdayEvent } from "../lib/birthdays";
import { isHolidayEvent } from "../lib/holidays";
import { HolidayList } from "../components/HolidayList";
import { BirthdaySync } from "../components/BirthdaySync";
import { AddIcal } from "../components/AddIcal";
import { useGoogleSyncItem } from "../components/GoogleSyncButton";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CalEvent, Task } from "../types";
import { live, useStore } from "../store";
import { occurrencesInRange, type Occurrence } from "../lib/recurrence";
import { useForecast, useNow } from "../lib/hooks";
import { cx, fmtTime, localIso, ymd } from "../lib/util";
import { skyOf } from "../lib/weather";
import { EventEditor } from "../components/EventEditor";
import { MiniCalendar } from "../components/MiniCalendar";
import { IDrop, ILeft, IPlus, IRight, WeatherIcon } from "../components/Icons";
import { Menu, PageHead, Seg, Toggle } from "../components/ui";

type View = "day" | "week" | "month" | "year";
const HOUR_PX = 48;

export function Calendar() {
  const s = useStore();
  const cfg = s.settings.pages.calendar;
  const view = cfg.view;
  const setView = (v: View) => s.updateSettings((st) => void (st.pages.calendar.view = v));
  const [cursor, setCursor] = useState(new Date());
  const [jump, setJump] = useState(0); // bumping it re-scrolls the day/week grid to now
  const [edit, setEdit] = useState<{ ev: Partial<CalEvent>; occ?: string } | null>(null);
  const [custom, setCustom] = useState(false);
  const ws = s.settings.weekStartsOn;

  const step = (n: number) =>
    setCursor((c) =>
      view === "day" ? addDays(c, n) : view === "week" ? addWeeks(c, n) : view === "month" ? addMonths(c, n) : addYears(c, n),
    );
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,textarea,select")) return;
      const inGrid = !!(e.target as HTMLElement).closest('[role="gridcell"]'); // the month grid uses the arrows itself
      if (e.key === "ArrowLeft" && !inGrid) step(-1);
      if (e.key === "ArrowRight" && !inGrid) step(1);
      if (e.key === "t") setCursor(new Date());
      const map: Record<string, View> = { d: "day", w: "week", m: "month", y: "year" };
      if (map[e.key]) setView(map[e.key]);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const title =
    view === "day"
      ? format(cursor, "EEEE d MMMM yyyy")
      : view === "week"
        ? `${format(startOfWeek(cursor, { weekStartsOn: ws }), "d MMM")} – ${format(addDays(startOfWeek(cursor, { weekStartsOn: ws }), 6), "d MMM yyyy")}`
        : view === "month"
          ? format(cursor, "MMMM yyyy")
          : format(cursor, "yyyy");

  const newAt = (d: Date, allDay = false) =>
    setEdit({
      ev: allDay
        ? { start: localIso(startOfDay(d)), end: localIso(addDays(startOfDay(d), 1)), allDay: true }
        : { start: localIso(d), end: localIso(new Date(d.getTime() + 3600e3)) },
    });
  // the top-bar + opens a new event on the next whole hour
  useEffect(() => {
    if (!s.quickAdd) return;
    s.setUi({ quickAdd: false });
    const d = new Date();
    d.setMinutes(0, 0, 0);
    newAt(new Date(d.getTime() + 3600e3));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.quickAdd]);
  const openOcc = (o: Occurrence) => {
    if (isBirthdayEvent(o.event)) return s.setPage("contacts"); // birthdays are edited on the contact
    if (isHolidayEvent(o.event)) return setHolidays(true); // public holidays come from the list, not edited
    setEdit({ ev: o.event, occ: ymd(o.start) });
  };
  const google = useGoogleSyncItem();
  const [bdays, setBdays] = useState(false);
  const [ical, setIcal] = useState(false);
  const [holidays, setHolidays] = useState(false);

  return (
    <>
      <PageHead
        title="Calendar"
        actions={
          <>
            <Menu
              text="Holidays"
              label="Public holidays"
              items={[
                { label: "View South Australian public holidays", onClick: () => setHolidays(true) },
                {
                  label: s.settings.pages.calendar.showHolidays ? "Hide holidays on calendar" : "Show holidays on calendar",
                  onClick: () => s.updateSettings((st) => void (st.pages.calendar.showHolidays = !st.pages.calendar.showHolidays)),
                },
              ]}
            />
            <Menu
              text="Connect"
              label="Connect a calendar or import events"
              items={[
                ...(google ? [google] : []),
                { label: "Add iCal link or file", onClick: () => setIcal(true) },
                { label: "Sync birthdays", onClick: () => setBdays(true) },
                { label: "Scan email for events", onClick: () => s.setUi({ emailImportOpen: true }) },
              ]}
            />
            <button className="btn primary" onClick={() => newAt(new Date(new Date().setMinutes(0, 0, 0) + 3600e3))}>
              <IPlus /> New event
            </button>
          </>
        }
        open={custom}
        setOpen={setCustom}
        customise={
          <div className="row" style={{ gap: 24 }}>
            <span className="row">
              <Toggle
                checked={cfg.showTasks}
                onChange={(v) => s.updateSettings((st) => void (st.pages.calendar.showTasks = v))}
                label="Show tasks"
              />{" "}
              Show tasks on the calendar
            </span>
            <span className="row">
              <Toggle
                checked={cfg.showBirthdays}
                onChange={(v) => s.updateSettings((st) => void (st.pages.calendar.showBirthdays = v))}
                label="Show birthdays"
              />{" "}
              Show birthdays
            </span>
            <label className="row">
              Day starts at
              <select
                className="input"
                style={{ width: 90 }}
                value={cfg.dayStartHour}
                onChange={(e) => s.updateSettings((st) => void (st.pages.calendar.dayStartHour = +e.target.value))}
              >
                {Array.from({ length: 12 }, (_, h) => (
                  <option key={h} value={h}>
                    {h}:00
                  </option>
                ))}
              </select>
            </label>
            <label className="row">
              Week starts
              <Seg
                value={String(ws)}
                onChange={(v) => s.updateSettings((st) => void (st.weekStartsOn = +v as 0 | 1))}
                options={[
                  { value: "1", label: "Mon" },
                  { value: "0", label: "Sun" },
                ]}
              />
            </label>
          </div>
        }
      />
      <div className="cal-toolbar">
        <button className="btn" onClick={() => (setCursor(new Date()), setJump((n) => n + 1))}>
          Today
        </button>
        <span className="cal-nav">
          <button className="btn ghost icon" onClick={() => step(-1)} aria-label="Previous">
            <ILeft />
          </button>
          <button className="btn ghost icon" onClick={() => step(1)} aria-label="Next">
            <IRight />
          </button>
        </span>
        <div className="cal-title">{title}</div>
        {view === "week" && <span className="kbd">Week {getWeek(cursor, { weekStartsOn: ws })}</span>}
        <span style={{ flex: 1 }} />
        <Seg
          value={view}
          onChange={setView}
          options={[
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
            { value: "year", label: "Year" },
          ]}
        />
      </div>
      {view === "month" && <MonthView cursor={cursor} onNew={(d) => newAt(d, true)} onOpen={openOcc} onMonth={step} />}
      {(view === "week" || view === "day") && (
        <TimeGrid
          jump={jump}
          days={
            view === "day"
              ? [startOfDay(cursor)]
              : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(cursor, { weekStartsOn: ws }), i))
          }
          onNew={newAt}
          onOpen={openOcc}
        />
      )}
      {view === "year" && (
        <div className="year">
          {Array.from({ length: 12 }, (_, m) => addMonths(startOfYear(cursor), m)).map((m) => (
            <div key={m.getMonth()}>
              <div className="mname" onClick={() => (setCursor(m), setView("month"))}>
                {format(m, "MMMM")}
              </div>
              <MiniCalendar key={m.toISOString()} month={m} hideNav heat onPick={(d) => s.selectDay(ymd(d))} selected={s.selectedDay} />
            </div>
          ))}
        </div>
      )}
      {edit && <EventEditor initial={edit.ev} occurrenceDate={edit.occ} onClose={() => setEdit(null)} />}
      {bdays && <BirthdaySync onClose={() => setBdays(false)} />}
      {ical && <AddIcal onClose={() => setIcal(false)} />}
      {holidays && <HolidayList onClose={() => setHolidays(false)} />}
    </>
  );
}

function useRange(from: Date, to: Date) {
  const events = useStore((s) => s.events);
  const tasks = useStore((s) => s.tasks);
  const contacts = useStore((s) => s.contacts);
  const showTasks = useStore((s) => s.settings.pages.calendar.showTasks);
  const showB = useStore((s) => s.settings.pages.calendar.showBirthdays);
  const showH = useStore((s) => s.settings.pages.calendar.showHolidays);
  return useMemo(() => {
    const occ = occurrencesInRange(calendarEvents(useStore.getState()), from, to);
    const byDay = new Map<string, { occ: Occurrence[]; tasks: Task[] }>();
    const slot = (k: string) => byDay.get(k) ?? (byDay.set(k, { occ: [], tasks: [] }), byDay.get(k)!);
    for (const o of occ) {
      // multi-day events appear on each day they cover
      for (let d = startOfDay(o.start); d < o.end || isSameDay(d, o.start); d = addDays(d, 1)) {
        slot(ymd(d)).occ.push(o);
        if (!o.event.allDay && differenceInMinutes(o.end, o.start) < 24 * 60) break;
      }
    }
    if (showTasks) for (const t of live(tasks)) if (t.due) slot(t.due).tasks.push(t);
    return byDay;
  }, [events, tasks, contacts, showTasks, showB, showH, from.getTime(), to.getTime()]);
}

function MonthView({
  cursor,
  onNew,
  onOpen,
  onMonth,
}: {
  cursor: Date;
  onNew: (d: Date) => void;
  onOpen: (o: Occurrence) => void;
  onMonth: (n: number) => void;
}) {
  const s = useStore();
  const ws = s.settings.weekStartsOn;
  const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: ws });
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const data = useRange(start, addDays(start, 42));
  const bills = useManualBills(start, addDays(start, 42));
  const wx = useForecast();
  const wxBy = new Map((wx.data?.daily ?? []).map((d) => [d.date, d]));
  const toggleTask = (t: Task) => s.upsert("tasks", { id: t.id, done: !t.done, doneAt: Date.now() });
  // roving focus: only one day is in the tab order; arrows, Home/End and PgUp/PgDn move it
  const keys = days.map(ymd);
  const [focusDay, setFocusDay] = useState<string | null>(null);
  const roving =
    focusDay && keys.includes(focusDay)
      ? focusDay
      : keys.includes(s.selectedDay ?? "")
        ? s.selectedDay!
        : keys.includes(ymd(new Date()))
          ? ymd(new Date())
          : keys[7];
  const moveFocus = (k: string) => {
    setFocusDay(k);
    document.querySelector<HTMLElement>(`.month [data-day="${k}"]`)?.focus();
  };
  const onCellKey = (e: React.KeyboardEvent, k: string) => {
    if (e.target !== e.currentTarget) return;
    const i = keys.indexOf(k);
    const to = (j: number) => (e.preventDefault(), moveFocus(keys[Math.max(0, Math.min(41, j))]));
    if (e.key === "ArrowLeft") to(i - 1);
    else if (e.key === "ArrowRight") to(i + 1);
    else if (e.key === "ArrowUp") to(i - 7);
    else if (e.key === "ArrowDown") to(i + 7);
    else if (e.key === "Home") to(i - (i % 7));
    else if (e.key === "End") to(i - (i % 7) + 6);
    else if (e.key === "PageUp" || e.key === "PageDown") (e.preventDefault(), onMonth(e.key === "PageUp" ? -1 : 1));
    else if (e.key === "Enter" || e.key === " ") (e.preventDefault(), s.selectDay(k));
  };
  return (
    <div className="month" role="grid" aria-label={format(cursor, "MMMM yyyy")}>
      <div role="row" className="wk">
        {days.slice(0, 7).map((d) => (
          <div key={d.getDay()} className="h" role="columnheader">
            {format(d, "EEE")}
          </div>
        ))}
      </div>
      {Array.from({ length: 6 }, (_, r) => (
        <div key={r} role="row" className="wk">
          {days.slice(r * 7, r * 7 + 7).map((d) => {
            const k = ymd(d);
            const cell = data.get(k);
            const w = wxBy.get(k);
            const items = [...(cell?.occ ?? [])];
            const due = bills.get(k) ?? [];
            return (
              <div
                key={k}
                className={cx(
                  "cell",
                  !isSameMonth(d, cursor) && "out",
                  isSameDay(d, new Date()) && "today",
                  (d.getDay() === 0 || d.getDay() === 6) && "we",
                  s.selectedDay === k && "sel",
                )}
                role="gridcell"
                data-day={k}
                tabIndex={k === roving ? 0 : -1}
                aria-selected={s.selectedDay === k}
                aria-current={isSameDay(d, new Date()) ? "date" : undefined}
                aria-label={`${format(d, "EEEE d MMMM")}, ${items.length + (cell?.tasks.length ?? 0)} item${items.length + (cell?.tasks.length ?? 0) === 1 ? "" : "s"}`}
                onFocus={(e) => e.target === e.currentTarget && setFocusDay(k)}
                onKeyDown={(e) => onCellKey(e, k)}
                onClick={() => s.selectDay(k)}
                onDoubleClick={() => onNew(d)}
              >
                <div className="n">
                  <b>{format(d, "d")}</b>
                  {w && (
                    <span className="wxmini">
                      <WeatherIcon sky={skyOf(w.code).sky} size={13} />
                      {Math.round(w.max)}°
                      {w.humidity !== undefined && (
                        <span className="hum" title={`Humidity ${w.humidity}%`} aria-label={`Humidity ${w.humidity}%`}>
                          <IDrop size={10} />
                          {w.humidity}%
                        </span>
                      )}
                    </span>
                  )}
                </div>
                {due.slice(0, 2).map((w) => (
                  <ManualBillBadge key={w.id} w={w} />
                ))}
                {items.slice(0, 3).map((o) => (
                  <div
                    key={o.key}
                    className="pill"
                    aria-label={`${o.event.title}${o.event.allDay ? ", all day" : ", " + fmtTime(o.start, s.settings.clock24)}`}
                    style={{ ["--c" as string]: o.event.color }}
                    onClick={(e) => (e.stopPropagation(), onOpen(o))}
                  >
                    {!o.event.allDay && (
                      <span className="mono" style={{ fontSize: 10.5 }}>
                        {fmtTime(o.start, s.settings.clock24)}{" "}
                      </span>
                    )}
                    {o.event.title}
                  </div>
                ))}
                {(cell?.tasks ?? []).slice(0, Math.max(0, 4 - items.length)).map((t) => (
                  <div
                    key={t.id}
                    className={cx("pill task", t.done && "done")}
                    onClick={(e) => (e.stopPropagation(), toggleTask(t))}
                    title="Click to toggle done"
                  >
                    {t.title}
                  </div>
                ))}
                {items.length + (cell?.tasks.length ?? 0) > 4 && (
                  <div className="faint" style={{ fontSize: 11 }}>
                    +{items.length + (cell?.tasks.length ?? 0) - 4} more
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function TimeGrid({
  days,
  onNew,
  onOpen,
  jump,
}: {
  days: Date[];
  onNew: (d: Date) => void;
  onOpen: (o: Occurrence) => void;
  jump: number;
}) {
  const s = useStore();
  const data = useRange(days[0], addDays(days[days.length - 1], 1));
  const scroller = useRef<HTMLDivElement>(null);
  const firstCol = useRef<HTMLDivElement>(null);
  const startHour = s.settings.pages.calendar.dayStartHour;
  useNow(60_000); // keeps the red "now" line moving

  // Like other calendars: open at the current time (a third of the way down) when today is shown;
  // otherwise at the first event of the period, or the "day starts at" hour. Only when the period
  // changes or Today is pressed, so it never fights your own scrolling.
  useLayoutEffect(() => {
    const el = scroller.current;
    const col = firstCol.current;
    if (!el || !col) return;
    const now = new Date();
    let hour: number;
    if (days.some((d) => isSameDay(d, now))) hour = now.getHours() + now.getMinutes() / 60;
    else {
      const starts = days.flatMap((d) =>
        (data.get(ymd(d))?.occ ?? [])
          .filter((o) => !o.event.allDay && isSameDay(o.start, d))
          .map((o) => o.start.getHours() + o.start.getMinutes() / 60),
      );
      hour = starts.length ? Math.max(Math.min(...starts) - 0.5, 0) : startHour;
    }
    const visible = el.clientHeight - col.offsetTop; // height below the pinned day headers and all-day row
    const third = days.some((d) => isSameDay(d, now)) ? visible / 3 : 0;
    // at night, today's view still opens at the start of the day, not midnight
    const earliest = days.some((d) => isSameDay(d, now)) ? startHour * HOUR_PX : 0;
    el.scrollTop = Math.max(earliest, hour * HOUR_PX - third);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days[0].getTime(), days.length, jump]);
  const now = new Date();
  const wx = useForecast();
  const wxBy = new Map((wx.data?.daily ?? []).map((d) => [d.date, d]));
  return (
    <div ref={scroller} className="timegrid" style={{ ["--days" as string]: days.length }}>
      <div className="corner" />
      {days.map((d) => {
        const w = wxBy.get(ymd(d));
        return (
          <div key={d.toISOString()} className={cx("colhead", isSameDay(d, now) && "today")} onClick={() => s.selectDay(ymd(d))}>
            <div className="dname">{format(d, "EEE")}</div>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="dnum">{format(d, "d")}</span>
              {w && (
                <span className="wxcol faint row mono" style={{ fontSize: 11, gap: 3 }}>
                  <WeatherIcon sky={skyOf(w.code).sky} size={14} />
                  {Math.round(w.max)}°
                  {w.humidity !== undefined && (
                    <span className="hum" title={`Humidity ${w.humidity}%`} aria-label={`Humidity ${w.humidity}%`}>
                      <IDrop size={10} />
                      {w.humidity}%
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>
        );
      })}
      <div className="hours faint allday-label" style={{ fontSize: 10, paddingTop: 6 }}>
        all day
      </div>
      {days.map((d) => {
        const cell = data.get(ymd(d));
        return (
          <div key={"ad" + d.toISOString()} className="allday" onDoubleClick={() => onNew(startOfDay(d))}>
            {cell?.occ
              .filter((o) => o.event.allDay)
              .map((o) => (
                <div key={o.key} className="pill" style={{ ["--c" as string]: o.event.color }} onClick={() => onOpen(o)}>
                  {o.event.title}
                </div>
              ))}
            {cell?.tasks.map((t) => (
              <div
                key={t.id}
                className={cx("pill task", t.done && "done")}
                onClick={() => s.upsert("tasks", { id: t.id, done: !t.done, doneAt: Date.now() })}
              >
                {t.title}
              </div>
            ))}
          </div>
        );
      })}
      <div className="hours">
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h}>{h === 0 ? "" : s.settings.clock24 ? `${h}:00` : format(new Date(2000, 0, 1, h), "h a")}</div>
        ))}
      </div>
      {days.map((d, i) => {
        const timed = (data.get(ymd(d))?.occ ?? []).filter((o) => !o.event.allDay);
        const lanes = layout(timed);
        return (
          <div
            key={"c" + d.toISOString()}
            ref={i === 0 ? firstCol : undefined}
            className="col"
            style={{ height: 24 * HOUR_PX }}
            onClick={(e) => {
              if (e.target !== e.currentTarget) return;
              const y = e.nativeEvent.offsetY;
              const mins = Math.floor((y / HOUR_PX) * 2) * 30;
              onNew(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, mins));
            }}
          >
            {isSameDay(d, now) && <div className="now" style={{ top: ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR_PX }} />}
            {timed.map((o) => {
              const s0 = isSameDay(o.start, d) ? o.start.getHours() * 60 + o.start.getMinutes() : 0;
              const dur = Math.max(differenceInMinutes(o.end, o.start), 20);
              const { lane, of } = lanes.get(o.key)!;
              return (
                <div
                  key={o.key}
                  className="ev"
                  onClick={() => onOpen(o)}
                  style={{
                    top: (s0 / 60) * HOUR_PX,
                    height: Math.min((dur / 60) * HOUR_PX, 24 * HOUR_PX - (s0 / 60) * HOUR_PX) - 2,
                    left: `calc(${(lane / of) * 100}% + 2px)`,
                    width: `calc(${100 / of}% - 4px)`,
                    right: "auto",
                    ["--c" as string]: o.event.color,
                  }}
                >
                  <b>{o.event.title}</b>
                  <span className="mono" style={{ fontSize: 10.5 }}>
                    {fmtTime(o.start, s.settings.clock24)}
                    {o.event.location ? ` · ${o.event.location}` : ""}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/** Side-by-side lanes for overlapping events. */
function layout(occ: Occurrence[]) {
  const out = new Map<string, { lane: number; of: number }>();
  const sorted = [...occ].sort((a, b) => a.start.getTime() - b.start.getTime());
  let group: Occurrence[] = [];
  let groupEnd = 0;
  const flush = () => {
    const laneEnds: number[] = [];
    const assigned = group.map((o) => {
      let lane = laneEnds.findIndex((e) => e <= o.start.getTime());
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = o.end.getTime();
      return [o, lane] as const;
    });
    for (const [o, lane] of assigned) out.set(o.key, { lane, of: laneEnds.length });
    group = [];
  };
  for (const o of sorted) {
    if (group.length && o.start.getTime() >= groupEnd) flush();
    group.push(o);
    groupEnd = Math.max(groupEnd, o.end.getTime());
  }
  if (group.length) flush();
  return out;
}
