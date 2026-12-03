# Receipt & Expense Control System

Ghana-focused receipt and expense management for civil engineering and
construction companies. Built to fix the findings of a GRA tax audit: rejected
receipts with no supplier names, no adequate descriptions, no unique internal
numbering and no supporting evidence.

**One authoritative backend, three interfaces:**

| Interface | Purpose | Location |
|---|---|---|
| Worker PWA | Register purchases, photograph receipts, petty cash vouchers, works offline | `/` (installable, mobile-first) |
| Finance dashboard | Ledger, verification queues, tax assessment, filing tracker, audit packs | `/` (role-gated views) |
| ZCode plugin | MCP server + skills + extension view inside ZCode | `plugin/` |

The backend is the single source of financial truth. No interface keeps a
competing database. Every expenditure carries a permanent internal transaction
ID (`EXP-YYYY-XXXXXXXXXXXX`, collision-resistant, generable offline) whether or
not the supplier issued an invoice number.

## Stack

Next.js 16 (App Router, TypeScript) · PostgreSQL on Neon (HTTP driver) ·
Cloudflare R2 evidence storage (SigV4, private, presigned short-lived reads) ·
Vercel · scrypt password hashing + server-side sessions · RBAC
(worker/supervisor/finance/accountant/admin) enforced in the API.

## Quick start

```bash
bun install
export DATABASE_URL="postgresql://...neon.../receipt?sslmode=require"   # or .env.local
bun scripts/migrate.mjs      # apply SQL migrations
bun scripts/seed.mjs         # demo company + users (password: Demo-2026-GH)
bun run dev                  # http://localhost:3000
bun scripts/acceptance.mjs   # section-18 acceptance suite (15 automated scenarios)
```

## Documentation

- `docs/adr/` — architecture decision records (stack, data residency, ZCode integration)
- `docs/api/API.md` — endpoint contract
- `docs/data-model/SCHEMA.md` — entities and identifiers
- `docs/compliance/GRA-COMPLIANCE.md` — Act 1151 / Act 915 mapping, retention, residency gate
- `docs/security/SECURITY.md` — auth, authorization, storage, audit logging
- `docs/operations/RUNBOOK.md` — deploy, migrations, backups, incident notes
- `docs/testing/ACCEPTANCE.md` — acceptance matrix and how to run it
- `docs/implementation/manifest.json` — machine-readable requirement → implementation map
- `IMPLEMENTATION_STATUS.md` — milestone status, verified vs outstanding

## Key design commitments

1. **Traceability over convenience.** Internal IDs are permanent; amendments
   are audited with reasons; transactions are never deleted (voiding only).
2. **Tax status ≠ evidence class.** VAT invoice verification and income-tax
   deductibility are separate, effective-dated, accountant-owned decisions.
3. **Honest offline.** Submissions saved on-device are never shown as received
   until the server confirms; idempotency keys make retries duplication-safe.
4. **AI suggests, humans decide.** OCR/classification output is stored as
   suggestions with model provenance and never writes to the ledger.
5. **Financial authorization lives server-side.** The ZCode plugin is a
   stateless proxy; it holds no records and cannot bypass approvals.
