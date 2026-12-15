import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { format, formatDistanceToNowStrict, isToday, subDays } from "date-fns";
import { useStore } from "../store";
import { PageHead } from "../components/ui";
import { ILeft, IPlus, ISync } from "../components/Icons";
import { Bills } from "../components/mail/Bills";
import { FolderRuleDialog } from "../components/mail/FolderRuleDialog";
import { HandlePanel } from "../components/mail/HandlePanel";
import { ReaderActions, ReaderTools } from "../components/mail/ReaderTools";
import { RichBody } from "../components/mail/RichBody";
import { imagesAllowed } from "../lib/mail/html";
import { readableText } from "../lib/mail/readable";
import { isSnoozed } from "../lib/mail/followups";
import { ymd } from "../lib/util";
import { groupRows, inWindow, initials, searchMail, tone } from "../lib/mail/mailUi";
import { newMail } from "../lib/mail/composeStore";
import { MailContextMenu } from "../components/mail/MailContextMenu";
import { BUCKET_LABEL } from "../lib/mail/classify";
import { dismissMail, needsAttention, refreshMail, syncMail, unpaidBills, useMail } from "../lib/mail/engine";
import { getMessage, putMessages } from "../lib/mail/cache";
import { moveTab, orderTabs } from "../lib/mail/tabs";
import { providerFor } from "../lib/mail/providers";
import type { MailMessage } from "../lib/mail/types";

type View = string; // a built-in view id, or `folder:<id>`
const VIEWS: { id: View; label: string; match: (m: MailMessage, contacts: Set<string>) => boolean }[] = [
  { id: "important", label: "Important", match: (m) => m.important },
  { id: "inbox", label: "Inbox", match: (m) => m.bucket !== "spam" && m.bucket !== "subscriptions" },
  { id: "action", label: "Action required", match: (m) => m.bucket === "action" || m.bucket === "urgent" },
  { id: "financial", label: "Financial", match: (m) => m.bucket === "financial" },
  { id: "contacts", label: "Contacts", match: (m, c) => c.has(m.from.address.toLowerCase()) && m.bucket !== "spam" },
  { id: "social", label: "Social", match: (m) => m.bucket === "social" },
  { id: "subscriptions", label: "Subscriptions", match: (m) => m.bucket === "subscriptions" },
  { id: "spam", label: "Junk", match: (m) => m.bucket === "spam" },
];

// the colour each view carries (see `.k-*` in styles.css); folders and snoozed use the accent
const VIEW_KEY: Record<string, string> = {
  important: "urgent",
  inbox: "inbox",
  action: "action",
  financial: "financial",
  social: "social",
  subscriptions: "subscriptions",
  spam: "spam",
  bills: "bills",
};
const kOf = (v: string) => "k-" + (VIEW_KEY[v] ?? "folder");

const MAX_HTML = 600_000; // longer HTML is shown as text instead

const when = (t: number) => (isToday(t) ? format(t, "h:mm a") : formatDistanceToNowStrict(t, { addSuffix: true }));

const MAIL_W_KEY = "ca-mail-list-width"; // per device, like the theme: never synced
const MAIL_W_MIN = 280;
const MAIL_W_MAX = 720;
const MAIL_W_DEFAULT = 400;
function loadListW(): number {
  try {
    const n = Number(localStorage.getItem(MAIL_W_KEY));
    return n >= MAIL_W_MIN && n <= MAIL_W_MAX ? n : MAIL_W_DEFAULT;
  } catch {
    return MAIL_W_DEFAULT;
  }
}

export function Email() {
  const s = useStore();
  const { messages: all, syncing, error, selectedId, tab, progress, lastResult } = useMail();
  const [view, setView] = useState<View>("important");
  const [listW, setListW] = useState(loadListW);
  const saveListW = (w: number) => {
    const v = Math.round(Math.min(MAIL_W_MAX, Math.max(MAIL_W_MIN, w)));
    setListW(v);
    try {
      localStorage.setItem(MAIL_W_KEY, String(v));
    } catch {
      /* private mode: width just won't persist */
    }
  };
  const startResize = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = listW;
    const move = (ev: globalThis.PointerEvent) => saveListW(w0 + ev.clientX - x0);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const resizeKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === "ArrowLeft" ? -24 : e.key === "ArrowRight" ? 24 : 0;
    if (d) (e.preventDefault(), saveListW(listW + d));
    else if (e.key === "Home") (e.preventDefault(), saveListW(MAIL_W_MIN));
    else if (e.key === "End") (e.preventDefault(), saveListW(MAIL_W_MAX));
  };
  const [ctx, setCtx] = useState<{ m: MailMessage; x: number; y: number } | null>(null);
  const [fileFor, setFileFor] = useState<MailMessage | null>(null);
  const [datesFor, setDatesFor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState(() => ymd(subDays(new Date(), 7))); // default: the past week
  const messages = useMemo(() => inWindow(all, from), [all, from]);
  const [reading, setReading] = useState(false); // phones: a message open full screen
  const [body, setBody] = useState<{ id: string; text: string; html?: string; loading: boolean } | null>(null);
  const [showPics, setShowPics] = useState<string | null>(null); // a message you chose to show pictures for, once
  const listRef = useRef<HTMLDivElement>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [dragTab, setDragTab] = useState<string | null>(null);
  const [overTab, setOverTab] = useState<string | null>(null);
  const accounts = s.settings.mail.accounts;

  useEffect(() => {
    refreshMail().catch(() => {});
  }, []);

  const contactSet = useMemo(
    () => new Set(Object.values(s.contacts).flatMap((c) => (!c.deleted && c.email ? [c.email.toLowerCase()] : []))),
    [s.contacts],
  );
  const folders = s.settings.mail.folders;
  const folderIds = folders.map((f) => f.id);
  // mail filed in a folder leaves the other views; a folder that was deleted no longer holds any
  const filed = (m: MailMessage) => !!m.folderId && folderIds.includes(m.folderId);
  const current = view.startsWith("folder:") ? folders.find((f) => f.id === view.slice(7)) : undefined;
  const viewLabel = current?.name ?? (view === "snoozed" ? "Snoozed" : (VIEWS.find((v) => v.id === view)?.label ?? "Mail"));
  const rows = useMemo(
    () =>
      view.startsWith("folder:")
        ? messages.filter((m) => m.folderId === view.slice(7))
        : view === "snoozed"
          ? messages.filter((m) => isSnoozed(m))
          : messages
              .filter((m) => (VIEWS.find((v) => v.id === view) ?? VIEWS[0]).match(m, contactSet))
              .filter((m) => !filed(m) && !isSnoozed(m)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, view, folderIds.join(","), contactSet],
  );
  // unread-only: opening a message marks it seen (dismissed), so it drops out of this list
  const visible = useMemo(() => (unreadOnly ? rows.filter((m) => !m.isRead && !m.dismissed) : rows), [rows, unreadOnly]);
  const shown = useMemo(() => groupRows(searchMail(visible, query)).flatMap((g) => g.rows), [visible, query]);
  const groups = useMemo(() => groupRows(searchMail(visible, query)), [visible, query]);
  const counts = useMemo<Record<string, number>>(
    () => ({
      ...Object.fromEntries(
        VIEWS.map((v) => [v.id, messages.filter((m) => v.match(m, contactSet) && !m.isRead && !filed(m) && !isSnoozed(m)).length]),
      ),
      snoozed: messages.filter((m) => isSnoozed(m)).length,
      ...Object.fromEntries(folders.map((f) => [`folder:${f.id}`, messages.filter((m) => m.folderId === f.id && !m.isRead).length])),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, folderIds.join(","), contactSet],
  );
  const selected = messages.find((m) => m.id === selectedId);

  // open a message: show it, mark it seen here (not in your mailbox), and load its text and HTML if they aren't cached
  useEffect(() => {
    if (!selected) return;
    if (!selected.dismissed) void dismissMail(selected.id);
    const acct = s.settings.mail.accounts.find((a) => a.id === selected.accountId);
    const canHtml = !!acct && !!providerFor(acct).bodyFull;
    // `html === ""` in the cache means "this message has no HTML version", so it isn't asked for again
    if (selected.text && (selected.html !== undefined || !canHtml))
      return void setBody({ id: selected.id, text: selected.text, html: selected.html || undefined, loading: false });
    setBody({ id: selected.id, text: selected.text ?? "", html: selected.html || undefined, loading: !selected.text });
    let cancelled = false;
    Promise.resolve()
      .then(() => {
        if (!acct) throw new Error("account removed");
        const p = providerFor(acct);
        return p.bodyFull ? p.bodyFull(selected.providerId) : p.bodyText(selected.providerId).then((text) => ({ text, html: undefined }));
      })
      .then(async (b) => {
        if (cancelled) return;
        const html = b.html && b.html.length <= MAX_HTML ? b.html : undefined;
        setBody({ id: selected.id, text: b.text, html, loading: false });
        const m = await getMessage(selected.id);
        if (m && s.settings.mail.cacheText) await putMessages([{ ...m, text: b.text, html: html ?? "" }], true);
      })
      .catch(() => !cancelled && setBody({ id: selected.id, text: selected.preview, loading: false }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const move = (delta: number) => {
    const i = shown.findIndex((m) => m.id === selectedId);
    const next = shown[Math.max(0, Math.min(shown.length - 1, i < 0 ? 0 : i + delta))];
    if (next) {
      useMail.setState({ selectedId: next.id });
      requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"]`)?.focus());
    }
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "j") (e.preventDefault(), move(1));
    else if (e.key === "ArrowUp" || e.key === "k") (e.preventDefault(), move(-1));
    else if (e.key === "Home") (e.preventDefault(), useMail.setState({ selectedId: shown[0]?.id }));
    else if (e.key === "End") (e.preventDefault(), useMail.setState({ selectedId: shown[shown.length - 1]?.id }));
  };

  if (!accounts.length)
    return (
      <>
        <PageHead title="Email" />
        <div className="card stack">
          <div>
            Connect your Outlook, Gmail or other email account to see your mail here, with junk and subscriptions kept out of the way.
          </div>
          <div>
            <button className="btn primary" onClick={() => s.setPage("settings")}>
              Set up email in Settings
            </button>
          </div>
        </div>
      </>
    );

  const billCount = unpaidBills(all).length;
  const sync = (
    <button
      className="btn icon"
      disabled={syncing}
      onClick={() => syncMail().catch(() => {})}
      aria-label={syncing ? "Syncing" : "Sync now"}
      title={syncing ? "Syncing…" : "Sync now"}
    >
      <ISync className={syncing ? "spin" : undefined} />
    </button>
  );
  const syncStatus = (
    <div className={"sync-status" + (!syncing && lastResult ? (lastResult.ok ? " ok" : " bad") : "")} role="status" aria-live="polite">
      {syncing ? (
        <>
          <div
            className={"sync-bar" + (progress?.percent === undefined ? " indeterminate" : "")}
            role="progressbar"
            aria-label="Email sync"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress?.percent}
          >
            <span style={progress?.percent === undefined ? undefined : { width: `${progress.percent}%` }} />
          </div>
          <span>
            {progress?.label ?? "Syncing…"}
            {progress?.percent !== undefined ? ` · ${progress.percent}%` : ""}
          </span>
        </>
      ) : lastResult ? (
        <>
          <span className="sync-dot" aria-hidden="true" />
          <span>
            {lastResult.text.replace(/\.$/, "")} · {formatDistanceToNowStrict(lastResult.at, { addSuffix: true })}
          </span>
        </>
      ) : null}
    </div>
  );
  const goView = (v: View) => (useMail.setState({ tab: "mail" }), setView(v));
  // the tab row: every tab is data so the order can be yours; drag one onto another to move it there
  const tabDefs: Record<string, { label: string; k: string; count: number; pressed: boolean; go: () => void }> = {};
  for (const v of VIEWS)
    if (v.id !== "spam" || messages.some((m) => m.bucket === "spam"))
      tabDefs[v.id] = {
        label: v.label,
        k: kOf(v.id),
        count: counts[v.id],
        pressed: tab === "mail" && view === v.id,
        go: () => goView(v.id),
      };
  if (counts.snoozed > 0)
    tabDefs.snoozed = {
      label: "Snoozed",
      k: "k-folder",
      count: counts.snoozed,
      pressed: tab === "mail" && view === "snoozed",
      go: () => goView("snoozed"),
    };
  for (const f of folders) {
    const id = `folder:${f.id}`;
    tabDefs[id] = { label: f.name, k: "k-folder", count: counts[id], pressed: tab === "mail" && view === id, go: () => goView(id) };
  }
  tabDefs.bills = {
    label: "Bills",
    k: "k-bills",
    count: billCount,
    pressed: tab === "bills",
    go: () => useMail.setState({ tab: "bills" }),
  };
  const tabOrder = orderTabs(Object.keys(tabDefs), s.settings.mail.tabOrder);
  const moveTabTo = (id: string, targetId: string) => {
    const next = moveTab(tabOrder, id, targetId);
    s.updateSettings((x) => void (x.mail.tabOrder = next));
  };
  const folderNav = (
    <nav className="mail-folders chips-row" aria-label="Mail folders (drag to reorder, or Alt+Left / Alt+Right)">
      {tabOrder.map((id) => {
        const d = tabDefs[id];
        return (
          <button
            key={id}
            id={`mailtab-${id}`}
            className={
              "chip " + d.k + (dragTab === id ? " dragging" : "") + (overTab === id && dragTab && dragTab !== id ? " nav-drop" : "")
            }
            aria-pressed={d.pressed}
            draggable
            onClick={d.go}
            onDragStart={(e) => {
              e.dataTransfer.setData("text/mailtab", id);
              e.dataTransfer.effectAllowed = "move";
              setDragTab(id);
            }}
            onDragOver={(e) => {
              if (!dragTab) return;
              e.preventDefault();
              setOverTab(id);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragTab && dragTab !== id) moveTabTo(dragTab, id);
              setDragTab(null);
              setOverTab(null);
            }}
            onDragEnd={() => (setDragTab(null), setOverTab(null))}
            onKeyDown={(e) => {
              if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
              e.preventDefault();
              const target = tabOrder[tabOrder.indexOf(id) + (e.key === "ArrowLeft" ? -1 : 1)];
              if (!target) return;
              moveTabTo(id, target);
              requestAnimationFrame(() => document.getElementById(`mailtab-${id}`)?.focus());
            }}
          >
            <i className="kdot" aria-hidden="true" />
            {d.label}
            {d.count ? <span className="mono faint"> {d.count}</span> : null}
          </button>
        );
      })}
    </nav>
  );
  const newButton = (
    <button className="fab" onClick={() => newMail()} aria-label="New email" title="New email">
      <IPlus size={22} />
    </button>
  );
  if (tab === "bills")
    return (
      <div className="mail-page">
        <PageHead title="Email" sub={accounts.map((a) => a.address).join(", ")} actions={sync} />
        {folderNav}
        <Bills />
        {newButton}
      </div>
    );
  return (
    <>
      <div className={"mail-page" + (reading ? " reading" : "")}>
        <PageHead
          title="Email"
          sub={accounts.map((a) => a.address).join(", ")}
          actions={
            <>
              {syncStatus}
              {sync}
            </>
          }
        />
        {error && (
          <div role="alert" style={{ color: "var(--bad)", fontSize: 13, marginBottom: 8 }}>
            {error}
          </div>
        )}
        <div className="row mail-toolbar">
          <input
            className="input"
            type="search"
            placeholder="Search mail"
            aria-label="Search mail"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <label className="row" style={{ gap: 6, fontSize: 13 }}>
            From
            <input
              className="input"
              type="date"
              value={from}
              max={ymd(new Date())}
              onChange={(e) => e.target.value && setFrom(e.target.value)}
            />
          </label>
          <button className="chip" aria-pressed={unreadOnly} onClick={() => setUnreadOnly((v) => !v)}>
            Unread only
          </button>
        </div>
        <div className="mail tabs" style={{ "--mail-list-w": `${listW}px` } as CSSProperties}>
          {folderNav}
          <div className="mail-list-wrap">
            <div className="mail-list card" role="listbox" aria-label={`${viewLabel} messages`} ref={listRef} onKeyDown={onKey}>
              {groups.map((g) => (
                <div key={g.label} role="group" aria-label={g.label}>
                  <div className="mail-day eyebrow" aria-hidden="true">
                    {g.label}
                  </div>
                  {g.rows.map((m) => (
                    <div
                      key={m.id}
                      data-id={m.id}
                      role="option"
                      aria-selected={m.id === selectedId}
                      tabIndex={m.id === selectedId || (!selectedId && m.id === shown[0]?.id) ? 0 : -1}
                      className={`mail-row k-${m.bucket}` + (m.isRead || m.dismissed ? "" : " unread")}
                      aria-label={`${m.from.name || m.from.address}, ${m.subject}, ${when(m.receivedAt)}${m.isRead ? "" : ", unread"}${m.important ? ", important" : ""}`}
                      onClick={() => (useMail.setState({ selectedId: m.id }), setReading(true))}
                      onKeyDown={(e) => e.key === "Enter" && (useMail.setState({ selectedId: m.id }), setReading(true))}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        useMail.setState({ selectedId: m.id });
                        setCtx({ m, x: e.clientX, y: e.clientY });
                      }}
                    >
                      <span className={"avatar tone" + tone(m.from.address)} aria-hidden="true">
                        {initials(m.from.name, m.from.address)}
                      </span>
                      <span className="mail-from ellipsis">{m.from.name || m.from.address}</span>
                      <span className="when faint mono" style={{ fontSize: 11 }}>
                        {when(m.receivedAt)}
                      </span>
                      <span className="mail-subject ellipsis">{m.subject}</span>
                      <span className="muted ellipsis mail-preview">
                        {m.bucket !== "inbox" && VIEW_KEY[view] !== m.bucket ? <span className="bk">{BUCKET_LABEL[m.bucket]}</span> : null}{" "}
                        {m.preview}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
              {!shown.length && (
                <div className="empty">
                  {messages.length
                    ? "Nothing here."
                    : all.length
                      ? "No mail in this date range. Move the From date back."
                      : syncing
                        ? "Fetching your mail…"
                        : "No mail yet. Press Sync now."}
                </div>
              )}
            </div>
            <div
              className="mail-resize"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize message list (drag, or use Left and Right arrows)"
              aria-valuemin={MAIL_W_MIN}
              aria-valuemax={MAIL_W_MAX}
              aria-valuenow={listW}
              tabIndex={0}
              onPointerDown={startResize}
              onKeyDown={resizeKey}
              onDoubleClick={() => saveListW(MAIL_W_DEFAULT)}
            />
          </div>
          <article className="mail-reader card" aria-live="polite">
            <button className="btn sm ghost reader-back" onClick={() => setReading(false)}>
              <ILeft size={14} /> {viewLabel}
            </button>
            {selected ? (
              <div className="stack">
                <ReaderActions m={selected} />
                <header className="reader-head">
                  <h2 style={{ margin: 0 }}>{selected.subject}</h2>
                  <dl className="reader-meta" style={{ margin: 0 }}>
                    <dt>From</dt>
                    <dd>
                      <b>{selected.from.name || selected.from.address}</b> &lt;{selected.from.address}&gt;
                    </dd>
                    {selected.to.length ? (
                      <>
                        <dt>To</dt>
                        <dd>{selected.to.map((a) => a.name || a.address).join(", ")}</dd>
                      </>
                    ) : null}
                    <dt>Date</dt>
                    <dd>{format(selected.receivedAt, "EEE d MMM yyyy, h:mm a")}</dd>
                  </dl>
                  <div className={`reader-why k-${selected.important ? "urgent" : selected.bucket}`}>
                    <span className="pill-k">{selected.important ? "Important" : BUCKET_LABEL[selected.bucket]}</span>
                    <span className="faint">{selected.reasons.join(". ")}</span>
                  </div>
                </header>
                {(() => {
                  const mine = body?.id === selected.id ? body : null;
                  const rich = s.settings.mail.view === "rich" && !!mine?.html;
                  const allow =
                    showPics === selected.id ||
                    imagesAllowed(s.settings.mail.images, s.settings.mail.trustedImageSenders, selected.from.address);
                  return (
                    <>
                      {mine?.html && (
                        <div className="seg" role="group" aria-label="How to show this message" style={{ width: "fit-content" }}>
                          {(["rich", "plain"] as const).map((v) => (
                            <button
                              key={v}
                              aria-pressed={(v === "rich") === rich}
                              onClick={() => s.updateSettings((x) => void (x.mail.view = v))}
                            >
                              {v === "rich" ? "Rich" : "Plain"}
                            </button>
                          ))}
                        </div>
                      )}
                      {rich ? (
                        <RichBody
                          html={mine!.html!}
                          allowImages={allow}
                          sender={selected.from.name || selected.from.address}
                          onShowImages={() => setShowPics(selected.id)}
                          onTrustSender={() =>
                            s.updateSettings((x) => {
                              const a = selected.from.address.toLowerCase();
                              if (x.mail.images === "block") x.mail.images = "trusted";
                              if (!x.mail.trustedImageSenders.includes(a)) x.mail.trustedImageSenders.push(a);
                            })
                          }
                        />
                      ) : (
                        <pre className="mail-body">
                          {readableText(mine ? (mine.loading ? "Loading…" : mine.text || selected.preview) : selected.preview)}
                        </pre>
                      )}
                    </>
                  );
                })()}
                <ReaderTools
                  m={selected}
                  showDates={datesFor === selected.id || (selected.bucket !== "subscriptions" && selected.bucket !== "spam")}
                />
                <HandlePanel m={selected} onFile={() => setFileFor(selected)} />
                <div className="faint" style={{ fontSize: 12 }}>
                  Opening a message here only marks it as seen in this app. Your mailbox is not changed.
                </div>
              </div>
            ) : (
              <div className="empty">Select a message to read it.</div>
            )}
          </article>
        </div>
        {newButton}
      </div>
      {ctx && (
        <MailContextMenu
          {...ctx}
          onClose={() => setCtx(null)}
          onFile={() => setFileFor(ctx.m)}
          onDates={() => setDatesFor(ctx.m.id)}
          onMoved={(id) => id && setView(`folder:${id}`)}
        />
      )}
      {fileFor && <FolderRuleDialog m={fileFor} onClose={() => setFileFor(null)} onDone={(id) => setView(`folder:${id}`)} />}
      <span className="visually-hidden" aria-live="polite">
        {needsAttention(messages).length} important unread
      </span>
    </>
  );
}
