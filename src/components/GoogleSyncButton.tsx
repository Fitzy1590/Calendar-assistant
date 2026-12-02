import { formatDistanceToNowStrict } from "date-fns";
import { useState } from "react";
import { toast, useStore } from "../store";
import { googleCalendarOneClick, googleConfigured, googleSignInAvailable, syncGoogleCalendar } from "../lib/google";
import { useNow } from "../lib/hooks";
import { cx } from "../lib/util";
import { ISync } from "./Icons";

/**
 * Calendar toolbar: sync with Google Calendar now, and show when it last synced. Uses the same two-way sync as the
 * automatic one (`googleSync.ts`). Hidden on the phone, where Google sign-in doesn't run (events arrive through sync).
 */
export function GoogleSyncButton() {
  const g = useStore((s) => s.settings.google);
  const [busy, setBusy] = useState(false);
  useNow(30_000); // keeps "2 minutes ago" current
  if (!googleSignInAvailable()) return null;

  const run = async () => {
    if (!googleConfigured()) return useStore.getState().setPage("settings"); // the Google client ID isn't set up yet
    setBusy(true);
    try {
      toast(await (g.calendarSync ? syncGoogleCalendar() : googleCalendarOneClick()));
    } catch (e) {
      toast(`Google Calendar: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const status = busy
    ? "syncing…"
    : !g.calendarSync
      ? ""
      : g.lastCalendarSyncError
        ? "stopped · retry"
        : g.lastCalendarSyncAt
          ? `${formatDistanceToNowStrict(g.lastCalendarSyncAt)} ago`
          : "";
  const label = g.calendarSync ? "Sync Google" : "Connect Google";

  return (
    <button
      className={cx("btn", g.lastCalendarSyncError && !busy && "btn-warn")}
      onClick={run}
      disabled={busy}
      aria-busy={busy}
      aria-label={[label, status].filter(Boolean).join(", ")}
      title={g.lastCalendarSyncError ? `Last sync stopped: ${g.lastCalendarSyncError}` : "Sync with Google Calendar now"}
    >
      <ISync size={16} className={busy ? "spin" : undefined} aria-hidden="true" />
      <span className="btn-label">
        {label}
        {status && <span className="btn-meta"> {status}</span>}
      </span>
    </button>
  );
}
