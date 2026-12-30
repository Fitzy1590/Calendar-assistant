# Email module: technical spec

Status: approved feature set (your vote), not yet built. Stages and checks: `FEATURE_PROGRESS.md` §0 Email. Windows first.
Follows the repo's real layout (npm, `src/lib/`, `src/pages/`), not `pnpm`/`src/adapters/`/`src/views/`.

## 0. Decisions from the vote

| Area | Decision |
|---|---|
| Providers | Gmail API + Microsoft Graph (Outlook/Hotmail). **Outlook built first** (your choice); Gmail next. **No IMAP/SMTP** in v1 (needs native Rust; revisit later). |
| New mail | Polling every 1-5 min (`settings.mail.pollMins`, default 3). No push. |
| Thread scan | Summarise the whole thread; trim/redact on device first; **ask before the first send** of each thread to an AI. |
| AI | "Ask Claude" and "Ask Gemini" side by side; tones Professional / Brief / Friendly / Assertive; **draft only, never auto-send**; voice dictation. |
| Sorting | Automatic buckets + your own rules + drag-and-drop. |
| Calendar | Email → event, email → task, and an automatic "Add to calendar?" hint. |
| Themes | Whole app: palettes + accent colour + density (Compact / Comfortable / Spacious). |
| Scope | Repo layout; Windows first (no phone sign-in; mail stays on the PC, not on the relay). |
| Cache | You ticked both "metadata only" and "full text". Resolved as: **metadata always; message text cached too** (`settings.mail.cacheText`, default on), bounded by `cacheMaxMB` (default 300). Turn it off for metadata-only. |
| Storage | App-wide **storage checker** that prompts to clean up when usage is high (§6). |

## 1. Accounts, OAuth and secure storage

Files: `lib/mail/accounts.ts`, `gmail.ts`, `graph.ts`; `lib/secureStore.ts`; Rust `secure_store_{get,set,delete}` commands.

**Account model** (`settings.mail.accounts[]`, no secrets): `{ id, provider: "gmail" | "graph", address, name, enabled, syncState: { historyId? | deltaLinks? , lastSyncAt }, status: "ok" | "needs-reconnect" | "error" }`.

**Gmail.** Auth code + PKCE over loopback (existing `google.ts`, desktop client ID/secret from settings). Refactor `google.ts` from one global token to **per account** (`google-refresh:<accountId>`); Calendar/Drive keep working on the default account.
- Scope: `gmail.modify` (read, label/move/trash, send, drafts; no permanent delete). Replaces `gmail.readonly` for mail; the old scan keeps working.
- Initial sync: `messages.list?q=in:inbox newer_than:30d`, then metadata batch. Incremental: `users.history.list(startHistoryId)`; on 404 (expired) do a fresh initial sync.
- Gotcha: a Google client in "Testing" status expires refresh tokens after ~7 days. Publish it as "In production" (an unverified-app warning is fine for personal use). Verify in the Google Cloud console.

**Microsoft Graph.** New `lib/mail/microsoft.ts`: auth code + PKCE over loopback (same `tauri-plugin-oauth` pattern), public client (no secret), redirect `http://localhost`.
- Endpoints: `login.microsoftonline.com/common/oauth2/v2.0/{authorize,token}`. Scopes: `offline_access User.Read Mail.ReadWrite Mail.Send`.
- Sync: per folder `GET /me/mailFolders/{id}/messages/delta` (store `@odata.deltaLink`). Thread = `conversationId`.
- Settings gets `microsoftClientId` (exists); the popup scan in `email.ts` stays for the Import dialog.

**Tokens.** Access token in memory only, refreshed 60 s before expiry. Refresh token in the OS secure store: Windows Credential Manager through the Rust `keyring` crate (`secure_store_*`), wrapper `secureStore.ts` falls back to device-only localStorage in browser mode and shows a one-line notice. `invalid_grant` → `status: "needs-reconnect"`, banner "Reconnect <address>", cached mail kept. Disconnect revokes the token, deletes the secret and that account's cache. Tokens are never logged, never in backups, never in error reports (`errors.ts` redacts `ya29.`, `eyJ`, `Bearer`).

**Send.** Gmail `messages.send` (raw RFC 2822, reply threading with `In-Reply-To`, `References`, `threadId`); Graph `POST /me/messages/{id}/reply` or `createReply` then `send`. Only called from the Send button.

## 2. Thread context extraction

File: `lib/mail/thread.ts` (pure, unit-tested).

```ts
interface MailMessage { id; threadId; accountId; from: Addr; to: Addr[]; cc: Addr[]; subject; date: string /*ISO*/;
  text: string; html?: string; headers: Record<string, string>; labels: string[]; attachments: { name; mime; size }[] }
interface ThreadContext { threadId; subject; me: string; participants: { addr; name; role: "me" | "them" }[];
  messages: { from; date; text }[]; truncated: boolean; approxTokens: number }
```

Pipeline per message (all local, in this order):
1. **Headers**: keep From/To/Cc/Subject/Date/Message-ID/In-Reply-To/References; read `List-Unsubscribe`, `List-Id`, `Auto-Submitted`, `Precedence` for classification only.
2. **Body**: prefer `text/plain`; else HTML → text with a sanitising parser (`DOMParser`, drop script/style/tracking pixels, keep links as text).
3. **Strip**: quoted replies (`>` lines, "On … wrote:", Outlook "From:/Sent:/To:/Subject:" blocks), signatures (`-- `, "Sent from my …"), legal footers, unsubscribe footers.
4. **Redact**: card-like digit runs, IBAN/TFN-style IDs, one-time codes (4-8 digits near "code"/"OTP"/"PIN"), passwords near "password", URLs reduced to their domain. Redaction is reversible in memory only (so a draft can still say the person's own details).
5. **Budget** (`maxContextTokens`, default 6000, ≈ chars/4): newest 3 messages in full (≤1500 tokens each); older ones cut to their first 400 characters; drop oldest first; set `truncated`.
6. **Confirm**: the first time a thread goes to an AI, show the exact payload (provider name, N messages, ~tokens) with Send / Cancel. "Don't ask again for this provider" is a setting.

**Summary** (LLM, JSON out, cached by `threadId + lastMessageId` in the mail cache): `{ summary, asks: string[], commitments: { who, what, due? }[], deadlines: { text, iso? }[], tone, relationship, suggestedIntent }`. Deadlines are also parsed locally with `nlp.ts parseWhen` so the date is right even if the model's `iso` is not.

## 3. AI drafting and voice dictation

Files: `lib/mail/drafts.ts`, `components/mail/AssistPanel.tsx`.

- **Claude**: through the existing client and model settings in `lib/assistant.ts` (same key, fallbacks, error handling).
- **Gemini**: new `settings.mail.ai.geminiKey` (device-only, blanked in backups) and `geminiModel` (default `gemini-2.5-flash`; confirm the current model name when building). `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, header `x-goog-api-key`, body `{ systemInstruction, contents:[{role:"user",parts:[{text}]}], generationConfig:{ temperature:0.4, maxOutputTokens:900 } }`, via `lib/http.ts`.
- Both run in parallel on the same prompt; results shown as two editable draft cards; "Use this" copies into the reply box. Cancel aborts both.

**Prompt (system)**: "You draft email replies for {me}. Write in {tone}, first person, matching {me}'s language. Use only facts in the thread and in {instruction}. Never invent dates, amounts or promises; if something is missing write [CHECK: what]. Output only the reply body, no subject, no signature."
**Prompt (user)**: `THREAD SUMMARY: {summary JSON}\nTHREAD (newest last):\n{ThreadContext.messages}\nTASK: {instruction or "Reply appropriately."}\nTONE: {Professional|Brief|Friendly|Assertive}`.
Placeholders `[CHECK: …]` are highlighted and block Send until edited.

**Voice**: reuse `lib/wake.ts` `dictate(onText, onFinal)`, `stopDictation()`, `voiceReady()`. Note: in the installed Windows app `browserSpeechAvailable()` is false by design, so dictation there is **Picovoice Cheetah (needs the existing Picovoice key)**; browser mode uses Web Speech. If neither is available show `unsupportedMessage()`. UI: mic button toggles dictation into the instruction box or the draft (insert at cursor); live interim text in grey; visible Stop; `aria-live="polite"` for the transcript.

## 4. Sorting, rules, folders

File: `lib/mail/classify.ts` (pure, unit-tested). **Local heuristics first; no LLM needed.**

| Bucket | Signals |
|---|---|
| Spam | Provider's own spam label/Junk folder only; never reclassified by us. |
| Subscriptions | `List-Unsubscribe`/`List-Id`, `Precedence: bulk`, known newsletter senders. |
| Financial | Receipt/invoice/statement/payment words, bank and payment-processor domains. |
| Social | Known social/notification domains, `noreply` senders with mentions/likes patterns. |
| Action Required | Question to me, "please/could you/by <date>", a deadline from `parseWhen`, direct To (not Cc/list). |
| Urgent | Action Required + (today/tomorrow/ASAP/overdue) or a VIP sender. |

Order: user rules → Spam → Subscriptions → Financial → Social → Urgent → Action Required → Inbox. A message has one bucket; an optional LLM refinement for ambiguous ones is a later setting (off).

**Rules**: `settings.mail.rules[] = { id, field: "from" | "domain" | "subject" | "list-id", op: "is" | "contains", value, folderId, stop }`. **Folders**: `settings.mail.folders[] = { id, name, builtin }` (built-ins = the buckets). Folders are **local virtual folders** in v1 (assignments in the mail cache); optional mirror to Gmail labels / Graph categories later. Drag-and-drop and a keyboard "Move to…" menu write a one-off assignment; "Always do this for <sender>" creates a rule.

## 5. Calendar and task actions

File: `lib/mail/actions.ts`; adds to `lib/actions.ts` (the one command surface).

- **Email → event**: `extract()` from `email.ts` + `parseWhen` on subject/body → preview (title, start/end, location, attendees from To/Cc) → confirm → `store.upsert("events", …)`; conflicts via `planner.conflictsFor`. Attendees become `Attendee` records (status pending, no invites sent).
- **Email → task**: title from subject or the action sentence, `due` from the first deadline, link back to the message (`notes: "From <sender> – <subject>"`).
- **Automatic hint**: a "Add to calendar?" chip when `parseWhen` finds a date+time and an event-like word (meeting, call, appointment, dinner, flight…). Local only; dismissible per message; never creates anything by itself.
- Use `calendarEvents()` for any drawing; never mutate store records.

## 6. Cache, polling and storage checker

**Cache**: IndexedDB `calendar-assistant-mail` (`lib/mail/cache.ts`): stores `messages` (metadata always; `text` only if `cacheText`), `summaries`, `folderAssignments`, `syncState`. Not a store collection, not synced, excluded from backups. Eviction: oldest first when over `cacheMaxMB`.

**Polling** (`lib/mail/poll.ts`): every `pollMins` while the app is open, on focus, and on open; one run at a time; backoff on 429/5xx; failures shown per account. New mail → notification via `platform.notify` (respects the existing reminder-notification setting).

**Storage checker** (`lib/storage.ts`, app-wide): every launch and hourly, estimate usage (`navigator.storage.estimate()` plus localStorage size). Warn at 80% of quota or 500 MB (whichever first) with a dialog: "Storage is getting full" and **safe** cleanup choices with sizes: clear mail text older than N days, clear mail summaries, delete old daily snapshots (keep the newest 3), clear news/price caches. **Never deletes events, tasks, notes, contacts, shopping, accounts or settings**, and never without the person pressing the button. Snooze 7 days.

## 7. Theme system

Extends the existing tokens (`styles.css` `[data-theme]`, `[data-density]`, `--accent`; settings `theme`, `accent`, `density`, `fontScale`).
- `ThemeName` adds `"oled" | "forest" | "contrast"` to `paper | ink | slate | sand | system` (and optional `"cyberpunk"` is **not** included: not voted). `density` becomes `"compact" | "comfortable" | "spacious"`.
- Each theme defines the full token set (`--bg --surface --surface-2 --text --muted --border --accent-ink --ok --warn --bad`). `oled` = true black surfaces; `contrast` = AAA text, 2 px borders, thicker focus ring; `forest` = dark green neutrals. All pass AA (contrast tested in a unit test over the token table).
- Accent colour picker: free colour + a contrast check that picks the readable foreground (`--accent-ink`).
- Density sets `--row-h`, `--pad`, `--gap`; mail rows read them (Compact ≈ 28 px, Comfortable 40, Spacious 56).
- Persistence: already in `settings` (per device); `theme`, `accent`, `density` can join `SHARED_KEYS` if you want them the same on phone and PC (ask before changing).
- "system" keeps mapping light/dark to `paper`/`ink`.

## 8. Security and privacy rules (apply to every stage)

- HTML mail sanitised (add pinned `dompurify`), scripts/forms/iframes removed, remote images and tracking pixels blocked until allowed, links shown with their real domain.
- No mail content, addresses or tokens in logs, crash reports or the feedback form; the autofix layer never touches mail data.
- A thread reaches an AI only after the confirm step; keys are device-only and blanked in backups.
- Drafts and sends are separate: the Send button is the only code path that calls a send API (unit-tested: no other caller).
- Disconnecting an account removes its tokens and its cache.

## 9. Testing approach

Pure modules (`thread.ts`, `classify.ts`, `actions.ts` parsing, theme contrast, storage thresholds) get Vitest tests next to the code. Provider adapters take an injected API function (like `googleSync.ts`) and are tested against fakes of the Gmail and Graph APIs, including history/delta, expired tokens, 429s and `invalid_grant`. UI gets Playwright checks at 1280 px and 412 px, keyboard-only walkthroughs and axe-core. Rust `secure_store` is checked standalone with `cargo test` where possible and by the Windows CI job.

## 10. UI/UX redesign: "unslop" upgrade (vote pending, no code yet)

Status: vote received (A); Phase 2 in progress. Card: `docs/voting-cards/calendar-sync.{html,md}`. Windows first; shared code stays Android-safe.

**Vote** (chosen option gets `[x]` once you reply):
- [x] A: Material Glass HUD + Bento (recommended) (voted)
- [ ] B: Material 3 adaptive surfaces
- [ ] C: Minimalist editorial monochrome
- Custom tweak: none

**Audit findings**
- Styling is plain CSS tokens in `src/styles.css` (908 lines, `[data-theme]` / `[data-density]`, 11 themes, each tested for WCAG AA in `themes.test.ts`). No Tailwind. Fonts today: IBM Plex Sans / Fraunces / IBM Plex Mono.
- `.claude/rules/calendar-ui.md` forbids glass, glow and gradients. Option A needs that rule changed; A would ship as a new theme, not replace the others.
- Sync is LWW records (`sync.ts`, `driveSync.ts`), not Yjs/CRDT. The header sync pill reads real status; "Wi-Fi P2P health" is out of scope without a separate approval to swap sync.
- Already done and voted earlier (keep, restyle only): top nav, Tasks week board, Notes, Shopping, Email, Home cards, News/Sports/Subscriptions/Settings. A restyle must not undo those behaviours.
- Brief items already present as repo practice: concise rules under 200 lines (CLAUDE.md is 132), deny rules for `.env`, keys, `package-lock.json`, `target`, `gen`.

**Plan after the vote (not started)**
1. Tokens: spacing 4/8/16/24/32, glass/priority/category tokens, type tokens (heading, UI, mono for dates/times/sync), 0 ms transitions (`prefers-reduced-motion` honoured).
2. Header bar: date range, search, sync pill, 1-tap add (`App.tsx`, `Sidebar.tsx`).
3. Calendar views, quick-add popover (inline time picker, category chips) (`pages/Calendar.tsx`, `EventEditor.tsx`).
4. Bento Tasks and Home (`pages/Tasks.tsx`, `pages/Home.tsx`).
5. Icons to one stroke weight (`Icons.tsx`); copy pass; contrast tests extended; Playwright shots at 1280 px and 412 px.

**Needs separate approval:** Yjs, Tailwind, any other core library swap; Stop hook and `outputStyle` edits in `.claude/settings.json` (proposed in the brief, not applied).

---

# 20-theme suite (Windows): spec, awaiting vote

Status: Phase 1 only. No app code written. Options and contrast ratios: `docs/voting-cards/20-theme-suite.html`, `docs/voting-cards/20-theme-suite.md`.

## Audit (2026-11-27)
- A theme engine **already exists**: `[data-theme="…"]` token blocks in `src/styles.css` (16 themes: paper, sand, ink, slate, oled, forest, midnight, ember, graphite, nord, sky, lavender, lagoon, ocean, glass, contrast), `ThemeName` in `src/types.ts`, `useTheme()` in `App.tsx` (sets `dataset.theme`), accent logic in `src/lib/themes.ts` (`THEME_ACCENTS`, `resolveAccent`, `accentText`), picker in Settings. Plan: **extend it, not add a ThemeProvider or Tailwind** (no Tailwind in repo; tokens are `--bg --surface --text --accent --line`).
- Mapping of the requested vars: `--bg-primary`=`--bg`, `--bg-card`=`--surface`, `--text-main`=`--text`, `--border-color`=`--line`, `--accent-primary`=`--accent`.
- Already present: 1 Glass, 3 OLED (blue accent now), 4 Nord, 19 High contrast. The other 16 are new.
- "1-tap switching": add a theme button + cycling picker in the top bar (today only Settings). Switching stays 0 ms (no transitions on theme change).

## Conflicts to decide when voting
- `.claude/rules/calendar-ui.md` allows glass/glow/gradients **only in Glass**. Themes 7 (glow, gradient), 10 (neumorphic shadows), 11 (glass), 20 (hard shadows, pixel font) need that rule widened to named themes.
- Fonts: Outfit/Inter, Space Grotesk, JetBrains Mono already used by Glass; Press Start 2P (20) and a serif (9) would be bundled locally (no CDN).
- AA contrast is tested for every theme. Below AA as drawn: 6 (3.4), 10 (3.4), 12 (2.5), 13 (4.1): accent *text* auto-darkens/lightens (`accentText`), fills keep the specified colour.
- Settings sync: `theme` is per device; unchanged.
- Sixteen existing themes stay unless you say to drop some; 20 + 12 kept = 32 choices, so the picker will need grouping (Dark / Light / Special) and a search-free grid.
- Section 0 items already met: concise output style and `permissions.deny` in `.claude/settings.json`, build Stop hook, CLAUDE.md 132 lines. `.claude/rules/theme-engine.md` and `tauri-windows.md` are created in Phase 2.

## Vote (record here)
- [x] 1 Material Glass  - [x] 2 Tokyo Night  - [ ] 3 OLED Stealth  - [x] 4 Nordic Frost
- [x] 5 Solarized Dark  - [ ] 6 Solarized Light  - [x] 7 Retro Synthwave  - [ ] 8 Emerald Matrix
- [x] 9 Editorial Paper  - [x] 10 Neumorphic Soft  - [x] 11 Rose Gold  - [x] 12 Pastel Dreams
- [x] 13 Crimson Eclipse  - [ ] 14 Amber Glow  - [x] 15 Deep Space  - [x] 16 Sunset Horizon
- [ ] 17 Industrial Titanium  - [ ] 18 Hyper Minimal  - [x] 19 High Contrast  - [x] 20 Arcade 16-Bit

Voted 2026-11-27: 1, 2, 4, 5, 7, 9, 10, 11, 12, 13, 15, 16, 19, 20. Not built: 3, 6, 8, 14, 17, 18 (OLED stays blue; Solarized is dark only).

---

# Finance module "Broke-Assistant" (Windows): spec, vote A received

Status: vote received (A); Phase 2 in progress. Card: `docs/voting-cards/finance-module.{html,md}`. Rules: `.claude/rules/finance-engine.md`. Windows only (browser mode shows a notice); shared code stays Android-safe.

## Audit (2026-11-27)
- Already in the repo: `lib/bankStatement.ts` (CSV/OFX/QIF parse) and `lib/subscriptions.ts` (detection, cadence, `priceChange`, cancel guides) with `pages/Subscriptions.tsx`; only the detected list is kept in `settings.subscriptions`, never statement rows. Rust `secure_store.rs` already uses the `keyring` crate (Windows Credential Manager). `lib/recurrence.ts` expands recurring items. Glass theme already is Obsidian `#0B0E14` + cyan `#00F2FE`.
- Not in the repo: SQLCipher, `tauri-plugin-sql`, `ring`, `zeroize`, Yjs, Tailwind. `tauri.conf.json` has `csp: null`. No `.claude/rules` for finance existed.
- Finance engine goes in `src/lib/finance/` (pure, Vitest) and Rust `vault_core.rs`; UI in `src/components/finance/` + `src/pages/Finance.tsx`.

## Conflicts to decide when voting
1. **Boundary change.** `CLAUDE.md` says "Statement rows are never stored". A `transactions` table reverses that. Option A is your explicit word to change it (CLAUDE.md edited in Phase 2). Existing `settings.subscriptions` migrates into the vault.
2. **CSP as written would break the app.** `connect-src 'self' ws://127.0.0.1:*` blocks weather, news, sports, Google, Microsoft, Claude, Gemini, Drive and the sync relay (they go through the web view), and `script-src 'self'` may block the mail sandbox frame. The pasted CSP also contains the text "[suspicious link removed]". Plan: ship a CSP allowlisting only the hosts the app already uses (list taken from `lib/*.ts`), tested in `tauri dev`; zero egress for finance is enforced in code (no network imports, a Vitest guard, no finance tools in `runClaude`), not by the CSP alone. [UNCERTAIN] whether a strict CSP is safe for `RichBody`; verify on Windows before release.
3. **SQLCipher via `tauri-plugin-sql`.** [UNCERTAIN] that the plugin can issue `PRAGMA key` / link SQLCipher; verify before building. Plan: own Rust `vault` commands on `rusqlite` with a SQLCipher feature (blocking work in `spawn_blocking`). Risk: vendored OpenSSL on the Windows CI job (Perl/NASM). Fallback if CI fails: AES-256-GCM encrypted blob store with the same keychain key (stated, not silent).
4. **KDF.** A random 256-bit key from `SystemRandom` stored in Credential Manager needs no PBKDF2; SQLCipher takes it raw (`PRAGMA key = "x'...'"`). 64,000 iterations only matters for a passphrase. Plan: raw key; optional passphrase mode derives with `ring::pbkdf2` (>= 600,000 iterations, 32-byte random salt) [PLAUSIBLE: OWASP guidance for PBKDF2-SHA256, confirm]. Say if you want passphrase mode in v1.
5. **Yjs/CRDT: skipped.** Finance never syncs (zero egress), so no CRDT. Local single-writer only. **Tailwind: skipped**; the repo uses CSS tokens.
6. **Palette and fonts.** Obsidian/Emerald/Cyan/Amber become existing theme tokens (Glass/Midnight); no new hex values (`calendar-ui.md`). JetBrains Mono for balances conflicts with the 2026-11-27 font change (numbers off monospace, `--font-num`); plan keeps `--font-num`. Say if you want mono for currency only.
7. **No Yjs, no macOS/Linux keychains.** Only Windows (`keyring` `windows-native`) is built; macOS/Linux are not targets.
8. **Weekend rule** as written: payday -> preceding Friday, bill -> following Monday. Money is integer cents.
9. **Notifications** (3 days before trials/renewals) use a local-only scheduler; synced `Reminder` records would leak merchant names and amounts to Drive/relay.

## Design (if Option A)
- **Vault** (`src-tauri/src/vault_core.rs` + `vault.rs`): tables `accounts, transactions, subscriptions, budgets, savings_goals, schedules, meta(schema_version)`. File `finance.vault` in the app data dir. Key: 32 random bytes -> Credential Manager (`finance-vault-key`); `Zeroizing` buffers. Commands: `vault_open`, `vault_query`, `vault_exec`, `vault_export_wipe`; the key never crosses to JS.
- **`cashflowEngine.ts`**: `project(accounts, schedules, range, buffer)` -> per-day `{ date, balanceCents, flags: low | overdraft, items[] }`; weekend shift keeps `due` and `effective`.
- **`subscriptionTracker.ts`**: wraps `lib/subscriptions.ts`; adds hike rule `now > prev * 1.03` and alerts at renewal - 3 days.
- **`budgetCalculator.ts`**: 50/30/20, zero-based envelopes, rollover, pace.
- **UI**: bento dashboard, calendar overlay (projected balance chip per day, low/overdraft marks with icon + text).
- **Checks**: Vitest for every pure module, no-egress guard, Rust standalone `cargo test`, `tsc`, `build`, Prettier, Playwright at 1280/412 px, Windows CI job.

## Vote (record here)
- [x] 1 Option A: SQLCipher AES-256 + OS Keychain + zero egress + cash flow calendar + subscription auditor + Obsidian Bento UI (recommended)
- [ ] 2 Option B: unencrypted local SQLite (no SQLCipher)

## Statement import upgrade (voted 2026-11-30, all 10 Build; card from a Westpac Transactions report)
Real file: 18 pages, 2 Aug to 30 Nov 2026, newest first, Withdrawal/Deposit columns, running balance, wrapped descriptions. Old PDF reader saved 31 lines; the table reader reads 353 and the totals match the bank's.
- [x] 1 Read the Westpac PDF properly (`lib/pdfTable.ts`, column-based; line reader stays as fallback)
- [x] 2 Balance check on every import (`finance/statementCheck.ts`, shown in the import toast)
- [x] 3 Balance over time (`balanceCents` kept on the row; re-importing an old file fills it in; `finance/balance.ts`)
- [x] 4 Split income from your own transfers (`TFR` = own account; Osko in = income; `breakdown` reports own transfers apart)
- [x] 5 Bills and subscriptions found for you (`finance/recurring.ts`, "Found in your statement" tile, one-tap Add; quarterly can't be scheduled yet)
- [x] 6 Foreign currency and fees (`finance/foreign.ts`, shown in Worth a look)
- [x] 7 Smarter categories (Westpac types, new "Payments to people", foreign-fee text ignored, more shops)
- [x] 8 Rent and shared costs ledger (`finance/ledger.ts`, by person and month)
- [x] 9 Month by month (`finance/monthly.ts`, biggest change vs the month before)
- [x] 10 Repeat-charge check (`finance/repeats.ts`, flags only)

# Calendar toolbar: Sync Google + Add iCal (Windows): spec, vote A received

Status: **voted Option A (2026-12-02)**; Phase 2 in progress. Card: `docs/voting-cards/calendar-sync.{html,md}`. Windows first; iCal parts stay Android-safe.

## Audit (2026-12-02, branch `ccr-0587e951-92mnwz`)
- **Google two-way sync already exists**: `lib/googleSync.ts` (`syncToken` delta pull, 410 → full resync, POST/PATCH/DELETE push, newest edit wins via `etag` + `updated` vs `updatedAt`, recurring exceptions), `lib/googleMap.ts` (RRULE ↔ `Recurrence`), `lib/googleAuto.ts` (on open, on focus, every `settings.google.syncEveryMins`). Status (`lastCalendarSyncAt`, `lastCalendarSyncError`) shows only in Settings (`SetupParts.tsx`). The Calendar page has no sync button.
- **OAuth**: auth code + PKCE over a loopback port from `tauri-plugin-oauth` (`127.0.0.1:<random>`), `google.ts loopbackSignIn`. Refresh token in **localStorage** (`google-refresh`), not the OS secure store that mail uses (`lib/secureStore.ts`).
- **.ics today**: `email.ts parseIcs` (regex): one-off import from `EmailImport.tsx` and Gmail attachments. Ignores `RRULE`, `EXDATE`, `TZID`/`VTIMEZONE`, `RECURRENCE-ID`. No URL subscriptions anywhere (`grep webcal|feedUrl` = 0).
- **Storage**: events are the Zustand `events` collection (persisted, relay + Drive sync, backups). No `tauri-plugin-sql` in `package.json`/`Cargo.toml`; the only SQLite is the finance vault (SQLCipher, own Rust).
- **Toolbar**: `pages/Calendar.tsx` `PageHead actions` already holds Sync birthdays, Scan email, New event. Icons in `components/Icons.tsx` (`ISync`, `ICal`, `IRepeat`…).

## Conflicts to decide when voting (plan default in bold)
| Brief | Finding | Plan |
|---|---|---|
| New `src/lib/sync/gcalSyncEngine.ts` | Engine exists and is tested (`googleSync.test.ts`) | **Reuse; add only the toolbar button + status** |
| SQLite `events` table via `tauri-plugin-sql` | Would split events from sync, backups, recurrence and the assistant | **Keep the store; no SQL migration** |
| Redirect `http://localhost:1420/callback/gcal` | 1420 is the Vite dev port; the installed app serves nothing there | **Keep the random loopback port + PKCE** |
| Encrypted refresh token | Today in localStorage | **Move to `secureStore` (Credential Manager), migrate once, delete the old key** |
| `node-ical` | Node-only (fs/network deps) [PLAUSIBLE: from its package design; verify] | **`ical.js` 2.2.1 (MPL-2.0, browser-safe)** |
| Paths `src/lib/sync/`, `components/calendar/CalendarToolbar.tsx` | Repo is flat `src/lib`; toolbar is `PageHead` | **`lib/icalFeeds.ts`, `components/AddIcal.tsx`, buttons in `Calendar.tsx`** |
| Emoji labels, `#0B0E14` palette, JetBrains Mono | `calendar-ui.md`: no emoji icons, no new hex; one font family (`--font-num`) | **SVG icons + theme tokens; snap transitions already on Glass/suite themes** |
| Rules files `gcal-sync.md`, `ui-hud.md` | Covered by `calendar-api` skill and `calendar-ui.md` | **Add only `.claude/rules/ical-parser.md`** |
| Model routing (`opusplan`, `CLAUDE_CODE_SUBAGENT_MODEL`) | CLI settings on your machine; this cloud session can't switch them | **Your call; not in repo** |

## Design (Option A)
**G1 Sync Google button** (`Calendar.tsx`): `ISync` + "Synced 2m ago" (`formatDistanceToNowStrict(lastCalendarSyncAt)`, re-render every 30 s), spinner + `aria-busy` while `syncGoogleCalendar()` runs, error text in `role="alert"` with Retry. Not connected → opens the Google setup. Hidden on Android (`googleToken` throws there; phone gets events via sync).
**G2 Token to secure store**: `google.ts saved()`/write via `secureStore` key `google-refresh`; one-time migrate from localStorage; never logged; `googleDisconnect` deletes it.
**I1 Parser** `lib/ical.ts` (ical.js): VEVENT → `CalEvent` patch. `TZID`/`VTIMEZONE` → local wall-clock `localIso`; all-day stays midnight→midnight. `RRULE` → `Recurrence` when it fits (freq/interval/byWeekday/until/count, reuse `googleMap.parseRecurrence`); `EXDATE` → `exceptions`; `RECURRENCE-ID` overrides → own event + master exception (same as Google). Rules that don't fit (e.g. BYSETPOS "2nd Tue") → expanded to single events for 12 months. Pure, tested with fixture `.ics` (Outlook, iCloud, Google, holiday feed).
**I2 Add iCal dialog** (`components/AddIcal.tsx`, `Modal`): two tabs. *Upload*: drop zone + file picker (`.ics,text/calendar`), preview list with clash flags, Import selected. *Subscribe*: URL field (`webcal://` → `https://`), name, colour, refresh every 1/6/24 h, preview before saving.
**I3 Feeds** `lib/icalFeeds.ts`: `settings.icalFeeds[]` `{ id, name, url, everyHours, lastFetchAt, lastError, etag }` (per device; **not** in `SHARED_KEYS`; URL blanked in backups: private iCloud/Outlook links are passwords). Fetch via `lib/http.ts` with `If-None-Match`. Ids `ical:<feedId>:<UID>[:<RECURRENCE-ID>]` → upsert = no duplicates; UID gone from feed → `remove` (tombstone). Feed events are read-only (`source: "ical"`, editor shows "From <feed>"), and **excluded from the Google push** (else `googleSync` would copy them into Google). Started from `App.tsx` beside `startGoogleAutoSync`.
**Types**: `CalEvent.source` += `"ical"`, `CalEvent.feedId?`; `DEFAULT_SETTINGS.icalFeeds = []`.

**Built (2026-12-02), follow-up vote "all recommended"**: each feed has a colour (`IcalFeed.color`, the event colour choices; changing it recolours its events); feed events are read-only in the editor with a "Hide this event" button (a hidden event stays hidden across refreshes; hiding is the whole series, not one occurrence); uploads use ids `icsfile:<UID>` and `source: "manual"`, so they push to Google like any event you made. Rules for this code: `.claude/rules/ical-parser.md`.

## Option B
I1 parser (upload only) + I2 Upload tab. No Sync Google button, no token move, no subscriptions.

## Checks
`ical.test.ts` (TZ, all-day, RRULE map + expand fallback, EXDATE, RECURRENCE-ID, folded lines, escapes); `icalFeeds.test.ts` (fake fetch: re-fetch no duplicates, removed UID → tombstone, 304, bad URL); `googleSync.test.ts` case: `source: "ical"` never pushed; secureStore migration test; Playwright 1280/412 px of toolbar + dialog; tsc, vitest, build, Prettier.

## Vote (record here)
- [x] 1 Option A (recommended), voted 2026-12-02, no tweaks: plan defaults in "Conflicts to decide" apply
- [ ] 2 Option B

---

# 14-style visual engine (Windows): Phase 1 spec, awaiting vote

Status: Phase 1 only. No app code written. Requested 2026-12-18.

## Audit
- Engine exists (see "20-theme suite"): `[data-theme]` token blocks in `styles.css`, `ThemeName`, `THEME_ACCENTS`, `ThemeSwitcher` + `ThemePicker`, contrast tests in `themes.test.ts`, persistence in `settings.theme`. Repo is Vite + React, no Next.js, no Tailwind: **extend, no new provider, no `lib/themeEngine.ts`/`viewSettings.ts` duplicate** unless you want a thin wrapper.
- 0 ms switching already holds for suite themes (`transition: none`). Reload-free: `useTheme()` sets `dataset.theme`.
- Existing near-matches: Tokyo Midnight Cyber = `tokyo`; Nordic Slate = `nord`/`slate`; Dark Industrial = `graphite`; Neo-Brutalist = `arcade` (hard shadows). Duplicates are the vote question.

## The 14 styles
Art Deco, Space Age, Solarpunk, Her OS1, Isotype, Bento Grid, Corporate Memphis, Dark Industrial, Pulse Memphis, Pulse Isotype, Swiss International Grid, Nordic Slate Minimal, Tokyo Midnight Cyber, Neo-Brutalist. Hex values as given in the request.

## Conflicts to decide
- Not themeable by colour alone: Isotype/Pulse Isotype (pictogram arrays), Bento (variable-span layout), Pulse (animated gauges) need components and layout rules, not just tokens. Plan: tokens first, then per-style layout/components in Phase 3.
- `calendar-ui.md` limits glow/gradients/pulse to named themes: Pulse Memphis, Pulse Isotype, Space Age would be added to that list. Animated pulse must stop under `prefers-reduced-motion`.
- AA contrast: every style is tested; accent text auto-adjusts (`accentText`) where a spec colour fails.
- Fonts bundled locally, no CDN.
- Picker: ~45 themes total, so group by family and add the 14 as a "Styles" group.
- Requested tooling: `claude plugin install` is not runnable here; skills `unslop`, `taste` (design-taste-frontend) and `impeccable` are already available to Claude in this environment. Rule file: `.claude/rules/ui-hud.md`.
- Not applicable here: `.next`/Next.js; `.github/workflows/**` stays untouched (CLAUDE.md boundary).

## Vote (record here)
- [ ] A Build all 14 as new themes (tokens first)  - [x] B (voted 2026-12-18) Skip ones that duplicate existing (Tokyo, Nord, Graphite, Arcade)  - [ ] C Tokens-only for 8 colour-led styles; layout styles later

# Finance overhaul: manual bill warnings (Windows): vote A received, Phase 2 built

Status: Phase 1 only (audit, rules, spec). No feature code. Rules: `.claude/rules/finance-engine.md`, `email-scanner.md`, `ui-hud.md`. Windows only; Android keeps Finance hidden.

## Audit (2026-12-20)
- Exists: vault + `cashflowEngine`, `recurring`, `subscriptionTracker` (3 % hike, 3-day alerts), `categorise`, `statementImport`, `summary`, `insights`, `noEgress.test.ts`; `lib/bankStatement.ts` (CSV/OFX/QIF); `mail/bills.ts` (amount, due); `lib/subscriptions.ts` (cancel guides). 14-style themes shipped in v0.3.40.
- Not in repo: payment-method classifier, calendar bill overlay, pay-cycle calculator, tax vault, brand logo grid, merchant analytics, countdown HUD. Paths in the brief map to `src/lib/finance/*.ts` and `src/components/finance/*.tsx` (Vite + React, no Next.js or Tailwind).
- Skills `unslop`, `design-taste-frontend` (taste) and `impeccable` are already available in the session; nothing to install.

## Modules (Phase 2, one stage each, order below)
1. `finance/paymentClassifier.ts`: parsed bill to `manual (bpay | transfer) | automatic (direct_debit | card_autopay) | unknown`. Pure, tested. Subscriptions and direct debits never produce a warning.
2. Calendar overlay `components/finance/ManualBillCalendarOverlay.tsx`: amber badge at 3 days, red at 24 h, icon + text (not colour alone). Computed at render from the vault; never a `CalEvent`, so no amount syncs. Use `calendarEvents()` seam, not stored events.
3. `finance/payCalculator.ts`: net pay per fortnight/month from statement credits; fixed-commitment cards (rent/mortgage, strata, novated lease, utilities).
4. `finance/emailBillScanner.ts`: see `email-scanner.md`.
5. `components/finance/BillCountdownHUD.tsx`: manual due dates vs paydays via `cashflowEngine`; overdraft day flagged.
6. `finance/taxVault.ts`: deductible categories, one-press summary export (user picks the file; local).
7. `finance/priceHikeAlerts.ts`: extend `subscriptionTracker` (3 % rule) to utility bills vs history.
8. `components/finance/SubscriptionGrid.tsx`: logos from the `simple-icons` package, bundled (CC0), no runtime fetch; cancel link + playbook from `lib/subscriptions.ts`.
9. `finance/merchantAnalytics.ts` + `SpendingBreakdown.tsx`: Uber Eats frequency and fees, Amazon monthly volume.
10. UI pass per component: taste, unslop, impeccable, checked in the existing themes.

## Conflicts to decide
1. **Zero-egress guard.** `noEgress.test.ts` bars finance importing `mail/ai`, `fetch`, `http`. The scanner needs mail text. Built: pure text scanner `finance/emailBillScanner.ts` imports only `mail/bills.ts` (pure parsing); the vault write is `mail/billsToFinance.ts`, called from `refreshMail`.
2. **Calendar overlay vs "amounts never on synced records".** Plan: overlay is render-time only; Drive/relay sync, backups and notifications carry no bill amounts (a notification may say "Manual bill due tomorrow" without vendor or amount, if you want that).
3. **Theme list.** Brief says 14 styles incl. Tokyo, Nordic Slate, Dark Industrial, Neo-Brutalist. You skipped those on 2026-12-18; plan keeps that.
4. **Stop hook.** Brief asks build only; repo hook runs build then tests (stricter). Plan: keep.
5. **Fonts.** JetBrains Mono for metrics vs `--font-num`; plan keeps `--font-num`.
6. **Logos.** `simple-icons` is a new dependency; brand marks only, no network. Some brands (e.g. Netflix) were removed from newer versions [UNCERTAIN]; fallback is a letter tile.
7. **Auto-cancel.** Only opens the cancel link and shows steps; never cancels for you (CLAUDE.md).

## Vote (record here)
- [x] 1 Option A: build stages 1 to 10 in the order above (voted 2026-12-20; the 7 conflicts took the plan defaults)
- [ ] 2 Option B: only 1, 2, 4 (manual bill warnings from email and statements)


---

# Signature identity overhaul: Phase 1 spec, awaiting vote

Requested 2026-12-24. No app code written. Card: `VOTING_CARD.html` / `.claude/VOTING_CARD.md`.

## Audit (main @ 19d96aa)
- One React + TS codebase in Tauri 2 (Windows, Android). Next.js, Tailwind, WinUI, Compose and Android TV do not apply.
- Audience: one person running their household: dates, tasks, shopping, bills, mail, weather, sport.
- About 45 colour themes exist, but layout is the same in all: equal-weight cards on Home, sidebar (desktop), five-item bar (phone). The gap is a signature layout, not more colours.
- Home already has a small day timeline on "Today & tomorrow"; option 1 promotes it.
- Fonts load from the Google Fonts CDN (`index.html`), so an offline desktop falls back to system fonts.
- `.claude/settings.json` already has the deny list and a Stop hook (build + test). Kept as is: the proposed `npm test || gradlew || exit 2` hook skips the build and masks a failing test behind `head`.

## Phase 2 (after the vote)
- Ship the pick as the new default layout and theme. Existing themes keep working and remain selectable.
- Bundle the chosen fonts locally (open licence), no CDN.
- 44 px minimum touch targets, 4/8/16/24/32 spacing, no transitions on tab or screen changes.
- Passes in order: spacing, color, icons, copy, type, layout, details, visuals, motion.
- Screens in order: shell and Home, Calendar, Tasks, then the rest. Check 1280 px and 412 px; `themes.test.ts` contrast must pass.
- Windows release only until Luke says otherwise.

## Vote (record here)
- [x] 1 Day Ribbon, as an optional theme (voted 2026-12-24); the current look stays the default. Built as theme `ribbon`, so the Phase 2 line "new default layout" above does not apply.

# Everyday actions: search, undo, next free time (2026-12-30)

Asked for as part of an all-in-one overhaul. No vote step: the request said to pick the full option and build.

| Feature | Behaviour | Check |
|---|---|---|
| Search everything | `/` or Ctrl+Shift+F, or the magnifier button. Events, tasks, notes, people, shopping on this device. Mail and finance are not searched. | `search.test.ts`, Playwright 1280/412 px |
| Undo delete | 8 s Undo after deleting an event, task, contact or shopping item. Undo writes a newer `updatedAt`, so it wins on sync. Finance records are not covered. | `quickActions.test.ts` |
| Next free time | When an event overlaps, one press moves it to the next gap that day. Not offered for repeating events. | `quickActions.test.ts` |
| Obsidian theme | Optional dark theme (#0B0E14). No existing theme or default changed. | `themes.test.ts` contrast |

Not built: a TV/D-pad focus mode (there is no TV build), new header fonts, a Content-Security-Policy (needs a real Windows install to test).
