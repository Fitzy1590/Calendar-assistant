# Voting card: Calendar toolbar, Sync Google + Add iCal

Visual version: `VOTING_CARD.html` (sample data). Reply 1 for Option A, 2 for Option B, or type a tweak. Earlier cards are in `docs/voting-cards/` (finance card moved there 2026-12-02).

- [x] **1 Option A [RECOMMENDED FULL SYNC SUITE]**: Sync Google toolbar button on the existing two-way `syncToken` engine + Google refresh token moved to Windows Credential Manager + `ical.js` parser (time zones, RRULE, EXDATE, moved occurrences) + 1-tap .ics upload + live iCal URL subscriptions (no duplicates, read-only, never copied into Google)
  - Justification: full Google and iCal coverage while keeping the existing store, so sync between devices, backups, recurrence and the assistant keep working offline.
- [ ] **2 Option B**: .ics file upload only (no Sync Google button, no token move, no URL subscriptions)

## Differences from the brief (details in `SPEC.md` "Calendar toolbar … Conflicts to decide")
| Brief | Finding | Plan |
|---|---|---|
| New `gcalSyncEngine.ts` | Two-way `syncToken` sync already exists (`googleSync.ts`, tested) | Reuse; add the button + status |
| SQLite `events` table (`tauri-plugin-sql`) | Events live in the synced store; plugin not installed | Keep the store |
| Redirect `localhost:1420/callback/gcal` | 1420 = dev server only | Keep random loopback port + PKCE |
| Encrypted token storage | Google refresh token is in localStorage today | Move to `secureStore` |
| `node-ical` | Node-only | `ical.js` 2.2.1 (MPL-2.0) |
| `src/lib/sync/`, `CalendarToolbar.tsx` | Flat `src/lib`, toolbar is `PageHead` | `lib/ical.ts`, `lib/icalFeeds.ts`, `components/AddIcal.tsx` |
| Emoji labels, `#0B0E14` hex, JetBrains Mono | UI rules: SVG icons, theme tokens, one font family | Tokens + `ISync`/`ICal` icons |
| Model routing (opusplan / haiku) | Local CLI setting | Not in repo |

## Vote (record here)
Voted 2026-12-02: Option A. No tweaks; plan defaults from SPEC "Conflicts to decide" apply.
