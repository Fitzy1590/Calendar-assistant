---
paths: ["src/lib/ical.ts", "src/lib/icalFeeds.ts", "src/components/AddIcal.tsx", "src/components/GoogleSyncButton.tsx"]
---

# iCal parser and feed rules. Spec: `SPEC.md` § Calendar toolbar: Sync Google + Add iCal

- Parse with `ical.js` only (browser-safe). `node-ical` is Node-only: never add it.
- `lib/ical.ts` stays pure (no store, no network). Every new case gets a fixture test in `ical.test.ts` (tests run with TZ = Australia/Adelaide so conversions are visible).
- Times end as this device's wall clock via `localIso`: registered VTIMEZONE → `toJSDate`; IANA TZID without a block → Intl; floating → same wall clock. All-day = midnight to next midnight.
- An RRULE becomes a `Recurrence` only when `fits()` says it maps exactly; otherwise expand to single events (`UID#yyyy-mm-dd`, max 500, 12-month horizon). Never write a rule our engine would read differently.
- Ids are stable: feeds `ical:<feedId>:<key>` (feedId = SHA-256 of the link), uploads `icsfile:<key>`. No random ids: they duplicate on refresh.
- Feed events: `source: "ical"`, `feedId` set, never pushed to Google (`googleSync.ts` skips them). Read-only in the editor; "Hide" = `store.remove`, which stays removed across refreshes. Feed colour: `IcalFeed.color` is copied to its events by `planFeed`/`setFeedColor`.
- Feed links are secrets: `settings.icalFeeds` is per device, not in `SHARED_KEYS`, blanked in backups (`backup.ts`), never logged or put in error text.
- Network through `lib/http.ts` only, with `If-None-Match`; cap 5 MB.
- The Google sign-in token lives in `secureStore` (`google-refresh`), never localStorage; wait for `googleReady` before reading it.
