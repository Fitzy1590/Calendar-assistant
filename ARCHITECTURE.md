# Architecture

Feature specs live in `SPEC.md`; rules per area in `.claude/rules/`. This file maps modules, state and contracts.

## Modules

| Area | Code | Contract |
|---|---|---|
| Shell | `src/main.tsx`, `src/App.tsx` | Start-up order and background timers. Pages are picked from `PAGES`. |
| State | `src/store.ts`, `src/types.ts` | Zustand + `persist` (key `calendar-assistant`). |
| Commands | `src/lib/actions.ts` | Buttons, local intents and Claude tools all call these. |
| Calendar maths | `recurrence.ts`, `birthdays.ts`, `nlp.ts` | Pure. Occurrences are expanded on read, never stored. |
| Outside services | `src/lib/*.ts` (one per service) | Plain typed objects, no React; network via `lib/http.ts`. |
| Mail | `src/lib/mail/` | `provider.ts` is the adapter interface. Bodies stay in IndexedDB on this device. |
| Finance | `src/lib/finance/`, Rust `vault*.rs` | Encrypted vault only, no network. |
| Relay | `server/sync-server.mjs` | See below. |

## State rules

- `upsert` / `remove` stamp `updatedAt` and notify listeners. `remove` leaves a tombstone.
- `applyRemote`: newest `updatedAt` wins per record.
- A new collection must be added to `State`, `partialize`, `merge`, `backup.ts` and `sync.ts`.
- Secrets are blanked in backups; tokens live in the OS secure store.

## API contracts

- Relay WebSocket `/sync?room&device&kind`: client sends `hello {since}`, `change {collection, record}`, `command`, `ping`;
  server sends `snapshot {changes, seq}`, `change {change, seq, from}`, `presence`, `pong`.
- Relay HTTP: `/health`, `/proxy?url=` (allow-listed hosts), `/fetch-page?url=` (needs `X-Pairing-Code`), `/rsvp/<token>`.
- Google Calendar (`googleSync.ts`): pull by sync token, then push records newer than `lastCalendarSync`.
  The watermark must stay behind any edit made while a run is in progress.
- Drive sync: one file per device, newest edit wins (`docs/DRIVE_SYNC.md`).

## Search and undo
- `lib/search.ts` is pure; `components/QuickSearch.tsx` draws it.
- `removeWithUndo` (store.ts) wraps `remove`; Undo is an `upsert` with `deleted: false`.
