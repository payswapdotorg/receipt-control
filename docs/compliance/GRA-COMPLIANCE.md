# GRA Compliance Mapping (implementation review draft)

This document maps system capabilities to statutory references for
implementation review. It is NOT legal advice and does not claim GRA approval
(A professional reviewer must sign off before any compliance representation).

## Revenue Administration Act, 2016 (Act 915), s.27 — records & retention
| Requirement | Implementation |
|---|---|
| Receipts, invoices, vouchers, contracts, extractable electronic records kept | expenses + documents (immutable originals in R2, SHA-256 hashed, never overwritten) |
| Unique internal numbering incl. where supplier invoice absent | `expenses.internal_id` EXP-YYYY-XXXXXXXXXXXX (Crockford base32, offline-generatable, server-unique) |
| Ledger of transactions | Receipt register: `/api/reports/ledger` (CSV/print), filterable, per-transaction retrieval by internal ID incl. documents + approval history + filing location |
| ≥6 years retention | `companies.retention_years` (default 6), `legal_hold` flag; deletion is impossible by design (void + reason only, records retained) |
| Records maintained in Ghana / available for inspection | see docs/adr/ADR-002-data-residency.md — PRODUCTION GATE, professional confirmation required |

## Ghana VAT Act, 2025 (Act 1151) — s.43, s.49 references
| Requirement | Implementation |
|---|---|
| Valid VAT invoice contents (supplier details, TIN, invoice no/date, taxable value, VAT amount) | vat fields on expenses + suppliers registry (tin, vat_status incl. pending_verification) |
| Distinct evidence vs tax treatment | evidence_type (7 classes) is separate from tax_status and income_tax_status; ordinary/handwritten/no-receipt evidence → tax_status `vat_invoice_missing` |
| Effective-dated rules, no hardcoded rates | `tax_policies` table (vat_rate 0.15 default, settings JSONB, effective_from, approved_by accountant) |
| Special treatment needs documented reason + authoriser | tax action requires `note`; audit_events record actor, role, timestamp |
| VAT claim vs income-tax deduction are different decisions | two independent status columns; accountant-only action |

## Audit workflow (audit findings remediation)
- Supplier identification: registry + per-transaction supplier snapshot; informal suppliers recorded with "information reasonably available", never invented.
- Unclear receipts: mandatory clarification workflow (`incomplete_receipt` / `unclear_receipt`) with auditor-oriented prompts.
- Physical originals: tracker (original_expected → received → matched → filed / missing / exception_documented) + filing location + printable cover sheet + monthly index report.
- Approval separation: worker → supervisor → finance → accountant, each attributed; self-approval impossible; every transition audited.

## AI safeguards
- AI output = suggestions with provenance (model, confidence, note) stored in
  `ai_suggestions`; it never writes financial data; approvals are human-only.

## Professional review checklist (accountant sign-off before production)
1. Confirm evidence classes vs GRA invoicing reality of suppliers.
2. Approve tax_policies values and notes (Act 1151 rates/levies).
3. Confirm retention configuration and legal-hold procedure.
4. Sign off data residency arrangement (ADR-002 gate).
5. Confirm the internal voucher wording ("NOT A SUPPLIER TAX INVOICE") and its
   handling in tax assessments.
