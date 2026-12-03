import { format, formatDistanceToNowStrict } from "date-fns";
import { useState } from "react";
import { toast, useStore } from "../store";
import { parseIcal, type IcalItem } from "../lib/ical";
import { previewFeed, refreshFeed, setFeedColor, subscribeFeed, unsubscribeFeed } from "../lib/icalFeeds";
import { conflictsFor } from "../lib/planner";
import { describeRecurrence } from "../lib/recurrence";
import { cx, fmtTime, fromYmd } from "../lib/util";
import { COLORS } from "./EventEditor";
import { Field, Modal, Seg } from "./ui";

type Tab = "file" | "url";

/** Calendar toolbar "Add iCal": import a .ics file once, or subscribe to an iCal link that keeps itself up to date. */
export function AddIcal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("file");
  return (
    <Modal title="Add iCal" onClose={onClose} wide>
      <Seg<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "file", label: "Upload .ics file" },
          { value: "url", label: "Subscribe to a link" },
        ]}
      />
      {tab === "file" ? <UploadTab onDone={onClose} /> : <SubscribeTab />}
    </Modal>
  );
}

const when = (it: IcalItem, clock24: boolean) => {
  const s = fromYmd(it.start);
  return `${format(s, "EEE d MMM yyyy")}${it.allDay ? " · all day" : ` · ${fmtTime(s, clock24)}`}`;
};

function UploadTab({ onDone }: { onDone: () => void }) {
  const clock24 = useStore((s) => s.settings.clock24);
  const [file, setFile] = useState("");
  const [items, setItems] = useState<IcalItem[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);

  const read = async (f?: File) => {
    if (!f) return;
    setErr("");
    try {
      const list = parseIcal(await f.text());
      if (!list.length) throw new Error("No events in that file.");
      setFile(f.name);
      setItems(list);
      setPicked(new Set(list.map((i) => i.key)));
    } catch (e) {
      setItems([]);
      setErr((e as Error).message);
    }
  };

  const chosen = items.filter((i) => picked.has(i.key));
  const importNow = () => {
    const st = useStore.getState();
    for (const it of chosen) {
      const { key, ...fields } = it;
      // the file's UID keeps the id stable, so importing the same file again updates instead of duplicating
      st.upsert("events", {
        id: `icsfile:${key}`,
        ...fields,
        deleted: false,
        source: "manual",
        notes: fields.notes ?? `Imported from ${file}`,
        reminderMins: [st.settings.reminders.defaultEventMins],
      });
    }
    toast(`Added ${chosen.length} event${chosen.length === 1 ? "" : "s"} from ${file}`);
    onDone();
  };

  return (
    <>
      <div
        className={cx("ical-drop", over && "over")}
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void read(e.dataTransfer.files?.[0]);
        }}
      >
        <span className="muted">Drop a .ics file here, or </span>
        <label className="btn">
          Choose file
          <input type="file" accept=".ics,text/calendar" hidden onChange={(e) => void read(e.target.files?.[0])} />
        </label>
      </div>
      {err && (
        <div className="alert bad" role="alert">
          {err}
        </div>
      )}
      {items.length > 0 && (
        <>
          <div className="list" aria-label={`Events in ${file}`}>
            {items.map((it) => {
              const clash = !it.allDay && conflictsFor(fromYmd(it.start), fromYmd(it.end)).length > 0;
              return (
                <label key={it.key} className="row ical-item">
                  <input
                    type="checkbox"
                    checked={picked.has(it.key)}
                    onChange={(e) => {
                      const n = new Set(picked);
                      if (e.target.checked) n.add(it.key);
                      else n.delete(it.key);
                      setPicked(n);
                    }}
                  />
                  <span style={{ flex: 1 }}>
                    <b>{it.title}</b> {it.recurrence && <span className="tag">{describeRecurrence(it.recurrence)}</span>}{" "}
                    {clash && <span className="tag warn">clash</span>}
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {when(it, clock24)}
                      {it.location ? ` · ${it.location}` : ""}
                    </div>
                  </span>
                </label>
              );
            })}
          </div>
          <div className="row">
            <span className="muted" style={{ flex: 1 }}>
              {chosen.length} of {items.length} selected · times shown in your time zone
            </span>
            <button className="btn primary" disabled={!chosen.length} onClick={importNow}>
              Import {chosen.length} event{chosen.length === 1 ? "" : "s"}
            </button>
          </div>
        </>
      )}
    </>
  );
}

const EVERY = [
  { value: "1", label: "1 h" },
  { value: "6", label: "6 h" },
  { value: "24", label: "24 h" },
];

/** The event colour choices as round buttons ("" = theme accent). */
function Swatches({ value, onChange, label }: { value: string; onChange: (c: string) => void; label: string }) {
  return (
    <div className="row" role="group" aria-label={label}>
      {COLORS.map((c) => (
        <button
          key={c}
          className="accent-dot"
          style={{ background: c || "var(--accent)", width: 22, height: 22 }}
          aria-pressed={value === c}
          onClick={() => onChange(c)}
          aria-label={c || "default colour"}
        />
      ))}
    </div>
  );
}

function SubscribeTab() {
  const feeds = useStore((s) => s.settings.icalFeeds);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [every, setEvery] = useState("6");
  const [color, setColor] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewFeed>> | null>(null);

  const run = async (label: string, fn: () => Promise<void>) => {
    setErr("");
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  const check = () =>
    run("Checking the link…", async () => {
      setPreview(null);
      const p = await previewFeed(url);
      if (!p.items.length) throw new Error("That calendar has no events.");
      setPreview(p);
      if (!name.trim()) setName(new URL(p.url).hostname.replace(/^www\./, ""));
    });
  const subscribe = () =>
    run("Subscribing…", async () => {
      const r = await subscribeFeed({ ...preview!, name, everyHours: Number(every), color: color || undefined });
      toast(`Subscribed to ${name || "the calendar"}: ${r.added} events added`);
      setUrl("");
      setName("");
      setPreview(null);
    });

  return (
    <>
      <Field label="Calendar link (https:// or webcal://)">
        <input
          className="input mono"
          value={url}
          onChange={(e) => (setUrl(e.target.value), setPreview(null))}
          placeholder="webcal://p42-caldav.icloud.com/published/2/…"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      <div className="row">
        <Field label="Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Family (iCloud)" />
        </Field>
        <div className="field">
          <span>Refresh every</span>
          <Seg value={every} onChange={setEvery} options={EVERY} />
        </div>
        <div className="field">
          <span>Colour</span>
          <Swatches value={color} onChange={setColor} label="Colour for this calendar link" />
        </div>
      </div>
      {preview && (
        <div className="alert" role="status">
          {preview.items.length} events, {preview.items.filter((i) => i.recurrence).length} repeating. Next:{" "}
          {preview.items
            .filter((i) => fromYmd(i.end) > new Date())
            .slice(0, 3)
            .map((i) => i.title)
            .join(", ") || "none upcoming"}
          .
        </div>
      )}
      {err && (
        <div className="alert bad" role="alert">
          {err}
        </div>
      )}
      <div className="row">
        <span className="faint" style={{ flex: 1, fontSize: 12.5 }}>
          {busy ||
            "The link stays on this device and out of backups (private links work like passwords). Its events sync to your other devices."}
        </span>
        {preview ? (
          <button className="btn primary" disabled={!!busy} onClick={subscribe}>
            Subscribe
          </button>
        ) : (
          <button className="btn primary" disabled={!url.trim() || !!busy} onClick={check}>
            Check link
          </button>
        )}
      </div>
      {feeds.length > 0 && (
        <section aria-label="Your calendar links">
          <h4 style={{ margin: "var(--sp-3) 0 var(--sp-1)" }}>Your calendar links</h4>
          <div className="list">
            {feeds.map((f) => (
              <div key={f.id} className="row ical-feed">
                <span style={{ flex: 1 }}>
                  <b>{f.name}</b>
                  <div className={cx(f.lastError ? "ical-err" : "muted")} style={{ fontSize: 12.5 }}>
                    {f.lastError
                      ? `Stopped: ${f.lastError}`
                      : f.lastFetchAt
                        ? `${f.count ?? 0} events · updated ${formatDistanceToNowStrict(f.lastFetchAt)} ago · every ${f.everyHours} h`
                        : "Not fetched yet"}
                  </div>
                  <Swatches value={f.color ?? ""} onChange={(c) => setFeedColor(f.id, c || undefined)} label={`Colour for ${f.name}`} />
                </span>
                <button
                  className="btn sm"
                  disabled={!!busy}
                  onClick={() => run(`Refreshing ${f.name}…`, async () => toast(await refreshFeed(f.id)))}
                >
                  Refresh
                </button>
                <button className="btn sm danger" onClick={() => (unsubscribeFeed(f.id), toast(`Removed ${f.name} and its events`))}>
                  Remove
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
