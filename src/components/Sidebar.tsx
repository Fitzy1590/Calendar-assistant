import type React from "react";
import { useEffect, useState } from "react";
import { BarTool, availableTools } from "./BarTools";
import { applyPageOrder, barItems, pageOrder } from "../lib/topBar";
import type { PageId } from "../types";
import { live, useStore } from "../store";
import { moveTo, nudge } from "../lib/order";
import { hiddenPages } from "../lib/platform";
import { shortcutLabel } from "../lib/shortcuts";
import { needsAttention, useMail } from "../lib/mail/engine";
import { upcomingReminders } from "../lib/reminders";
import { todayYmd } from "../lib/util";
import {
  IBell,
  ICal,
  IMail,
  ICart,
  ICog,
  IDown,
  IHome,
  INews,
  INote,
  IPeople,
  IRight,
  ISport,
  ITasks,
  IMore,
  IRepeat,
  IWallet,
} from "./Icons";

export const META: Record<PageId, { label: string; icon: (p: { size?: number }) => React.JSX.Element }> = {
  home: { label: "Home", icon: IHome },
  calendar: { label: "Calendar", icon: ICal },
  email: { label: "Email", icon: IMail },
  tasks: { label: "Tasks", icon: ITasks },
  notes: { label: "Notes", icon: INote },
  shopping: { label: "Shopping", icon: ICart },
  reminders: { label: "Reminders", icon: IBell },
  contacts: { label: "Contacts", icon: IPeople },
  news: { label: "News", icon: INews },
  sports: { label: "Sports", icon: ISport },
  subscriptions: { label: "Subscriptions", icon: IRepeat },
  finance: { label: "Finance", icon: IWallet },
  settings: { label: "Settings", icon: ICog },
};

/** True on phone widths, where the pages move to a bottom bar and the tools to a bar on top. */
export function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 760px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px)");
    const on = () => setNarrow(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return narrow;
}

const PHONE_TABS = 4; // then "More"
const SIDE_MIN = 200;
const SIDE_MAX = 360;
const SIDE_RAIL = 64;
const SIDE_RAIL_BELOW = 150; // dragged narrower than this: collapse to the icon rail

/** Drag the sidebar edge: wide = labels, narrow = icons only. Arrow keys and Enter do the same. */
function SideResizer({ width, onChange }: { width: number; onChange: (w: number) => void }) {
  const rail = width < SIDE_RAIL_BELOW;
  const shown = rail ? SIDE_RAIL : width;
  const clamp = (x: number) => (x < SIDE_RAIL_BELOW ? SIDE_RAIL - 1 : Math.min(SIDE_MAX, Math.max(SIDE_MIN, x)));
  const start = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => onChange(clamp(ev.clientX));
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") onChange(rail ? SIDE_RAIL - 1 : shown - 16 < SIDE_MIN ? SIDE_RAIL - 1 : shown - 16);
    else if (e.key === "ArrowRight") onChange(rail ? SIDE_MIN : Math.min(SIDE_MAX, shown + 16));
    else if (e.key === "Enter") onChange(rail ? 240 : SIDE_RAIL - 1);
    else return;
    e.preventDefault();
  };
  return (
    <div
      className="side-resize"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar. Narrow it to show icons only."
      aria-valuenow={shown}
      aria-valuemin={SIDE_RAIL}
      aria-valuemax={SIDE_MAX}
      tabIndex={0}
      title="Drag to resize. Double-click to collapse or expand."
      style={{ left: shown - 3 }}
      onPointerDown={start}
      onDoubleClick={() => onChange(rail ? 240 : SIDE_RAIL - 1)}
      onKeyDown={key}
    />
  );
}

export function Sidebar() {
  const s = useStore();
  const narrow = useNarrow();
  const mailMessages = useMail((m) => m.messages);
  const [sportsOpen, setSportsOpen] = useState(false); // collapsed until you open it
  const today = todayYmd();
  const openTasks = live(s.tasks).filter((t) => !t.done && !t.ignored && t.due && t.due <= today).length;
  const reminders = upcomingReminders(2).filter((r) => r.at.getTime() <= Date.now() + 864e5).length;
  const mail = s.settings.mail;
  const mailCount = mail.alerts.badge && mail.accounts.length ? needsAttention(mailMessages).length : 0;
  const counts: Partial<Record<PageId, number>> = { tasks: openTasks, reminders, email: mailCount };
  const [more, setMore] = useState(false); // phone only: the pages that don't fit the bottom bar
  const go = (p: PageId) => (setMore(false), s.setPage(p));
  // The whole row (pages and tools) is one list: drag an item onto another, or Alt+Up / Alt+Down on a focused item
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [typingIn, setTypingIn] = useState<string | null>(null); // a text box inside an item: don't start a drag from it
  const items = barItems(s.settings.barOrder, s.settings.sidebar, availableTools(), hiddenPages()).filter(
    (id) => !narrow || !id.startsWith("tool:"),
  );
  const save = (ids: string[]) =>
    s.updateSettings((st) => {
      // on a phone only pages are listed: slot them into the full order so the tools keep theirs
      const full = barItems(st.barOrder, st.sidebar, availableTools(), hiddenPages()).map((id) => ({ id }));
      st.barOrder = narrow ? applyPageOrder(full, ids).map((x) => x.id) : ids;
      st.sidebar = applyPageOrder(st.sidebar, pageOrder(ids));
    });
  const nudgeItem = (id: string, dir: -1 | 1) => {
    save(
      nudge(
        items.map((x) => ({ id: x })),
        id,
        dir,
        () => true,
      ).map((x) => x.id),
    );
    requestAnimationFrame(() => document.getElementById(`bar-${id}`)?.querySelector<HTMLElement>("button, input")?.focus());
  };
  const extra = narrow ? items.slice(PHONE_TABS) : [];
  useEffect(() => {
    if (!more) return () => {};
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMore(false);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [more]);
  let pageIndex = -1;
  const sideWidth = s.settings.sideWidth ?? 240;
  const rail = sideWidth < SIDE_RAIL_BELOW;
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--side-w", `${rail ? SIDE_RAIL : sideWidth}px`);
    root.dataset.side = rail ? "rail" : "full";
  }, [rail, sideWidth]);

  return (
    <>
      <nav className={more ? "side more-open" : "side"} aria-label="Main">
        <div className="side-top">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              {new Date().getDate()}
            </span>
            <span className="brand-text">
              Calendar Assistant
              {s.settings.displayName && <small>{s.settings.displayName}&apos;s planner</small>}
            </span>
          </div>
        </div>
        {[false, true].map((toolGroup) => (
          <div key={String(toolGroup)} className={toolGroup ? "side-tools" : "side-pages"}>
            {items
              .filter((id) => id.startsWith("tool:") === toolGroup && id !== "tool:spacer")
              .map((id) => {
                const tool = id.startsWith("tool:");
                const wrap = {
                  id: `bar-${id}`,
                  draggable: typingIn !== id,
                  className: [
                    overId === id && dragId && dragId !== id ? "nav-drop" : "",
                    id === "tool:spacer" ? "bar-gap" : "",
                    extra.includes(id) ? "nav-extra" : "",
                  ].join(" "),
                  onFocus: (e: React.FocusEvent) => setTypingIn((e.target as HTMLElement).tagName === "INPUT" ? id : null),
                  onBlur: () => setTypingIn(null),
                  onDragStart: (e: React.DragEvent) => {
                    e.dataTransfer.setData("text/nav", id);
                    e.dataTransfer.effectAllowed = "move";
                    setDragId(id);
                  },
                  onDragOver: (e: React.DragEvent) => {
                    if (!dragId) return;
                    e.preventDefault();
                    setOverId(id);
                  },
                  onDrop: (e: React.DragEvent) => {
                    e.preventDefault();
                    if (dragId && dragId !== id)
                      save(
                        moveTo(
                          items.map((x) => ({ id: x })),
                          dragId,
                          id,
                        ).map((x) => x.id),
                      );
                    setDragId(null);
                    setOverId(null);
                  },
                  onDragEnd: () => (setDragId(null), setOverId(null)),
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                      e.preventDefault();
                      nudgeItem(id, e.key === "ArrowUp" ? -1 : 1);
                    }
                  },
                };
                if (tool)
                  return (
                    <div key={id} {...wrap}>
                      <BarTool id={id} />
                    </div>
                  );
                const pid = id as PageId;
                const { label, icon: Icon } = META[pid];
                const num = shortcutLabel(++pageIndex);
                return (
                  <div key={id} {...wrap}>
                    <button
                      id={`nav-${id}`}
                      className="nav-item"
                      title={label}
                      aria-current={s.page === id ? "page" : undefined}
                      aria-keyshortcuts={num ? `${num} Alt+ArrowUp Alt+ArrowDown` : "Alt+ArrowUp Alt+ArrowDown"}
                      onClick={() => go(pid)}
                    >
                      <span className="nav-num" aria-hidden="true">
                        {num}
                      </span>
                      <Icon size={18} /> <span className="nav-label-text">{label}</span>
                      {pid === "sports" ? (
                        <span
                          className="count"
                          onClick={(e) => (e.stopPropagation(), setSportsOpen(!sportsOpen))}
                          style={{ color: "var(--muted)" }}
                          role="button"
                          aria-label="Toggle sports list"
                        >
                          {sportsOpen ? <IDown size={14} /> : <IRight size={14} />}
                        </span>
                      ) : counts[pid] ? (
                        <span className="count">{counts[pid]}</span>
                      ) : null}
                    </button>
                    {pid === "sports" && sportsOpen && (s.settings.sports.length > 0 || s.settings.teams.length > 0) && (
                      <div className="nav-sub">
                        {s.settings.teams.map((t) => (
                          <button
                            key={t.id}
                            className="nav-item"
                            aria-current={s.page === "sports" && s.sportFocus?.id === t.id ? "page" : undefined}
                            onClick={() => s.setSportFocus({ kind: "team", id: t.id })}
                          >
                            {t.badge ? <img src={t.badge} alt="" width={14} height={14} /> : null} {t.name}
                          </button>
                        ))}
                        {s.settings.sports.map((sp) => (
                          <button
                            key={sp}
                            className="nav-item"
                            aria-current={s.page === "sports" && s.sportFocus?.id === sp ? "page" : undefined}
                            onClick={() => s.setSportFocus({ kind: "sport", id: sp })}
                          >
                            {sp}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            {!toolGroup && extra.length > 0 && (
              <div className="nav-more">
                <button
                  className="nav-item"
                  aria-expanded={more}
                  aria-current={!more && extra.includes(s.page) ? "page" : undefined}
                  onClick={() => setMore(!more)}
                >
                  <IMore size={18} /> <span className="nav-label-text">More</span>
                </button>
              </div>
            )}
          </div>
        ))}
      </nav>
      {!narrow && <SideResizer width={sideWidth} onChange={(w) => s.updateSettings((st) => void (st.sideWidth = w))} />}
    </>
  );
}
