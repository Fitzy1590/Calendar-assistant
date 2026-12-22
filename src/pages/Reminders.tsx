import { format, formatDistanceToNowStrict } from "date-fns";
import { useState } from "react";
import { useStore } from "../store";
import { upcomingReminders, type Reminder } from "../lib/reminders";
import { dueOn } from "../lib/dailyDigest";
import { IBell, ICake, ICal, ITasks } from "../components/Icons";
import { Menu, PageHead, Toggle } from "../components/ui";

const ICON = { event: ICal, birthday: ICake, task: ITasks };

export function Reminders() {
  const s = useStore();
  const r = s.settings.reminders;
  const [range, setRange] = useState(14);
  const list = upcomingReminders(range);
  const set = (p: Partial<typeof r>) => s.updateSettings((st) => void Object.assign(st.reminders, p));
  const dg = s.settings.digest;
  const setDg = (p: Partial<typeof dg>) => s.updateSettings((st) => void Object.assign(st.digest, p));
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const hourLabel = (h: number) => format(new Date(2000, 0, 1, h), s.settings.clock24 ? "HH:00" : "h a");
  const today = dueOn(upcomingReminders(1), new Date(), new Date());
  const later = list.filter((x) => !today.some((t) => t.key === x.key)); // each reminder is listed once
  const groups: [string, Reminder[]][] = [
    ["Due today", today],
    ["Due now", later.filter((x) => x.at.getTime() <= Date.now())],
    ["Coming up", later.filter((x) => x.at.getTime() > Date.now())],
  ];
  const turnOff = (x: Reminder) => {
    if (x.kind === "event") s.upsert("events", { id: x.refId, reminderMins: [] });
    else s.dismissReminder(x.key);
  };

  return (
    <>
      <PageHead title="Reminders" sub="Turn each kind on or off, snooze, or ignore a single reminder." />
      <div className="card rem-prefs" style={{ marginBottom: 16 }}>
        <div className="row" style={{ gap: 28 }}>
          <span className="row">
            <Toggle checked={r.events} onChange={(v) => set({ events: v })} label="Event reminders" /> Events
          </span>
          <span className="row">
            <Toggle checked={r.birthdays} onChange={(v) => set({ birthdays: v })} label="Birthday reminders" /> Birthdays
            <select
              className="input"
              style={{ width: 150 }}
              value={r.birthdayDaysBefore}
              onChange={(e) => set({ birthdayDaysBefore: +e.target.value })}
            >
              {[0, 1, 2, 3, 5, 7, 14].map((d) => (
                <option key={d} value={d}>
                  {d === 0 ? "on the day" : `${d} days before`}
                </option>
              ))}
            </select>
          </span>
          <span className="row">
            <Toggle checked={r.tasks} onChange={(v) => set({ tasks: v })} label="Task reminders" /> Tasks
          </span>
          <span className="row">
            <Toggle checked={r.desktopNotifications} onChange={(v) => set({ desktopNotifications: v })} label="Notifications" /> Pop-up
            notifications
          </span>
          <span className="row" style={{ flexWrap: "wrap" }}>
            <Toggle checked={dg.enabled} onChange={(v) => setDg({ enabled: v })} label="Daily due-today notification" /> Daily summary
            between
            <select
              className="input"
              style={{ width: 90 }}
              aria-label="Window opens"
              value={dg.from}
              onChange={(e) => setDg({ from: +e.target.value, to: Math.max(dg.to, +e.target.value + 1) })}
            >
              {hours.slice(0, 23).map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
            and
            <select
              className="input"
              style={{ width: 90 }}
              aria-label="Window closes"
              value={dg.to}
              onChange={(e) => setDg({ to: +e.target.value })}
            >
              {hours
                .filter((h) => h > dg.from)
                .map((h) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                  </option>
                ))}
            </select>
            <span className="faint">this device only</span>
          </span>
          <label className="row">
            Show next
            <select className="input" style={{ width: 100 }} value={range} onChange={(e) => setRange(+e.target.value)}>
              {[7, 14, 30, 60].map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {groups.map(([name, items]) => (
        <section key={name} className={"card rem-group" + (name === "Due now" && items.length ? " due" : "")} style={{ marginBottom: 16 }}>
          <h2>
            {name} <span className="faint">{items.length}</span>
          </h2>
          <div className="list">
            {items.map((x) => {
              const Icon = ICON[x.kind];
              return (
                <div key={x.key} className="row rem-item" style={{ justifyContent: "space-between" }}>
                  <span className="row" style={{ flexWrap: "nowrap" }}>
                    <span className={"rem-icon " + x.kind} aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <span>
                      <b>{x.title}</b>
                      <div className="muted" style={{ fontSize: 12.5 }}>
                        {x.detail} · alert {x.at.getTime() <= Date.now() ? "now" : `in ${formatDistanceToNowStrict(x.at)}`} (
                        {format(x.at, "EEE h:mm a")})
                      </div>
                    </span>
                  </span>
                  <span className="row">
                    {x.kind === "task" && (
                      <button className="btn sm" onClick={() => s.upsert("tasks", { id: x.refId, done: true, doneAt: Date.now() })}>
                        Done
                      </button>
                    )}
                    <button className="btn sm" onClick={() => s.snoozeReminder(x.key, Date.now() + 3600e3)}>
                      Snooze 1h
                    </button>
                    <Menu
                      label={`More actions for ${x.title}`}
                      items={[
                        { label: "Remind me tomorrow", onClick: () => s.snoozeReminder(x.key, Date.now() + 864e5) },
                        { label: "Ignore this one", onClick: () => s.dismissReminder(x.key) },
                        { label: "Stop reminding me about this", onClick: () => turnOff(x) },
                      ]}
                    />
                  </span>
                </div>
              );
            })}
            {!items.length && (
              <div className="empty row">
                <IBell size={16} /> Nothing here.
              </div>
            )}
          </div>
        </section>
      ))}
    </>
  );
}
