import { useState } from "react";
import { format } from "date-fns";
import { toast, useStore } from "../store";
import { gamzBaseUrl, removeGamzEvents, syncGamz } from "../lib/gamz";
import { Field, Toggle } from "./ui";

/** Settings → Sports: add your team's gamzapp.com basketball games to the calendar, on or off. */
export function GamzSettings() {
  const g = useStore((s) => s.settings.gamz);
  const update = useStore((s) => s.updateSettings);
  const [busy, setBusy] = useState(false);
  const ready = !!gamzBaseUrl(g.url) && !!g.team.trim();
  const run = async () => {
    setBusy(true);
    try {
      toast(`Basketball: ${await syncGamz()}`);
    } catch (e) {
      toast(`Basketball: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const turn = (v: boolean) => {
    update((s) => void (s.gamz.enabled = v));
    if (v && ready) void run();
  };
  return (
    <div className="col" style={{ gap: 10, alignItems: "stretch" }}>
      <div className="row" style={{ gap: 10 }}>
        <Toggle checked={g.enabled} onChange={turn} label="Add my basketball games to the calendar" />
        <span>{g.enabled ? "On: games are added and kept up to date" : "Off"}</span>
      </div>
      <Field label="Fixture link (gamzapp.com)">
        <input
          className="input mono"
          placeholder="https://gamzapp.com/app/competition.aspx?sportFixID=…"
          value={g.url}
          onChange={(e) => update((s) => void (s.gamz.url = e.target.value.trim()))}
        />
      </Field>
      <Field label="Your team name">
        <input
          className="input"
          placeholder="The Misfits"
          value={g.team}
          onChange={(e) => update((s) => void (s.gamz.team = e.target.value))}
        />
      </Field>
      {g.url && !gamzBaseUrl(g.url) ? <span style={{ color: "var(--bad)" }}>That is not a gamzapp.com competition link.</span> : null}
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <button className="btn sm" disabled={busy || !ready} onClick={run}>
          {busy ? "Syncing…" : "Sync now"}
        </button>
        <button className="btn sm" onClick={() => (removeGamzEvents(), toast("Basketball games removed from the calendar."))}>
          Remove games from calendar
        </button>
      </div>
      {g.lastError ? (
        <span style={{ color: "var(--bad)" }}>{g.lastError}</span>
      ) : g.lastSyncAt ? (
        <span className="muted">
          Last synced {format(g.lastSyncAt, "d MMM, h:mm a")} · {g.count ?? 0} games for your team
        </span>
      ) : null}
    </div>
  );
}
