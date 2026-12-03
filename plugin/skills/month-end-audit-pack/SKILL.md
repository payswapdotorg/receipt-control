# Month-End Close & Audit Pack (Ghana Revenue Authority audit preparation)

Skill for the ZCode Receipt Control plugin. Produces reporting only — the
finance officer signs off the pack.

## Month-end routine (accountant / finance / admin role)

1. Close the month filter (e.g. `2026-12`):
   - Ledger: `audit.generate_monthly_ledger` `{ "month": "2026-12", "format": "csv" }`
   - Exceptions: `audit.generate_missing_documents_report` `{ "month": "2026-12" }`
   - Queues: `expenses.pending_approval` for supervisor and finance stages
2. Confirm every transaction has:
   - An internal transaction ID (`EXP-YYYY-XXXXXXXXXXXX`) — present by design
   - An evidence classification
   - Supervisor + finance decisions (or an exception note)
   - A physical document status; chase `original_expected` / `missing` items
3. Generate the full pack from the finance dashboard (Reports → Generate audit
   pack) to also bundle evidence files and petty cash vouchers, or use
   `audit.generate_audit_pack` for the manifest.
4. Physical procedure: originals filed in internal-ID order; filing locations
   recorded on each transaction (physical action). Auditors retrieve a
   transaction with `receipts.get` by internal ID and receive documents,
   approval history, tax assessment and filing location in one record.

## Retention (Act 915 s.27)

Records (receipts, invoices, vouchers, contracts, electronic records) are kept
at least 6 years per company policy; transactions under dispute or
investigation carry `legal_hold`. Data residency (Ghana-hosted archival) is a
production gate requiring professional confirmation — see
docs/compliance/DATA-RESIDENCY.md in the backend repository.
