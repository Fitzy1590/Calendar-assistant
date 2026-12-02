# Voting card: Calendar sync follow-up (6 votes)

Visual version: `VOTING_CARD.html` (real-app screenshots in `docs/voting-cards/img/`). Reply "all recommended" or list picks, e.g. `1A 2A 3B 4A 5A 6A`. Earlier card (Sync Google + Add iCal, voted A) is in `docs/voting-cards/calendar-sync.{html,md}`.

| # | Question | Options (recommended first) |
|---|---|---|
| 1 | Where events live | [ ] **1A keep the existing store** · [ ] 1B add a SQLite events table |
| 2 | Google sign-in redirect | [ ] **2A loopback random port + PKCE** · [ ] 2B fixed `localhost:1420/callback/gcal` |
| 3 | Look of the buttons | [ ] **3A follow the theme** · [ ] 3B opt-in "HUD" theme · [ ] 3C hard-coded HUD colours |
| 4 | Subscribed-link events | [ ] **4A read-only + Hide this event** · [ ] 4B editable as built |
| 5 | Colour per link | [ ] **5A add a colour picker** · [ ] 5B none |
| 6 | PR #46 | [ ] **6A apply votes, you test on Windows, then merge on your word** · [ ] 6B merge now · [ ] 6C merge and release |

## Vote (record here)
Voted 2026-12-02: all recommended (1A 2A 3A 4A 5A 6A). 4A and 5A built; 6A: waiting for your Windows test before any merge.
