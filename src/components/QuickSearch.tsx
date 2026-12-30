import { useState } from "react";
import { format } from "date-fns";
import { live, useStore } from "../store";
import { searchAll, type Hit } from "../lib/search";
import { fromYmd } from "../lib/util";
import { Modal } from "./ui";
import { META } from "./Sidebar";

/** Search everything (press / or Ctrl+Shift+F). Arrows move, Enter opens. */
export function QuickSearch() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const hits = searchAll(
    { events: live(s.events), tasks: live(s.tasks), notes: live(s.notes), contacts: live(s.contacts), shopping: live(s.shopping) },
    q,
  );
  const close = () => s.setUi({ searchOpen: false });
  const open = (h: Hit) => {
    close();
    if (h.kind === "events") {
      s.setPage("calendar");
      s.selectDay(h.date!);
    } else s.setPage(h.kind);
  };
  const move = (to: number) => {
    const next = Math.max(0, Math.min(hits.length - 1, to));
    setAt(next);
    document.getElementById(`search-hit-${next}`)?.scrollIntoView({ block: "nearest" });
  };
  return (
    <Modal title="Search everything" onClose={close}>
      <input
        className="input"
        role="combobox"
        aria-expanded={hits.length > 0}
        aria-controls="search-hits"
        aria-activedescendant={hits[at] ? `search-hit-${at}` : undefined}
        aria-label="Search events, tasks, notes, people and shopping"
        placeholder="Events, tasks, notes, people, shopping"
        value={q}
        onChange={(e) => (setQ(e.target.value), setAt(0))}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") (e.preventDefault(), move(at + 1));
          else if (e.key === "ArrowUp") (e.preventDefault(), move(at - 1));
          else if (e.key === "Enter" && hits[at]) (e.preventDefault(), open(hits[at]));
        }}
      />
      <div id="search-hits" role="listbox" aria-label="Results" className="search-hits">
        {hits.map((h, i) => (
          <div
            key={h.kind + h.id}
            id={`search-hit-${i}`}
            role="option"
            aria-selected={i === at}
            className="search-hit"
            onClick={() => open(h)}
          >
            <span className="search-title">{h.title}</span>
            <span className="muted">
              {META[h.kind === "events" ? "calendar" : h.kind].label}
              {h.date ? ` · ${format(fromYmd(h.date), "EEE d MMM yyyy")}` : h.detail ? ` · ${h.detail}` : ""}
            </span>
          </div>
        ))}
      </div>
      {q.trim() !== "" && !hits.length && <div className="empty">Nothing matches "{q.trim()}".</div>}
    </Modal>
  );
}
