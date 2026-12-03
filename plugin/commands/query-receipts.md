---
description: Look up a receipt or expenditure in the company ledger by internal ID, supplier or keyword
allowed-tools: receipts.get, receipts.search, suppliers.search
---

# Query receipts

Search the authoritative company receipt ledger. Ask the user for what they
know (internal ID, supplier, amount, month, project), then:

1. Internal ID given → `receipts.get` with `{ "id_or_internal_id": "EXP-..." }`
2. Otherwise → `receipts.search` with filters, present results as a compact
   table: internal_id | date | supplier | project | GHS amount | status.
3. For a selected row offer `receipts.get` to show documents, approval history,
   tax assessment and physical filing location.

Rules:
- Workers can only see their own submissions (backend enforced).
- Never invent records; if nothing matches, say so.
- Show the internal transaction ID prominently — it is the key auditors use.
