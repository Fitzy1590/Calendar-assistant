import { addDays, startOfDay } from "date-fns";
import { useStore } from "../store";
import { calendarEvents } from "../lib/birthdays";
import { ribbonLayout } from "../lib/dayRibbon";
import { useForecast, useNow } from "../lib/hooks";
import { readableOn } from "../lib/themes";
import { unpaidBills, useMail } from "../lib/mail/engine";
import { occurrencesInRange } from "../lib/recurrence";
import { fmtTime, ymd } from "../lib/util";

/** Today on one strip: timed events, a "now" line, likely rain, and bills due pinned at the end (they have no time). */
export function DayRibbon() {
  const s = useStore();
  const messages = useMail((m) => m.messages);
  const wx = useForecast();
  const now = useNow(30_000);
  const today = startOfDay(now);
  const timed = occurrencesInRange(calendarEvents(s), today, addDays(today, 1))
    .filter((o) => !o.event.allDay)
    .map((o) => ({ key: o.key, title: o.event.title, color: o.event.color, start: o.start, end: o.end }));
  const { blocks, first, last, lanes } = ribbonLayout(timed, now);
  const pct = (h: number) => ((h - first) / (last - first)) * 100;
  const bills = unpaidBills(messages).filter((b) => b.dueDate && b.dueDate <= ymd(today));
  const rain = (wx.data?.hourly ?? []).filter((h) => h.rainChance >= 50 && h.time.startsWith(ymd(today)));
  const nowH = now.getHours() + now.getMinutes() / 60;
  const label = blocks.length ? blocks.map((b) => `${fmtTime(b.start, s.settings.clock24)} ${b.title}`).join(", ") : "nothing timed";
  return (
    <div className="ribbon-wrap">
      <button className="ribbon" onClick={() => s.setPage("calendar")} aria-label={`Today: ${label}. Open calendar`}>
        <span className="ribbon-track" aria-hidden="true">
          {blocks.map((b) => (
            <i
              key={b.key}
              className={b.to <= nowH ? "done" : undefined}
              style={{
                left: `${pct(b.from)}%`,
                width: `${pct(b.to) - pct(b.from)}%`,
                top: `${(b.lane / lanes) * 100}%`,
                height: `${100 / lanes - 4}%`,
                ...(b.color && { background: b.color, color: readableOn(b.color) }),
              }}
            >
              {lanes < 4 && <span>{b.title}</span>}
            </i>
          ))}
          {rain.map((h) => {
            const at = Number(h.time.slice(11, 13));
            return at >= first && at < last ? (
              <span key={h.time} className="rain" style={{ left: `${pct(at)}%`, width: `${pct(at + 1) - pct(at)}%` }} />
            ) : null;
          })}
          {nowH >= first && nowH <= last && <span className="ribbon-now" style={{ left: `${pct(nowH)}%` }} />}
        </span>
        <span className="ribbon-hours" aria-hidden="true">
          {Array.from({ length: Math.floor((last - first) / 3) + 1 }, (_, i) => first + i * 3).map((h) => (
            <span key={h} style={{ left: `${pct(h)}%` }}>
              {String(h).padStart(2, "0")}
            </span>
          ))}
        </span>
      </button>
      {bills.length > 0 && (
        <button className="ribbon-bills" onClick={() => s.setPage("email")}>
          {bills.length === 1 ? "1 bill" : `${bills.length} bills`}
          <br />
          due
        </button>
      )}
    </div>
  );
}
