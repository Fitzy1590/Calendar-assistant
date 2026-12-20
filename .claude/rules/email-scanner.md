---
paths: ["src/lib/mail/**", "src/lib/finance/emailBillScanner*.ts", "src/components/mail/**"]
---

# Email bill scanner rules. Spec: `SPEC.md` § Finance overhaul

- Runs on this device only, over the IndexedDB mail cache (`mail/cache.ts`). Never a new network call; sign-in stays in `mail/accounts.ts` / `microsoft.ts`. Tokens only in `secureStore.ts`.
- Extend `mail/bills.ts` (amount, due date) rather than a second parser. Add: vendor, payment reference, BPAY biller code, pay method hint (`bpay | transfer | direct_debit | card_autopay | unknown`). Vendor list (Origin, AGL, Telstra, councils, water) is data in one file, with a test per vendor sample.
- Mail bodies never sync, never enter backups, never reach Claude/Gemini. Only the extracted record (vendor, cents, due, reference, method, source message id) is saved, and only in the encrypted vault (`finance-engine.md`). Never store the body or attachment text.
- Method comes from the text ("direct debit", "will be debited", "BPAY", "pay by"); no clear signal = `unknown`, and `unknown` shows as a prompt to the user, never as a warning badge.
- Dedupe by vendor + due + amount; a newer bill for the same period replaces the older one.
- PDF attachments: parse locally with the existing `pdfTable.ts` reader only after the user opens the message; no background download of attachments.
- Never mutate a thread or message; no mail is sent, moved or deleted by the scanner.
- Tests: fixtures are fake text samples, no real addresses or account numbers. `npx vitest run src/lib/mail/bills.test.ts`.
