# Receipt Verification Procedure (Asante Ridge Construction Ltd)

Skill for the ZCode Receipt Control plugin. Data source: the cloud backend via
the `receipt-control` MCP tools. AI findings are suggestions only — the site
supervisor and finance officer make the decisions.

## Daily / weekly verification routine

1. Pull the operational queue:
   - tool: `expenses.pending_approval` with `{ "stage": "supervisor" }`
2. For each transaction, check via `receipts.get`:
   - Was the purchase genuine and company-related?
   - Were the goods/services actually received?
   - Is the project allocation plausible for the site?
   - Are description and quantities reasonable (reject "Materials — 850" style entries)?
3. Approve with a written comment, or return with a concrete correction request:
   - `expenses.approve` / `expenses.reject` with `{ stage: "supervisor", comment: "..." }`
4. Never approve your own purchase — the backend enforces this.

## Evidence classes (never conflate them)

| evidence_type | Meaning |
|---|---|
| vat_invoice | GRA VAT tax invoice (Act 1151) — eligible for VAT review |
| electronic_invoice | Certified/electronic invoicing system invoice |
| ordinary_receipt | Supplier receipt without VAT claim |
| handwritten_receipt | Handwritten supplier receipt — verify supplier identity |
| no_receipt | No supplier document — internal petty cash voucher, finance review mandatory |
| incomplete_receipt / unclear_receipt | Document exists but needs explanation |

## Red flags to surface to finance

- Missing supplier name or unidentified payee
- Amounts repeated across suppliers within 3 days (duplicate hint — shown in warnings)
- Handwritten receipts from suppliers whose VAT status is "unknown"
- Transactions whose physical original is still "original_expected" after month end

Use `audit.generate_missing_documents_report` for the current month before the
finance team closes the books.
