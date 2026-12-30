# Feature progress

Audited 2026-11-08 against `main` @ 6db1ed2 (release v0.1.2) + `CLAUDE.md`.
Package manager is **npm** (`package-lock.json`, CI runs `npm ci`); commands below use npm/npx.

## Signature identity (2026-12-24)

Released in v0.3.45: Day Ribbon as an optional theme (Settings, theme picker, dark group), Windows and Android. Fonts still load from the Google Fonts link.

## Android date widget (2026-12-24, unreleased)

`scripts/android/DateWidget.kt` + `scripts/android/res/`, wired by `scripts/android-widget.mjs`. TextClocks keep the date current. CI compiles it; NOT VERIFIED on a real phone.

## UI review fixes (2026-12-22, unreleased)

Phone: Home/Calendar/Email/Tasks + More bar, one header (`components/PhoneBar.tsx`). Week view opens no earlier than day start, duplicate + buttons and duplicate reminders removed, faint text uses the muted colour, "left menu" wording fixed.

## Checkpoint (2026-11-11): resume here after `/clear`

**Where things are**
- Released: **v0.2.4** (Hotmail on Android, Save-window backups). **v0.2.5**: browser mode opens the browser not File Explorer (`crash::open` uses ShellExecute), WebView2 panics show the WebView2 options, group-policy block (0x800704EC) offers browser mode, `httpGet` retries a failed native request from the window. What's new entry is 0.2.5. **v0.2.6**: mail reader toolbar above the subject + readable text (`lib/mail/readable.ts`), Tasks week board (double-click a day to add, drag cards between days), today highlighted in Tasks/Calendar, left menu can be minimised. What's new entry is 0.2.6. **v0.2.7** (this release): Tasks board drag uses pointer events (HTML5 drag-and-drop failed in the Tauri webviews), touch handle, Alt+Left/Right moves a card, card text wraps at spaces. What's new entry is 0.2.7.
- Untested: Android sign-in, Android Save/write to a content URI, Rust build (CI decides). Android refresh token sits in app-private localStorage.
- NEXT: open a PR, watch the `build` run, then merge + release v0.2.4 only on the user's word (workflow_dispatch on main, release_version 0.2.4), notify, screenshots.

**Decisions made (don't re-ask)**
- npm, not pnpm. Logic in `src/lib`, screens in `src/pages`. Never Prettier `styles.css`.
- Drive sync uses `drive.file` + a "Calendar Assistant (sync)" folder (device flow rejects `drive.appdata`).
- Email folders live in the app only; the real mailbox is never changed. Sending allowed from Outlook, Gmail and SMTP accounts.
- AI drafts are draft-only; first use of each AI shows the exact text sent. Keys stay on the device and out of backups.
- Windows updates: direct installer with GitHub SHA-256 check; `scripts/setup-updates.mjs` sets up signed updates.
- Full screen = borderless maximised window; taskbar hiding is opt-in.
- Microsoft token and device-code requests run natively (`oauth_proxy.rs`): the web view adds an Origin header (AADSTS90023).
- Voting cards with mock screenshots for UX choices; mock screenshots after each release; merge/release only when asked.

**Not verified against real services** (say so in summaries): Gmail read/send, IMAP/SMTP (Bigpond), Outlook send, Claude/Gemini with real keys, taskbar-hiding full screen, Drive sync PC<->phone, Android Hotmail sign-in and file save.

---

**Baseline checks** (every item): `npx tsc --noEmit`; `npm test` (335 tests); `npm run build`; Rust touched: `rustfmt --edition 2021 --check src-tauri/src/*.rs` + green GitHub `build` run; `npx prettier --check "src/**/*.{ts,tsx}"`.

---

## 0. Email module (approved vote; design in `SPEC.md`)

Resume here after `/clear`. Work one stage at a time; tick it only when its checks pass. Every stage also needs B1-B3 and B5.
Open question for you: none blocking. Assumption to confirm: "cache message text" is on by default, with a setting for metadata-only (SPEC §0).

| | Stage | Verification |
|---|---|---|
| [x] | **UI refresh (voted)**: Midnight, Ember, Graphite, Nord themes; picker grouped Light/Dark with live mini previews; accents trimmed to Ink blue, Violet, Mulberry, Slate; top navigation bar on desktop (labels collapse to icons below 1400 px; bottom bar on phones unchanged); `--radius` 10 px | `themes.test.ts` covers the new themes (AA); Playwright screenshots at 1280 px and 412 px |
| [x] | **More colourful themes (voted)**: Sky, Lavender, Lagoon (light) and Ocean (dark) added to the picker, the assistant and the note/mail token sets; the other nine candidates were dropped in the vote | `themes.test.ts` (AA text/muted/status, outlines, note colours on every theme) |
| [x] | **Each theme brings its own accent**: `Settings.accent = "theme"` (new default; the old built-in blue migrates to it) follows `THEME_ACCENTS` in `lib/themes.ts`; picker has a first "Match theme" dot, any picked colour still wins, high contrast keeps its yellow | `themes.test.ts` (every theme accent: button text 4.5:1, 3:1 against page and surface, readable as text); Playwright screenshots of the four new themes |
| [x] | **Tasks page refresh (voted)**: round checkboxes, priority as a coloured bar (high red, normal amber, low grey), due date in plain words (tap to change, `lib/dueLabel.ts`), round + button opens an add box, finished tasks hidden behind "N done today · Show", Delete on hover or focus (swipe left on phones); Week plan stays the default | `dueLabel.test.ts`; Playwright screenshots at 1280 px and 412 px, swipe-to-delete exercised on an emulated touch phone |
| [x] | **Notes page refresh (voted)**: flat tinted cards with a colour bar (no tilt or shadow), colours softened toward each theme, round + button opens a New note box (voice dictation kept); board, checkbox lines, filter row, Pinned section and footer buttons unchanged | `themes.test.ts` (note text and muted text stay AA on every note colour in every theme); Playwright screenshots at 1280 px and 412 px, add-note flow exercised |
| [x] | **Shopping page refresh (voted)**: item actions (Find, Track, Delete) show on hover or focus and by swiping a row left on phones; subtotal in each shop heading instead of one grand total (items whose price is only being tracked are left out); Bought is a collapsed line that opens on tap; tabs, add bar, shop cards, stacked Find results and tracking cards unchanged | Playwright screenshots at 1280 px and 412 px; swipe, Delete and the Bought toggle exercised on an emulated touch phone |
| [x] | **Email page refresh (voted)**: one layout (folder chips on top; the Tabs on top / Classic switch is gone, `settings.mail.layout` is kept but no longer read), Bills is a folder chip, unread rows tinted, round + for New email, small refresh icon for Sync, Draft with Claude/Gemini and quick replies live in the reply window only, phones open a message full screen with a Back button | Playwright screenshots at 1280 px and 412 px using made-up sample mail seeded into the IndexedDB cache; phone open and Back exercised |
| [x] | **Home page refresh (voted)**: card titles in sentence case with a count and a "See all →" link; one-line summary under the greeting (`lib/homeSummary.ts`: events today, tasks due, bills); Customise now has "Rearrange cards", an edit mode where each card has a drag handle (pointer drag, or focus the handle and press the arrow keys, with a spoken position) and a Done button (Esc also finishes); weather and clock cards, three-column grid, empty cards and no quick add unchanged | `homeSummary.test.ts`; Playwright screenshots at 1280 px and 412 px; real mouse drag and keyboard move exercised |
| [x] | **News, Sports, Subscriptions, Settings refresh (voted)**: News has a lead story plus a list, source and time always shown (the "Show source & time" switch is gone, the stored setting is unused), underlined topic tabs with a + that opens the topic chooser, and a search icon in the header; Sports picks a team or sport from a drop-down, has a small "Add games to my calendar" switch, a team page with a Next/Last summary and Upcoming/Results tabs, and game rows with a date block; Subscriptions shows one total line with a category bar (`categoryShares`), a ▲/▼ badge for price changes, and a "…" menu (`ui.tsx` `Menu`) holding "Not a subscription"; Settings sections are cards, and phones show a section list first, then one section with a Back button | `subscriptions.test.ts` (category shares); Playwright screenshots at 1280 px and 412 px with stand-in news, fixtures and subscriptions; search icon, "Not a subscription" menu and the phone section list and Back exercised |
| [x] | **News reader, listen and playlist**: headline opens a clean reader (`lib/reader.ts`: Google News link decode, Readability + DOMPurify, speech chunks); `lib/newsPlayer.ts` reads articles aloud with the system voice (play/pause/next/speed, bar in `components/news/NewsPlayerBar.tsx` stays on across pages); `settings.newsQueue` is the per-device playlist, + on each headline, Play all, finished items leave the queue; the best installed voice is picked (Natural/Neural first, choice in the reader bar), tapping the player bar title reopens the article with the spoken sentence and word highlighted (`lib/readAlong.ts`, CSS Custom Highlight API) | `reader.test.ts`, `readAlong.test.ts`; Playwright 1280/412 px with stand-in feeds. **Read-along not yet checked in the Windows app: whether WebView2 lists Natural voices and fires word events**. **Not yet checked: real Google News decode and real publisher pages in the Windows app (needs a manual run)** |
| [x] | **E1 Themes and density**: `oled`, `forest`, `contrast` themes (plus 4 existing); `spacious` density; accent contrast helpers (`lib/themes.ts`: readable text on accent buttons, text-safe accent per theme); Settings pickers | `npx vitest run src/lib/themes.test.ts` (21): every theme meets AA text/muted/status contrast (AAA for contrast), accents readable on every surface; Playwright screenshots of Home/Settings in the new themes at 1280 px and 412 px (done, shown after publishing) |
| [ ] | **E2 Storage checker** (app-wide): usage estimate, 80%/500 MB warning, safe cleanup dialog, 7-day snooze | Unit tests for thresholds and the cleanup plan (never lists events/tasks/notes/contacts/settings); manual: fake a full store, dialog appears, nothing user-made is deleted |
| [~] | **E3 Secure store + auth**: DONE: Rust `secure_store_*` (Credential Manager, long tokens split into chunks), `secureStore.ts` with fallback, `microsoft.ts` (PKCE loopback sign-in, refresh, `invalid_grant` → "Sign in again"). NOT DONE: Google per-account tokens (Gmail) | `cargo test` for the store logic standalone (6, passing) and the Windows CI job; `microsoft.test.ts`, `engine.test.ts`; real Outlook sign-in untested until a Microsoft app ID is added |
| [~] | **E4 Gmail adapter**: DONE: read-only (gmail.readonly), first sync of 30 days, history polling, 404 → resync, archived/spam leave the Inbox, Add Gmail button (`lib/mail/gmail.ts`, provider layer `provider.ts`/`providers.ts`/`accounts.ts`). NOT DONE: threads, labels, send, 429 backoff | `gmail.test.ts` (9), `headers.test.ts` (3) against a fake Gmail; real Gmail untested |
| [~] | **E4b Other email (IMAP)** (added on request, for Bigpond/Telstra, Yahoo, iCloud…): read-only Inbox over TLS in Rust (`imap_core.rs`), provider presets, password in the secure store, read-state and delete detection | Rust: 10 standalone tests (planning, dates, parsing); `imap.test.ts` (8) with a fake native layer; NOT verified against a real server |
| [~] | **E5 Graph adapter** (Outlook): DONE: read-only inbox delta sync, list headers via `$batch`, message text. NOT DONE: reply/send (needs Mail.Send) | `graph.test.ts` (5) against a fake Graph: paging, delta resume, deletions, expired bookmark, header failure |
| [x] | **E6 Mail cache** (IndexedDB): metadata always, text optional, size cap with oldest-first eviction, per-account purge | `cache.test.ts` (6) with fake IndexedDB |
| [~] | **E7 Email page**: DONE: folders, message listbox (keyboard j/k/arrows/Home/End), reader with plain text, "why it is here", responsive. NOT DONE: HTML rendering/sanitising (text only for now), axe-core run, "Move to…" | Playwright screenshots at 1280 px and 412 px (done); axe-core not yet run |
| [ ] | **E8 Thread context + summary**: `thread.ts` strip/redact/budget, confirm-before-first-send, summary cache | Unit tests: quotes/signatures stripped, codes/cards redacted, budget keeps newest 3, deadlines match `parseWhen`; confirm dialog shows exact payload |
| [~] | **E9 Sorting**: DONE: `classify.ts` buckets and importance; **your own rules** (sender/domain + subject keywords, any/all; actions important / always notify / mute / send to Bills), one-click sender rules and "just this email" overrides from the reader, a rules editor in Settings with a live match count, rule suggestions after 3 manual changes. NOT DONE: folders and drag-and-drop | `rules.test.ts` (12), `classify.test.ts` (17), `engine.test.ts` (rule/override cases) |
| [ ] | **E10 AI drafts + voice**: Claude and Gemini cards, tones, `[CHECK:]` blocking, dictation into instruction/draft | Fake-provider tests (parallel, cancel, error on one side); test that only the Send button reaches a send API; manual dictation (Picovoice in the app, Web Speech in browser mode) |
| [ ] | **E11 Send/reply** via Gmail and Graph | Fake-API tests for threading headers; manual: reply to a real thread from each account |
| [ ] | **E12 Calendar and task actions + automatic hint** | Unit tests: event/task preview from sample emails, hint appears only for date+time+event word; conflict warning shown; nothing created without confirm |
| [~] | **E13 Polling and notifications**: DONE: 1-15 min polling, on open and on focus, desktop alert for new important mail (never the first-sync backlog), unread menu badge, daily summary, Home "Important mail" card, "what counts as important" and alert settings. NOT DONE: backoff on 429 | `engine.test.ts` (17) incl. alerts, no alerts for junk/subscriptions/old mail, summary once a day; real notification on real mail untested |
| [x] | **E15 Bills** (added on request): Bills tab (unpaid/paid), amount and due date read from the email (preview and body), overdue/due-soon labels, **Mark as paid** / undo (kept locally), Add to Calendar (all-day event), Add as task, Not a bill, reminders N days before due (once per bill) | `bills.test.ts` (10), `engine.test.ts` (bills: parse from body, sort by due date, paid survives resync, calendar/task links, reminders once, off switch); screenshots at 1280 px and 412 px |
| [ ] | **E14 Real-account verification** (Gmail and Outlook/Hotmail): connect, read, summarise, draft, send, reconnect after token loss | Manual checklist in the PR; then mock screenshots (see below) |

Backlog, not voted: IMAP/SMTP (needs native Rust), push notifications (needs a server), Whisper dictation, Cyberpunk theme, phone access to mail, LLM-refined sorting.

---

## Email: HTML view + calm colour (from the two voting cards, Nov 2026)
- Done: emails open as HTML in a sandboxed frame (`lib/mail/html.ts`, `components/mail/RichBody.tsx`); Gmail and Outlook only, IMAP stays plain text (needs `imap_core.rs` to return the HTML part: not done). Rich / Plain toggle; setting for pictures (Always show = the owner's choice, Trusted senders, Blocked) with a Show pictures bar and "Always show for <sender>"; links open via `openUrl`; HTML cached on this device only, same rule as text (`MailMessage.html`, `""` = no HTML version).
- Done: calm colour by type (layout A from the vote): `--k-*` tokens per theme, coloured folder tabs, type label on rows, pill in the reader. Votes: A "Love it", C and E not chosen, F "No", calm over bold.
- Fixed after v0.3.3 (reported by the owner, "ResizeObserver loop" banner): an email with `min-height:100vh` made the frame and the message chase each other. The cleaner now drops vh/vmin/vmax lengths, the frame is sized from the body on the next frame and capped, and the global error banner ignores that browser notice. Reproduced and re-checked in the real app. Ships as 0.3.4 once the owner says so.
- Not done / unverified: real Gmail and Outlook HTML (only tested with seeded mail and unit tests), the phone layout on a real device, IMAP HTML, What's new entry (add at release), the high-contrast theme's AAA (type colours measured at 7:1 or more on its black, pill tints not measured). Type colours measured: 4.5:1 or more on all light surfaces, 5.7:1 or more on the dark ones.

## Weather: humidity per day (Nov 2026, ships as 0.3.5)
- Done: average daily humidity (from Open-Meteo's hourly `relative_humidity_2m`) shown next to the temperature in the month cells, the week/day column headers, the Home forecast strip and today line, the day panel and the assistant's weather reply. Phone sizes stack it under the temperature. Checked in the real app with a synthetic forecast (the sandbox can't reach Open-Meteo): not seen with the live service.

## 0d. Calendar toolbar: Sync Google + Add iCal (voted Option A 2026-12-02; design in `SPEC.md`)

Phase 1 done 2026-12-02. **Voted Option A (2026-12-02); built 2026-12-02, not yet released.** Card: `docs/voting-cards/calendar-sync.{html,md}`. Audit: two-way Google sync with `syncToken` already exists (`googleSync.ts`); only the toolbar button is missing. `.ics` import exists but skips RRULE/TZID; no URL feeds.
- [x] 1 Option A: Sync Google button + token to secure store + ical.js parser + .ics upload + live iCal URL feeds (recommended)
- Follow-up card (6 votes: storage, redirect, look, feed edits, feed colour, PR): `VOTING_CARD.html`, `.claude/VOTING_CARD.md`; **voted all recommended (1A 2A 3A 4A 5A 6A)**; 4A read-only + "Hide this event" and 5A colour per link built, tests 635 passing; merge waits for your Windows test.
- [ ] 2 Option B: .ics file upload only

| | Stage (after vote) | Verification |
|---|---|---|
| [x] | G1 Sync Google toolbar button (`GoogleSyncButton.tsx`: "Sync Google 2 minutes ago", spinner, "stopped · retry" with the reason on hover; "Connect Google" when sync is off; hidden on the phone) | Playwright 1280/412 px light + Midnight (no errors, no sideways scroll). Real Google sync not run here |
| [x] | G2 Google refresh token → `secureStore` (`google.ts googleReady`: one-time move out of localStorage, deleted on disconnect) | `googleToken.test.ts` (2). NOT verified in the Windows app against the real Credential Manager |
| [x] | I1 `lib/ical.ts` (ical.js 2.2.1): VTIMEZONE + IANA + UTC + floating times, all-day, RRULE kept or expanded, EXDATE, RECURRENCE-ID, cancelled | `ical.test.ts` (13). Not yet run on real iCloud/Outlook/Google feeds |
| [x] | I2 `AddIcal.tsx` dialog: Upload (drop or choose, preview, clash tags, Import) and Subscribe (Check link → preview → Subscribe; your links with Refresh/Remove and errors) | Playwright 1280/412 px light + Midnight; Import added 3 events. Keyboard/Esc via shared `Modal`/`Seg` (not separately tested) |
| [x] | I3 `lib/icalFeeds.ts`: refresh on open + every 15 min when due (1/6/24 h), ETag 304, stable ids, removed UIDs tombstoned; never pushed to Google; links out of backups | `icalFeeds.test.ts` (9), `googleSync.test.ts` "never pushes…" |

## 0c. Finance module "Broke-Assistant" (vote pending; design in `SPEC.md`, rules in `.claude/rules/finance-engine.md`)

Phase 1 done. **Voted Option A (2026-11-27); Phase 2 in progress.** Card: `docs/voting-cards/finance-module.md`.
- [x] 1 Option A: SQLCipher AES-256 + OS Keychain + zero egress + cash flow calendar + subscription auditor + Obsidian Bento UI (recommended)
- [ ] 2 Option B: unencrypted local SQLite (no SQLCipher)

Open points in `SPEC.md` ("Conflicts to decide"): CSP would break existing services, `tauri-plugin-sql` + SQLCipher unverified, boundary "statement rows are never stored", mono font vs `--font-num`.

| | Stage (after vote) | Verification |
|---|---|---|
| [~] | F1 Vault: Rust `vault_core.rs` (SQLCipher raw key, zeroize), `vault.rs` commands, key in Credential Manager, Android stub. DONE: core logic. CI (PR #34, commit bce550d): Windows and Android `build` jobs compile and pass, with `OPENSSL_SRC_PERL` set to Strawberry Perl for the vendored OpenSSL and `tauri-plugin-http` pinned to ~2.8. NOT VERIFIED: the vault running in the installed Windows app (Credential Manager write, first-run create, reopen) | standalone `cargo test` (7 passing: round trip, file not plain SQLite, wrong/missing key leaves file alone, table whitelist, atomic import, erase) |
| [x] | F2 `cashflowEngine.ts` + weekend rule + low-balance flags | `cashflowEngine.test.ts` (shifts, month ends, overdraft, buffer edge) |
| [x] | F3 `subscriptionTracker.ts` (3 % hike, 3-day alerts, local notifications via `alerts.ts` when Finance is on) | `subscriptionTracker.test.ts` (1.03 boundary, year end) |
| [x] | **Auto-categorised statements**: each imported line is sorted into a type of spending (Groceries, Eating out, Transport, Bills, Subscriptions…) from its description, shown per month with needs/wants totals; change a shop's type and it is remembered (`categorise.ts`, stored on the vault row) | `categorise.test.ts` (7); not seen in the Windows app yet; keyword rules are Australian-leaning guesses |
| [x] | F4 `budgetCalculator.ts` (50/30/20, zero-based, rollover, pace) | `budgetCalculator.test.ts` (sums to income) |
| [~] | F5 `Finance.tsx` + `FinanceDashboard.tsx` + `FinanceMore.tsx`: accounts, bills/paydays, chart, low/overdraft days, subscriptions, envelopes with pace (50/30/20 and zero-based views), savings goals with monthly amount, statement import into the vault with sort-into-envelope (assigning recomputes the envelope's spent for this month; a typed "spent so far" is overwritten by the next assignment) (the calendar month overlay was removed). NOT DONE: transaction list/search, editing or splitting a sorted line | `statementImport.test.ts`, `budgetCalculator.test.ts` (goalPlan); Playwright 1280/412 px with a mocked vault (no scroll, no errors); real vault untested |
| [~] | F6 no-egress guard DONE (`noEgress.test.ts`). CSP NOT DONE: needs a Windows `tauri dev` run to list real hosts without breaking the app | Vitest guard; `tauri dev` on Windows |
| [~] | Statement import upgrade (vote 2026-11-30, `SPEC.md`): 1 column-based PDF table reader `pdfTable.ts` + 2 balance check `finance/statementCheck.ts` DONE (real 18-page Westpac report: 31 -> 353 lines, totals match). 4 own-transfer split, 5 found bills/paydays/subscriptions, 7 smarter categories DONE (same report: Other 100% -> 7%; income + own transfers = the bank's total deposits). 3 balance chart, 6 overseas fees, 8 rent/shared ledger, 9 month by month, 10 repeat-charge check DONE (real report: balance chain ends at the report's end balance). Overview tile on top of Finance (current balance from the newest statement line, monthly outgoings, due in 14 days, left after those, where it went; `finance/summary.ts`, `summary.test.ts`; "Use for the projection" copies the statement balance into the account on a press). All 10 voted items built; not yet seen on a real Windows vault | `pdfTable.test.ts`, `recurring.test.ts`, `insights.test.ts`, `categorise.test.ts`; Playwright 1280/412 px with a mocked vault (no errors, no sideways scroll) |

## 0b. Drive sync (approved vote; design in `docs/DRIVE_SYNC.md`)

Windows side and the shared engine first; Android joins next. Every stage also needs B1-B3 and B5.

| | Stage | Verification |
|---|---|---|
| [x] | **D1 Engine** (`driveSync.ts`): one file per device, pull only changed peer files, newest edit wins, deletes kept 180 days, defensive file parsing, consistency check that re-applies dropped records, per-peer "matches" status | `driveSync.test.ts` (14) with a fake Drive and two fake devices: merge, newest wins, delete propagates, no re-download/re-upload when unchanged, bad/malicious files skipped, repair, peer in-sync flag |
| [x] | **D2 Windows wiring** (`driveSyncApp.ts`): real Drive calls (Drive folder, drive.file), store adapter, sync on open/focus/interval/20 s after a change, one-click connect | `driveSyncApp.test.ts` (2) against the real store: peer event lands, newer local edit survives, no API key in the file |
| [x] | **D3 Freshness**: "Last synced" in Settings, "may be out of date" bar with Sync now, stale limit setting, sidebar Sync now also runs Drive | `freshness`/`ageLabel` tests; screenshots at 1280 px and 412 px |
| [~] | **D4 Android sign-in**: DONE: device-code flow (`googleDevice.ts`, Drive app folder permission only), refresh and revoked-sign-in handling, client ID/secret fields (device-only, kept out of backups), code dialog, sign out. NOT DONE: tried on a real phone and with real Google | `googleDevice.test.ts` (7): pending/slow_down/denied/expired/cancel/timeout, refresh, invalid_grant; screenshot at 412 px; manual on a phone |
| [~] | **D5 Android sync triggers**: DONE: on open, on return to front, on a timer while running, ~20 s after a change (same engine as Windows). NOT DONE: sync while the app is closed (native WorkManager, 15 min minimum) | Manual on a phone |
| [x] | **D7 In-app setup guides** (added on request, for non-technical users): step-by-step Google (PC / phone) and Outlook guides with buttons that open the exact pages, in the setup wizard and in Settings (Google, Drive sync, Outlook) | `setupGuides.test.ts` (12): every link is https on a known site, every button a step mentions exists in a real screen; screenshots at 1280 px and 412 px |
| [ ] | **D6 Real two-device check**: Windows + a second device (a second Windows profile works) on one Google account: edit on each, delete, offline then back; read the freshness bar | Manual checklist in the PR |

---

## 1. Implemented

### Date / calendar utilities (`src/lib/`)
| | Item | Verification |
|---|---|---|
| [x] | `recurrence.ts`: `occurrences`, `occurrencesInRange`, `occurrencesOnDay`; daily/weekly(byWeekday)/monthly/yearly, interval, until, count, exceptions, month-end skip | B1, B2; `npx vitest run src/lib/recurrence.test.ts` (4 tests) |
| [x] | `nlp.ts`: `parseWhen` (dates, times, durations, ranges), `parseRecurrence`, `cleanTitle`; original capitals kept | `npx vitest run src/lib/nlp.test.ts` (17 tests) |
| [x] | `birthdays.ts`: derived yearly `bday:` events, `calendarEvents()`, leap-day handling | `npx vitest run src/lib/birthdays.test.ts` (2) |
| [x] | `util.ts`: `localIso`, `fromYmd`, `ymd` (immutable, date-fns) | B1, B2 |
| [x] | `planner.ts`: `conflictsFor`, `conflictsForEvent`, `planWeek` | B1; manual: Tasks → Plan my week shows a plan |
| [x] | `reminders.ts`: `upcomingReminders`, `nextBirthday`, `dueNow` | B1; manual: Reminders page lists event/birthday/task items |

### API integrations (`src/lib/`)
| | Item | Verification |
|---|---|---|
| [x] | `weather.ts` (Open-Meteo forecast, geocoding) | B1; manual: Home shows weather after setting a suburb |
| [x] | `news.ts` (Google News RSS) / `sports.ts` (TheSportsDB) / `localEvents.ts` (Ticketmaster) | B1; manual: pages load in the Windows app |
| [x] | `google.ts`: loopback OAuth (desktop) + popup (web), Drive backup, Contacts birthdays; `googleSync.ts` Calendar two-way sync engine; `googleMap.ts` event mapping; `googleAuto.ts` automatic sync | B1; manual: Settings → Connect Google, Sync now |
| [x] | `email.ts`: Gmail, Outlook (Graph), `.ics`/pasted-email extraction, conflict detection | B1; manual: Import dialog lists candidates with conflict tags |
| [x] | `shopping.ts`: OSM store search, Claude price compare, JSON-LD price extraction, trends | `npx vitest run src/lib/shopping.test.ts` (7) |
| [x] | `sync.ts` + `server/sync-server.mjs`: LWW relay, offline queue, force sync, heartbeat, shared prefs, RSVP pages | `node --check server/sync-server.mjs`; manual: two devices, change appears on the other |
| [~] | Android in-app update: `scripts/android/ApkInstaller.kt` (download, SHA-256, package check, Android installer) wired by `scripts/android-installer.mjs` + `REQUEST_INSTALL_PACKAGES`; JS side in `updates.ts` (`apkState`). NOT VERIFIED on a real phone (permission screen, install prompt, signing-key match, R8 keep) | `npx vitest run src/lib/updates.test.ts` (6); CI Android job compiles the Kotlin |
| [x] | `updates.ts`: Tauri updater (Windows) / GitHub Releases (Android) | `npx vitest run src/lib/updates.test.ts` (1) |
| [x] | `assistant.ts` / `actions.ts`: local intent parser + Claude tool use | nlp tests (routing cases in `nlp.test.ts`) |
| [x] | Assistant chat: "annual leave from 19 Dec to 3 Jan" adds ONE multi-day all-day event (timed spans stay one per day); rename "those days"; "delete all X"; clean-up commands ("remove the duplicate annual leave events", "make annual leave one event" joins single days, "remove all non-birthday and sporting events for December"); "undo the last N actions" (`journal.ts`, in-memory, records only). Old leftover sentence-titled events are removed by clean-up | `assistantRange.test.ts`; not checked in the running app or in Claude/Gemini mode |

### UI components
| | Item | Verification |
|---|---|---|
| [x] | Calendar: day / week / month / year, own-scroll time grid opening at the current time | B1; manual: Day view shows the red now-line without scrolling |
| [x] | `EventEditor`, `InvitePanel` (RSVP), `DayPanel`, `MiniCalendar`, `BirthdaySync` | B1; manual flows in README |
| [x] | Tasks board, Notes, Shopping, Contacts, Reminders, News, Sports, Settings (search), Wizard (skippable) | B1, B3 |
| [x] | "What's new" window after an update (Windows): `lib/whatsNew.ts` entries, `components/WhatsNew.tsx`; Settings → Updates → What's new reopens it; new installs skip it | `npx vitest run src/lib/whatsNew.test.ts` (5); manual: lower `settings.updates.lastSeenVersion`, restart, window shows once |
| [x] | Errors: `ErrorBoundary`, `ErrorAlert`, Diagnostics, auto-fix (`autofix.ts`); Rust crash dialog, WebView2 repair, browser mode | B1, B4; manual: corrupt localStorage → restored from snapshot |

---

## 2. Active work

| | Item | Verification |
|---|---|---|
| [x] | **Google Calendar sync: reliable, one-click, automatic.** Incremental sync (sync token; full resync if Google drops it); deletions in Google removed here; deleted/moved single occurrences ↔ `EXDATE` and exceptions; no echo of pulled events; one failed event no longer stops the rest; duplicate copies merged safely; **Sync with Google Calendar** button (sign in + enable + sync); auto sync on open, on focus and every 5/15/30/60 min | `npx vitest run src/lib/googleSync.test.ts` (11, against a fake in-memory Google) and `googleMap.test.ts` (9); B1–B3, B5 |
| [ ] | **Google sync: attendees.** Invite guests aren't sent to / read from Google events | Unit test for mapping `attendees[]` ↔ Google `attendees`; B1, B2 |
| [ ] | **Real-account verification** of Google Calendar sync (create, edit, delete on both sides; delete one occurrence of a repeating event; run **Sync with Google Calendar** twice: no duplicates, second run "0 in, 0 out") | Manual checklist in PR |
| [x] | **Harness setup**: `.claude/settings.json` (deny `.env`, `.env.local`, `*.key`, `*.jks`, `client_secret*.json`; Prettier PostToolUse hook; `tsc` Stop hook), `.prettierrc.json`, `.claude/rules/calendar-ui.md`, `.claude/skills/calendar-api/SKILL.md` | `jq -e . .claude/settings.json`; `npx prettier --check "src/**/*.{ts,tsx}"`; Stop hook exits 2 on a type error |

---

## 3. Backlog

### Date picker and time grid keyboard accessibility
| | Item | Verification |
|---|---|---|
| [ ] | Month cells, time-grid columns, day headers, `.pill` and `.ev` items are clickable `<div>`s (`pages/Calendar.tsx`): make them `<button>`s or add `role="gridcell"` + `tabIndex` + Enter/Space handlers | Playwright: Tab reaches each event; Enter opens the editor; no `div[onClick]` without `role` (grep check in CI) |
| [ ] | Arrow-key grid navigation in `MiniCalendar` and month view (roving `tabIndex`; ←/→ day, ↑/↓ week, PgUp/PgDn month, Home/End week) | Playwright keyboard test asserts focused date after each key |
| [ ] | Time-slot creation by keyboard (focusable slots, Enter creates event at that time) | Playwright: focus 14:00 slot, Enter, editor shows 2:00 PM |
| [ ] | Visible focus ring on every interactive calendar element (`:focus-visible` uses `--accent`, 2px) | Screenshot check in both themes |

### ARIA / screen readers
| | Item | Verification |
|---|---|---|
| [ ] | Month view `role="grid"` with `aria-label="November 2026"`; cells labelled "Tuesday 10 November, 2 events" | axe-core (Playwright) on Calendar: 0 serious/critical violations |
| [ ] | Events announce title, time, location (`aria-label` on `.ev`/`.pill`) | axe + manual NVDA/TalkBack pass |
| [ ] | Live region for toasts and assistant replies (`role="status"` present on toast; add `aria-live="polite"` to chat) | axe; DOM assertion in test |
| [ ] | Icon-only buttons all have `aria-label` | grep check: `btn.*icon` without `aria-label` returns nothing |

### OAuth token handling
| | Item | Verification |
|---|---|---|
| [ ] | Move Google refresh token out of `localStorage` (`google.ts` `REFRESH_KEY`) into OS secure storage (Windows Credential Manager via a Tauri command / keyring crate) | Rust unit test for store/read/delete; token absent from `localStorage` after connect |
| [ ] | Outlook: loopback OAuth in the installed app (currently popup only) | Manual: Outlook scan works in the Windows build |
| [ ] | Handle revoked/expired refresh tokens (invalid_grant → clear token, show "Reconnect Google") | Unit test mocking token endpoint 400 `invalid_grant` |
| [ ] | Never log tokens; redact in `errors.ts` reports | Unit test: `reportUrl()` output contains no `ya29.`/`Bearer` |

### Notification triggers
| | Item | Verification |
|---|---|---|
| [ ] | Reminders fire only while the app is open (30 s poll in `App.tsx` → `dueNow`). Schedule OS notifications ahead of time (Tauri notification `schedule` on Android; tray process on Windows) | Android: reminder fires with the app closed; unit test for the scheduling plan built from `upcomingReminders` |
| [ ] | Reschedule on change (event edited/deleted, reminder settings toggled, synced change) | Unit test: editing an event replaces its scheduled notification |
| [ ] | Actionable notifications: Snooze / Done / Open | Manual on Android and Windows |
| [ ] | Missed-while-off digest on next launch | Unit test for `dueNow` with a 6 h window |

---

## 4. Definition of done (every item)
1. B1–B3 and B5 pass locally; B4 if Rust or CI changed.
2. New logic has unit tests next to it (`src/lib/*.test.ts`); count in this file updated.
3. UI change checked in `npm run dev` at desktop and 412 px width, light and dark.
4. Item ticked here and README updated if user-visible.
5. After a feature is published to the repo, show the user mock screenshots of it (desktop and phone width).

## Updates, full screen and Sports calendar (v0.2.0)

| | Item | Verification |
|---|---|---|
| [x] | **Auto-install updates (Windows, no key needed)**: `chooseDownload` picks the installer + GitHub's SHA-256; Rust `self_update.rs` downloads, checks, runs `/P /UPDATE /R`, exits; installs at launch only, later checks prompt. `scripts/setup-updates.mjs` makes the signed-update key | `updates.test.ts` (3 new), Rust `self_update_core.rs` 3 standalone tests; real update untested until the next release after this one |
| [x] | **Full screen**: top-bar button and F11, Esc leaves (title bar hidden natively) | manual on Windows |
| [x] | **Opens on Home**; Sports menu collapsed by default | manual |
| [x] | **Sports: upcoming games** calendar (week/month), list view, team filter, day detail + Add to calendar (`lib/fixtures.ts`, `SportsUpcoming.tsx`) | `fixtures.test.ts` (5); screenshots |
| [x] | **Full screen reworked**: borderless window sized to the monitor (optionally leaving the taskbar), instead of the system full screen mode that misplaced the mouse on a rotated display; Esc/F11 leave, a toast says so | manual on Windows (rotated display); not verifiable here |
| [x] | **Drag to reorder the left menu** (+ Alt+Up/Down); `lib/order.ts` | `order.test.ts` (3); browser drag test; screenshots |
| [x] | **Sports fixtures hidden from Tasks** (`taskBoardEvents`) | `taskBoard.test.ts` |
| [x] | **Sports auto-fill calendar**: games of followed teams are added (id `sports:<gameId>`, no duplicates, moved games updated, deleted ones stay deleted) on app open, window focus, every 30 min and after a Drive sync; Sports-page switch "Add games to my main calendar" (`pages.sports.autoCalendar`, default on) (`lib/sportsCalendar.ts`) | `sportsCalendar.test.ts` (5) |
| [x] | **Keyboard shortcuts**: F toggles full screen; 1-9 and 0 open the matching left-menu item (numbers shown beside each item, follow your order); ignored while typing or in a dialog | `shortcuts.test.ts` (3); browser key test; screenshot |
| [x] | **Email folders (in-app)**: right-click menu, "Create rule + new folder", move by hand, rules can file into a folder, folder chips, Settings folder manager; mailbox never changed | `rules.test.ts` (4), `classify.test.ts` (3); screenshots (menu, dialog, folder view) |
| [x] | **IMAP connection guide**: error → plain-English steps and links; tries alternate servers; raw text under "Technical detail" | `imapHelp.test.ts` (5); screenshot |
| [~] | **Reply, forward, new email, send** (Outlook Graph `reply/replyAll/forward/sendMail`, Gmail `messages.send`, SMTP in Rust `smtp_core.rs`), outbox with Undo and Send later (IndexedDB), check before sending, attachments, templates and signatures, customisable right-click menu | `compose.test.ts` (12), `rfc822.test.ts` (4), `send.test.ts` (9), `outbox.test.ts` (4), `menu.test.ts` (5); Rust SMTP 3 standalone tests; browser run-through (menu, AI draft, `[CHECK:]` blocks Send, undo). NOT verified against real Outlook/Gmail/SMTP servers; no Sent copy for IMAP; no Drive attachments (drive.file can't see your Drive) |
| [~] | **AI drafts (Claude, Gemini), smart replies, thread summary** with local redaction (`thread.ts`), exact-payload confirmation, `[CHECK:]` blocking | `ai.test.ts` (10) with fake HTTP; real keys untested |
| [x] | **Snooze, follow-up reminders, email to event/task** (local) | `followups.test.ts`, `ai.test.ts` (dates) |
| [x] | **WebView2 check** no longer calls a working install damaged; the web view's own right-click menu is hidden in the Windows app | Rust standalone test |
| [x] | **Subscriptions page**: statement parser (CSV/OFX/QIF/PDF text, PDF read on-device via pdfjs; `parsePdfLines` heuristic, untested on real bank PDFs), recurring-charge detection, categories, totals, price changes, cancel guides, charged-after-cancel warning | `bankStatement.test.ts` (8), `subscriptions.test.ts` (11); screenshots; real bank exports untested beyond the formats handled |
| [x] | **Unsubscribe** (List-Unsubscribe https page, or a mailto draft you send) in the right-click menu and reader | `unsubscribe.test.ts` (3) |
| [x] | **Mail alert sound toggle (off by default)** and quick Not important / Mute sender / type on Home | `quick.test.ts` (2); the Windows toast sound itself is untested here |
| [x] | **Shopping History tab** | `shoppingHistory.test.ts` (4) |
| [x] | **Email layout**: tabs on top (default) or Classic, avatars, date groups, search | `mailUi.test.ts` (4); screenshots |
| [x] | **Email contacts + tab order**: a Contacts tab (mail from addresses saved in Contacts); drag Email tabs (or Alt+Left/Right) to reorder, saved in `settings.mail.tabOrder`; composer suggests Contacts as you type in To and offers "Save … to Contacts" for unknown recipients (explicit press) | `tabs.test.ts` (2), `tsc`, `build`, Prettier. NOT verified in the running app (no drag test, no screenshots) |
| [x] | **Mail sync completeness and progress**: Outlook delta paging no longer stops at 2,000 messages (it never got its bookmark, so big inboxes restarted every sync and could miss newer mail), Gmail first sync no longer stops at 300; the Email page shows a progress bar with counts (and a percentage where the total is known) while syncing, then the last result and time (green or red dot) | `graph.test.ts` (6, incl. 3,000-message inbox with progress), `gmail.test.ts`; screenshots at 1280 px and 412 px with mocked sync state. NOT verified against a real 2,000+ message Hotmail inbox. First sync after updating is slower (full 30 days) |
| [x] | **Assistant with Gemini** (function calling through the same tools) | `geminiSchema.test.ts` (3), `geminiAssistant.test.ts` (3) with a fake HTTP; real key untested |
| [x] | **Guardrails**: `.p12` deny rules, CLAUDE.md hard boundaries, `.claude/skills/release`, `.claude/rules/rust.md` | files on disk |
| [x] | **Home Tasks card is a 7-day view**: overdue group first, then Today, Tomorrow and each weekday to day 7 (empty days say "Nothing due"), undated tasks last; ticking a task completes it. Customise label is "Tasks, next 7 days" | `tsc`, build; Playwright mock screenshots at 1280 px and 412 px (light theme only; dark not checked) |
| [~] | **Home Headlines card** shows "Loading headlines…", the real error text and a Try again button, instead of always blaming browser CORS. NOT DONE: the underlying fetch failure on the user's device is undiagnosed (the sandbox has no internet, so real headlines were never seen) | Playwright screenshot of the error state only; needs a run in the Windows/Android app |

## UI/UX redesign ("unslop") upgrade

| [x] | **Phase 1: audit, SPEC §10, voting card**: VOTED Option A (Material Glass HUD + Bento) | Open the card; reply 1, 2, 3 or a tweak; chosen option is ticked here and in SPEC §10 |
| [x] | **Phase 2 (Glass theme, voted A)**: new dark Glass theme (picker, assistant, AA-tested); glass cards/bars with blur, glow on today and quick add, Space Grotesk numerals and Outfit headings, zero transitions, `--sp-1..5` spacing, 2 px icon stroke, bento Home/Tasks spacing (dense grid, 16 px gaps); top bar with date, sync pill and 1-tap + (new event next hour); **month grid keyboard + ARIA** (grid/row/gridcell, roving focus, arrows, Home/End, PgUp/PgDn, Enter selects; the global arrow shortcut skips the grid); rule file updated; `outputStyle: concise` (`.claude/output-styles/concise.md`) and Stop hook now runs `npm run build` (first 50 lines on failure); What's new 0.3.7 | `themes.test.ts` (73), full `npm test` (431), `tsc`, `build`, Prettier; Playwright at 1280 px and 412 px (Home, Calendar week and month, Tasks); keyboard walk of the month grid and the + exercised. NOT DONE: Windows tray drawer (Rust, can't be built or checked here), light-theme versions of the glass look, other pages (Email, Notes, Shopping) only get the glass surfaces, no bespoke bento; the sync pill shows relay/Drive status only (no Yjs/P2P) |

---

## 20-theme suite (Windows): built 2026-11-27, awaiting your look
- Voted 1, 2, 4, 5, 7, 9, 10, 11, 12, 13, 15, 16, 19, 20. Built 11 new themes (tokyo, solarized, synthwave, editorial, neumorphic, rosegold, pastel, crimson, deepspace, sunset, arcade); Glass, Nord and High contrast already existed (High contrast got 3px borders).
- Top-bar Theme button opens the picker modal (`ThemeSwitcher.tsx`). New themes switch with no transition. What's new 0.3.9.
- Accent tweaks so the contrast tests pass: Pastel #a855f7 (voted #C084FC was 2.5:1 against the page), Neumorphic #4a66ee, Deep Space #6064f0. Second accents (lavender, cyan, violet…) are not used: one accent per theme.
- Not built: 3 OLED (stays blue), 6, 8, 14, 17, 18. Not verified: WebView2 (Chromium only), narrow phone width, every page in every theme (home page checked in all 11 + High contrast).

## Notion Minimal, Linear Dark, Warm Editorial themes (2026-12-14): built, not yet released
- Three themes added to the existing picker (Settings and top-bar Theme button), assistant `set_theme`, and `THEME_ACCENTS`; persisted in `settings.theme` like every theme; switch live, no reload (checked in Playwright at 1280 px).
- Linear Dark: JetBrains Mono numerals, cyan accent. Warm Editorial: Instrument Serif/Merriweather headlines, mono numerals, coral accent. Fonts added to the `index.html` link. One accent per theme: indigo and emerald from the brief are not used as accents (emerald is the `--ok` colour).
- Tests: `themes.test.ts` (AA contrast for all three). Not verified: WebView2, phone width, every page in the new themes. What's new entry: add at release.

## Fonts (2026-11-27): one family everywhere + Font setting, not yet released
- `Settings.font` (`lib/fonts.ts`): plex (default), inter, outfit, atkinson, system, theme. App.tsx sets `--font-ui/--font-display/--font-num` on the root; "theme" removes the override. Tiles with live previews in the theme picker (Settings, and the top-bar Theme button).
- Dates, times, counts and scores moved from `--font-mono` to `--font-num` (UI family + tabular figures). Real code (`.input.mono`, `pre.mono`, `.mono.code`) stays monospace.
- Side effect: with the default font, Arcade's pixel headings and Glass/Tokyo's Outfit are overridden; "Match theme" restores them.
- Not verified: WebView2, fonts offline (Google Fonts link, falls back to system fonts), every page at phone width.

## Single top row (0.3.24)
- The old second bar is gone on wide screens: pages and tools (`tool:*`: command, assistant, date, updates, theme, import, full screen, feedback, +, gap) are one list in `settings.barOrder`, built by `lib/topBar.ts` `barItems`. Drag any item, or Alt+Up/Down. Pages keep `settings.sidebar` in step (number shortcuts, Settings editor).
- "Hey Planner" bar starts as a search button; opens on click or Ctrl+K, shrinks back when empty and unfocused.
- Check for updates is an icon (Tauri only) with a toast result; sync pill moved to the Settings header; Home update button removed.
- Phone width: pages stay in the bottom bar, tools sit in a bar on top (same order).
- Verified: `tsc`, `npm test`, build, Playwright at 1280 px and 412 px, drag via synthetic events. Not verified: real mouse drag in WebView2, the update icon inside the Windows app (hidden in the browser).

## Visual redesign pass (v0.3.25)
Done: Home, Tasks, Email, Calendar, Notes, Settings, Shopping, Contacts, Reminders, News, Sports, Finance, Subscriptions, Wizard, pop-ups (Modal focus trap + phone bottom sheet), Assistant panel, top row and toasts. New themes added earlier in this PR. Mock screenshots: `docs/mockups/index.html`.
Not checked: every theme at every page, keyboard walk-through of all modals.

## Desk diary polish (voted direction A + all layout changes, 2026-12-09; card in `docs/voting-cards/unslop/`)
Done: labelled left sidebar on wide screens (pages on top, tools in a group at the bottom, phone keeps the bottom bar); Home title is the date; stat cards gone; "Next up" card with Join meeting when the event has a link; day strip in "Today & tomorrow"; clock card hidden by default for new installs; Calendar "Connect" menu (Google, iCal, birthdays, email scan), sentence-case day names, week number; theme picker shows 8 curated themes with "Show all".
Other pages (pass 2): small uppercase headings are now sentence case everywhere, task priority shows on the tick circle (no side bars), alerts use a full tint border, Reminders keeps Done and Snooze 1h with the rest in a menu, the name field now shows under the app name in the menu.
Email: three panes (folder rail, list, reader), no side bars on unread or selected rows. Settings: section list matches the app menu, one 760 px column.
Remaining pages: serif titles (Fraunces) with the standard font, no side bars on notes or the news lead. Shopping, News, Sports, Contacts, Subscriptions keep their layouts (they were already clean).
Not done: per-calendar event colours, real Windows WebView2 check. Store packaging dropped (not releasing to a store).
Verified: `tsc`, `npm test`, Prettier, build, Playwright at 1280 px and 412 px (light and dark).

Left menu resize (v0.3.27): drag the edge to set the width (200-360 px); narrower than ~150 px collapses to a 64 px icon rail. Width saved per device (`settings.sideWidth`). Not checked: phone width, real Windows app.

## Basketball fixtures from Gamz (gamzapp.com)

| [x] | `lib/gamz.ts`: Settings → Sports → "Basketball fixtures (Gamz)" switch + fixture link + team name. The site has no API or .ics, so the round pages are read as HTML (current round, the one before, all later); your team's games become read-only calendar events (`gamz:<matchId>`) with court + venue as location, 60 min long; the court disappears from the site once a game is played so a known one is kept; finished games are only updated (result in notes), never added; moved/cancelled future games are removed; deleted ones stay deleted. Runs on open and every 3 h while on | `gamz.test.ts` (13, on real page snippets). Not yet seen in the Windows app; the 60 min length is a guess (the site shows no end time) |


## Repo governance docs audit (2026-12-14)
- [x] CLAUDE.md (under 200 lines), SPEC.md, FEATURE_PROGRESS.md, `.claude/settings.json` (concise style, deny list, Stop hook = `npm run build`), `.claude/rules/*.md` (all with `paths:`) already existed and match the code; added a "Surgical guardrails" section to CLAUDE.md.
- Verified: `npx tsc --noEmit` clean, `npm test` 682/682 (74 files), `npm run build` ok.

## Android parity pass (2026-12-14): built, not released
- Finance hidden on Android (`hiddenPages()` in `lib/platform.ts`, applied in `barItems`, the menu, number keys and the page switch); Subscriptions stays. Theme, accent and font were already per device (not in `SHARED_KEYS`); a test now locks that and that no finance data enters the Drive sync file.
- "Due today" group at the top of Reminders and a daily "due today" notification (`lib/dailyDigest.ts`, `settings.digest`, per device, default 10:00-14:00 local). Windows sends it when the app is open inside the window. Android also schedules the next 7 days with the OS (`@tauri-apps/plugin-notification` `Schedule.at`, inexact so no exact-alarm permission), refreshed every 15 min while the app runs.
- Tests: `dailyDigest.test.ts` (4), `topBar.test.ts`, `driveSyncApp.test.ts`. Playwright at 412 px with an Android user agent: nav has no Finance, theme sheet and Reminders render.
- NOT VERIFIED: scheduled notifications on a real Android device (permission prompt, delivery with the app closed), Drive sync PC<->phone with real Google.

- Received attachments (Outlook Graph + Gmail): listed under the message with name and size, saved on press (`Attachments.tsx`, `saveBytes`). Fetched on demand, never cached or synced. IMAP not done (needs Rust MIME parsing in `imap_core.rs`). Inline `cid:` pictures not shown yet.

## 14-style visual engine (Windows): Phase 1 done 2026-12-18, awaiting vote
- Done: audit, `.claude/rules/ui-hud.md` (taste → unslop → impeccable), `theme-engine.md` note, `settings.json` (`model: opusplan`, `.next` deny), SPEC.md section. Subagents already `haiku`; Stop hook already builds and tests.
- Not done: all 14 themes, picker grouping, tests. Phase 2 starts after the vote in SPEC.md.
- Phase 2 (option B, voted 2026-12-18): 10 new themes built as token blocks + small style rules: artdeco, solarpunk, her, pulsememphis, pulseisotype (dark); spaceage, isotype, bento, corpmemphis, swiss (light). Skipped as duplicates: Tokyo, Nordic Slate, Dark Industrial, Neo-Brutalist. Picker group "Other"; assistant `set_theme` enum; 0 ms switching; Pulse themes pulse the today cell only when motion is allowed. Checks: `themes.test.ts` (193), full `npm test` (750), tsc, Prettier; 6 themes screenshot-checked on the setup screen only.
- NOT DONE: Isotype pictogram arrays, Bento variable-span layout, Pulse live gauges (components, not tokens); full-app screenshots at 412 px; What's new entry (add at release); fonts (Outfit/Inter only; no Space Grotesk/JetBrains per-theme pairing).
- Layout pieces (2026-12-18): `Pictogram.tsx` + `lib/pictogram.ts` (Isotype/Pulse Isotype Home marks, `pictogram.test.ts`), Bento Home spans in CSS, Pulse pulse on today cell and last mark (motion-safe). Checked with Playwright at 1280/412 px on empty data only. What's new 0.3.40. Live gauges not built.

## Finance overhaul: manual bill warnings (Windows): Phase 1 done 2026-12-20, voted A, Phase 2 built 2026-12-20
- Phase 2 (all 10 stages): `paymentClassifier`, calendar badges in the Month view (`ManualBillCalendarOverlay`), `payCalculator`, `billCountdown` + `BillCountdownHUD`, `emailBillScanner` + `mail/billsToFinance.ts`, `taxVault`, `priceHikeAlerts`, `subscriptionEngine` + `SubscriptionGrid` (simple-icons, letter tile for brands the package dropped), `merchantAnalytics` + `SpendingBreakdown`. Bill form has a "How you pay it" field. Tests: 802 pass; Playwright 1280/412 px with a mocked vault, no errors. NOT DONE: badges in Day/Week views, What's new entry (add at release), real Windows vault untested, statement-line method guess not yet wired into the importer.
- Phase 1 done: audit, `SPEC.md` section, `.claude/rules/email-scanner.md`. `ui-hud.md`, `finance-engine.md`, permission denies, haiku subagents, `opusplan` and the Stop hook already existed. Skills already available; none installed.
- Not done: all 10 modules. Phase 2 starts after the vote in `SPEC.md`.


## Code audit fixes (0.3.42)
- Fixed: modal focus jumps, setup wizard closing, date/range parsing, delete-by-date, snooze re-alert, DST all-day spill, iCal re-subscribe, sync room change, sync-server crash, Outlook delta blanking, PDF amounts, subscription totals, weekend bills, mail privacy (subject redacted), stuck outbox. `npm audit fix` (vite, ws, dompurify).
- Open: Google Calendar push watermark is taken at the end of a run, so an edit made during a sync can be missed; 29 Feb birthdays show only in leap years on the calendar but 1 Mar in Reminders.

## Whole-app audit and upgrade (2026-12-23, v0.3.44)
- Fixed: Google Calendar sync missing edits made mid-run and losing skipped dates when several occurrences were deleted; 29 Feb birthdays; long-running daily/weekly series; `.ics` backslash escaping; CSV formula text; restore of damaged backup records; relay crash and damaged-file cases.
- Touch screens: 44 px targets. Added `ARCHITECTURE.md`, `.claude/rules/sync.md`, `upgrade.test.ts`.
- Open: no Content-Security-Policy in `tauri.conf.json` (needs testing in the real Windows app); large voice-engine chunks; WebView2 not checked.

## Repo skills and performance pass (2026-12-25, v0.3.46)
- Added `.claude/skills/react-performance` (Vercel rules, MIT, client-side subset) and `.claude/skills/tauri-architecture` (Apache-2.0). Both read in full; no scripts.
- Less-used pages load on first visit (main bundle 1,134 kB to 888 kB); toasts no longer redraw the app; long mail lists skip off-screen rows; mail right-click menu keeps keyboard focus; window resize listener cleanup.
- Not checked: real Windows or Android app. Not done: Content-Security-Policy (needs a real install to test).
- Added `.claude/skills/sharp-edges` (Trail of Bits, CC BY-SA 4.0) and path-scoped `.claude/rules/{performance,security}.md`. Fixed with it: synced or restored changes can no longer write outside the record collections.

## Repo skills, second pass (2026-12-26)
- Added `.claude/skills/{diagnosing-bugs,tdd}` (mattpocock/skills, MIT) and `webapp-testing` (anthropics/skills, Apache-2.0), read in full.
- Left out: vercel-labs/skills (`find-skills` installs more third-party skills), agent-browser (needs its own CLI; Playwright is already here), and skills for Next.js, React Native, Vercel deploys or documents.

## Second audit pass (2026-12-26)
- No circular imports found (runtime imports, regex scan); `npm audit` reports 0 vulnerabilities; governance files from the first pass are in place.
- Removed unused exports and the unused sync command-result handler list. Added `src/lib/inviteMail.test.ts` (invites, .ics/mail extraction, auto-fix storage pruning).

## Superpowers, Frontend Design, Context7 (2026-12-27)
- Added 13 Superpowers skills (obra/superpowers 522986d, MIT) and `frontend-design` (anthropics/skills 719bc4d) under `.claude/skills/`; Context7 remote server in `.mcp.json`.
- Vendored, not plugins: plugins named in repo settings are not installed in cloud sessions.
- Left out: `using-superpowers`, `diagnosing-superpowers` (plugin self-management) and the brainstorming browser scripts (load a remote image).

## Overhaul pass: search, undo, next free time (2026-12-30)
- Added: search everything, Undo after delete, "Move to <time>" on overlaps, optional Obsidian theme. Bigger touch areas for task circles, home agenda rows and news topic tabs. The assistant button now shows a mic (search owns the magnifier). Google sync now re-confirms an event whose delete was undone.
- Checked in the browser build: every page except Finance at 1280 and 412 px.
- NOT VERIFIED: real Windows or Android app, real Google sync of an undone delete. No What's new entry yet (add at release).
