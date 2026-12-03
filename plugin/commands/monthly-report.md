---
description: Produce the monthly receipt ledger, exception lists and audit summary for a given month (YYYY-MM)
allowed-tools: audit.generate_monthly_ledger, audit.generate_missing_documents_report, expenses.pending_approval, audit.generate_audit_pack
---

# Monthly report

1. Ask for (or infer) the month in YYYY-MM form.
2. Run `audit.generate_monthly_ledger` `{ "month": "...", "format": "csv" }` —
   include the CSV block in the answer for finance to archive.
3. Run `audit.generate_missing_documents_report` `{ "month": "..." }` —
   summarise missing invoices and missing physical originals.
4. Run `expenses.pending_approval` for supervisor and finance stages — list
   outstanding approvals with internal IDs and amounts.
5. Close with totals (from the ledger) and explicitly note that the printable
   audit pack with evidence files is generated from the finance dashboard
   (Reports → Generate audit pack).

This report is NOT a statutory general ledger; account-code mapping is included
in the ledger export for the company's accounting process.
