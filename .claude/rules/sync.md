---
paths: ["src/lib/sync.ts", "src/lib/driveSync*.ts", "src/lib/googleSync.ts", "src/lib/googleMap.ts", "src/lib/backup.ts", "server/**", "src/store.ts"]
---

# Sync and backup rules. Contracts: `ARCHITECTURE.md`

- Records sync by `updatedAt`, newest wins; deletes are tombstones. Never drop a tombstone.
- Inside an async run, re-read the record from the store after every `await`; a snapshot taken before it is stale.
- A sync watermark must not pass an edit made while the run was going.
- The relay takes input from the network: check types, and one bad message, file or request must not stop it.
- Tests: `npx vitest run src/lib/googleSync.test.ts src/lib/driveSync.test.ts src/lib/upgrade.test.ts src/lib/syncGuard.test.ts`.
