# Acceptance Testing

## Automated suite
```bash
bun scripts/acceptance.mjs [baseUrl]      # default http://localhost:3000
```
Exit code 0 = all automated scenarios pass. The suite creates real records
(prefix "Acceptance") with a per-run random stamp, then prints a PASS/FAIL/MANUAL
table. Last result (2026-12-03, localhost):

```
15 passed, 0 failed, 3 manual/by-design
```

Covered scenarios (brief §18):
1 VAT invoice recorded+preserved · 2/3 ordinary & handwritten classification ·
4 no-receipt voucher banner · 5 unidentified supplier flagged not rejected ·
6 unclear description demands explanation · 8 internal ID without invoice number ·
9 concurrent unique IDs · 10-12 offline-shaped ID + idempotent replay + doc
hash dedupe · 13 amendment audit trail · 14/15 physical lifecycle + exception
report · 16 self-approval denial · 17 cross-account denial ·
18/22 separate VAT vs income-tax assessment · 19 retrieval by internal ID ·
20 monthly ledger export.

Manual / by-design rows:
- **M2 Android device E2E** — requires physical device. Browser-verified
  equivalent: offline submit → IndexedDB queue with on-device internal ID →
  reconnect → auto-sync → server record (performed 2026-12-03 on Chromium;
  screenshots in .zscripts/).
- **M5 database restore drill** — quarterly procedure in docs/operations/RUNBOOK.md.
- **M4 ZCode unavailable** — architectural: PWA/dashboard call the backend
  directly; the plugin is a stateless proxy (plugin/mcp/server.mjs).

## Manual test checklist per release
- [ ] Worker: submit with photo (online) → internal ID + warnings shown
- [ ] Worker: airplane-mode submit → queue "waiting" → reconnect → "SENT"
- [ ] Worker: voucher print shows the mandatory banner
- [ ] Supervisor: verify/return with comment; worker sees return reason
- [ ] Finance: approve, physical filing update, CSV export
- [ ] Accountant: tax assessment with note; VAT vs income-tax separated
- [ ] Admin: void with reason → VOID badge, row retained
- [ ] Audit pack ZIP: ledger.csv + exceptions + manifest present
- [ ] QR scan of cover sheet opens the transaction (?expense=EXP-...)
