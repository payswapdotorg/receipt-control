# VAT Documentation Checklist (Ghana, VAT Act 2025 — Act 1151)

Skill for the ZCode Receipt Control plugin. Rates and rules are CONFIGURABLE in
the backend tax policy table and must be approved by the company accountant —
never hardcode thresholds in prompts or code.

## Identifying a possible VAT invoice

1. Search candidates: `receipts.search` with `{ "evidence_type": "vat_invoice" }`
   and `tax_status: "pending_review"`.
2. Open each with `receipts.get` and verify the presence of (Act 1151):
   - Supplier name, TIN and VAT registration
   - Invoice number and date
   - Description of the taxable supply
   - Taxable value, VAT amount (and NHIL/GETFund levies where applicable)
   - Customer details where required
3. Where the supplier's VAT status is `unknown` or `pending_verification`,
   check `suppliers.get` and flag the supplier record for follow-up instead of
   assuming registration.

## Assessing (accountant only)

- Tax decisions are made in the finance dashboard (or MCP by an accountant
  role) via the tax action with BOTH:
  - `tax_status` (VAT documentation/claim state)
  - `income_tax_status` (deductibility) — a separate decision
- Never treat "receipt exists" as "VAT invoice verified" and never treat VAT
  eligibility as income-tax deductibility.
- Items you cannot resolve: `receipts.flag_exception` with a note — they go to
  `exception_review` for the accountant and, where needed, professional advice.

## Missing documentation

- `audit.generate_missing_documents_report` lists purchases without invoice or
  receipt numbers. Where a valid invoice is missing, finance should request a
  proper invoice from the supplier; a petty cash voucher documents the
  expenditure but is NOT a VAT invoice and does not by itself establish
  deductibility.
