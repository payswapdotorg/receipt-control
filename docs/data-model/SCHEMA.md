# Data Model

Full schema: `db/migrations/0001_init.sql` (PostgreSQL on Neon).

## Entities

**companies** — name, currency (GHS), retention_years, legal_hold_default.

**users** — company, email (unique), name, role (worker|supervisor|finance|
accountant|admin), phone, password_hash (scrypt), active.

**sessions** — user, token_hash (SHA-256 of the opaque token), expiry, ip, ua.

**suppliers** — name (+unique per company, case-insensitive), trading_name,
supplier_type (registered|informal|unknown), address, phone, tin, vat_status
(registered|not_registered|unknown|pending_verification), contact, id_info,
verified (by finance, with who/when). Workers are never forced to invent
missing details.

**projects** — code (unique per company), name, manager, status
(active|completed), company_wide flag for company-wide expenditure.

**expense_categories** — code, name, account_code (mapping into the company's
existing chart of accounts; the register is not a statutory general ledger).

**expenses** — the transaction. Identity & linkage: internal_id (unique,
EXP-YYYY-XXXXXXXXXXXX), company, project, category, worker, supplier (record or
free-text snapshot). Commercial fields: transaction_date, description, quantity,
unit, unit_price, amount, currency, payment_method, payment_reference.
Identifier separation (never conflated): supplier_invoice_number,
supplier_receipt_number, payment_reference, internal_id.
Classification: evidence_type (vat_invoice | electronic_invoice |
ordinary_receipt | handwritten_receipt | no_receipt | incomplete_receipt |
unclear_receipt). Statuses (independent): operational_status, finance_status,
tax_status, income_tax_status, physical_status (+ filing_location). VAT
fields: vat_invoice_number/date/taxable_amount/amount. No-receipt workflow:
no_receipt_reason, goods_received, supplier_ack. Integrity: voided + void_reason
(never deleted), legal_hold, idempotency_key (unique), created_by/updated_by +
timestamps.

**documents** — expense, doc_type (13 classes), origin
(supplier_issued|company_issued|unknown), file_key (R2), original_filename,
mime, size, sha256 (unique per expense), uploaded_by/at, verification_status,
comments. Originals are preserved; the internal petty cash voucher is stored as
a company_issued document.

**audit_events** — append-only (identity bigint, no updates): company, expense,
actor, action, details JSONB, at. Powers the per-transaction history and the
attributeability of every approval/rejection/amendment.

**ai_suggestions** — expense, document, kind (extract|classification|...),
payload JSONB, confidence, model, note. Suggestions with provenance only.

**tax_policies** — company, effective_from, vat_rate, settings JSONB
(configurable, effective-dated), approved_by/at (accountant sign-off).

**mcp_keys** — user, company, key_hash, label, last_used_at, revoked.
