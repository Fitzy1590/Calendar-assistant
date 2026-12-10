import { format, parseISO } from "date-fns";
import { useState } from "react";
import { holidayYears, SA_HOLIDAYS } from "../lib/holidays";
import { useStore } from "../store";
import { Modal, Seg, Toggle } from "./ui";

/** Calendar "Holidays" menu: South Australian public holidays, with a switch to show them on the calendar. */
export function HolidayList({ onClose }: { onClose: () => void }) {
  const years = holidayYears();
  const [year, setYear] = useState(String(years.includes(new Date().getFullYear()) ? new Date().getFullYear() : years[0]));
  const shown = useStore((s) => s.settings.pages.calendar.showHolidays);
  const setShown = (v: boolean) => useStore.getState().updateSettings((st) => void (st.pages.calendar.showHolidays = v));
  const list = SA_HOLIDAYS.filter((h) => h.date.startsWith(year));
  return (
    <Modal title="South Australian public holidays" onClose={onClose}>
      <div className="row" style={{ justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Seg<string> value={year} onChange={setYear} options={years.map((y) => ({ value: String(y), label: String(y) }))} />
        <span className="row">
          <Toggle checked={shown} onChange={setShown} label="Show public holidays on the calendar" /> Show on calendar
        </span>
      </div>
      <ul style={{ listStyle: "none", padding: 0, margin: "16px 0 0", display: "grid", gap: 8 }}>
        {list.map((h) => (
          <li key={h.date} className="row" style={{ justifyContent: "space-between", gap: 12 }}>
            <span>
              <strong>{h.name}</strong>
              {h.note && <span className="muted"> · {h.note}</span>}
            </span>
            <span className="muted">{format(parseISO(h.date), "EEE d MMM yyyy")}</span>
          </li>
        ))}
      </ul>
      <p className="muted" style={{ marginTop: 16 }}>
        Source: SafeWork SA and Fair Work Ombudsman. King's Birthday and Labour Day dates are the usual SA rule; confirm with SafeWork SA.
      </p>
    </Modal>
  );
}
