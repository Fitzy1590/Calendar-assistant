import { formatDistanceToNowStrict } from "date-fns";
import { useState } from "react";
import { toast, useStore } from "../store";
import { googleCalendarOneClick, googleConfigured, googleSignInAvailable, syncGoogleCalendar } from "../lib/google";
import { useNow } from "../lib/hooks";

/**
 * Calendar "Connect" menu entry: sync with Google Calendar now, and show when it last synced. Uses the same two-way sync
 * as the automatic one (`googleSync.ts`). Null on the phone, where Google sign-in doesn't run (events arrive through sync).
 */
export function useGoogleSyncItem() {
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
  return { label: g.calendarSync ? "Sync Google" : "Connect Google", meta: status, onClick: run, disabled: busy };
}
