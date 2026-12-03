# Implementation Status

Updated: 2026-12-03 · commit: see `git log -1` · environments: sandbox (localhost:3000) + production (see `docs/operations/RUNBOOK.md`)

Legend: [x] implemented & verified · [~] implemented, verification limited · [ ] outstanding

## M0 — Architecture & specification — COMPLETE
- [x] Repository inspection (no existing receipt/expense repo in payswapdotorg; created `payswapdotorg/receipt-control`)
- [x] ZCode extension architecture verified from source (`zai-org/ZCode`, plugin API ^1.0.0, manifest contract, MCP plugin pattern) — see ADR-003
- [x] Data model, permissions, API contracts (docs/adr, docs/api, docs/data-model)
- [x] Retention & residency arrangements documented — ADR-002 + docs/compliance (residency is a PRODUCTION GATE, see Outstanding)

## M1 — Backend foundation — COMPLETE
- [x] PostgreSQL schema + migrations (`db/migrations`, `scripts/migrate.mjs`) on Neon
- [x] Auth (scrypt, sessions, roles) + RBAC enforced server-side
- [x] Supplier registry, project registry, categories with account codes
- [x] Transaction registration with unique internal IDs (offline-generatable, idempotency keys)
- [x] Evidence storage (R2, SHA-256, private, presigned downloads)
- [x] Audit event history (append-only)
- [x] Verified: acceptance scenarios 1–3, 5–9 (curl/API level)

## M2 — Worker PWA — COMPLETE (device caveat)
- [x] Registration form, camera capture, multiple photos, informal supplier add
- [x] No-receipt voucher flow (printable, prominently marked "NOT A SUPPLIER TAX INVOICE")
- [x] Incomplete/unclear receipt workflow with mandatory explanations
- [x] IndexedDB offline queue: on-device IDs, retained photos, safe retries, honest sync states
- [x] Worker dashboard incl. returned-for-clarification reasons
- [x] Verified in browser: submit → success card with internal ID + server warnings; OFFLINE submit → queued → reconnect → auto-sync → server record confirmed
- [~] Real Android device E2E: outstanding (requires physical device; see docs/testing/ACCEPTANCE.md)

## M3 — Finance & audit application — COMPLETE
- [x] Central ledger with filters + CSV export; dashboard KPIs and breakdowns
- [x] Supervisor verification, finance review, accountant tax assessment (VAT vs income-tax separated), physical filing tracker
- [x] Printable voucher + filing cover sheet with QR deep-link (`?expense=EXP-...`)
- [x] Monthly reports (11 registers) + audit pack (ZIP: ledger, exception CSVs, manifest, evidence links)
- [x] Supplier registry management + VAT status verification
- [x] Verified in browser: KPIs, filters, full approval chain, void flow, audit pack ZIP contents

## M4 — ZCode plugin & agents — IMPLEMENTED (runtime verification limited)
- [x] `.zcode-plugin/plugin.json` per verified ZCode contract (mcpServers, skills, commands, userConfig, extension ^1.0.0, slots, views)
- [x] MCP stdio proxy → backend `/api/mcp` (16 tools incl. receipts.submit/get/search/update, approvals, audit packs) — verified end-to-end via stdio JSON-RPC
- [x] Accounting skills (verification procedure, VAT checklist, month-end/audit pack)
- [x] Commands (query-receipts, monthly-report)
- [x] Extension main.js (commands + view registration + composer status) — defensive; runtime requires ZCode desktop (outstanding)
- [~] Receipt Verification / Classification / VAT / Audit agents: implemented as backend AI endpoints (suggestions with provenance) + skills that drive them; dedicated autonomous agents are prompt-level workflows in the skills (no fake agent outputs)

## M5 — Production verification — PARTIALLY COMPLETE
- [x] Acceptance suite: 15 automated scenarios PASS, 0 FAIL (`bun scripts/acceptance.mjs`)
- [x] Deployment: Vercel project `receipt-control` (see RUNBOOK for URL + env configuration)
- [x] Duplicate prevention, authorization denials, cross-account access denial — verified
- [~] Android E2E, DB restore drill — documented manual procedures
- [ ] Data residency professional confirmation — RELEASE GATE (ADR-002)
- [ ] Accountant sign-off on tax policy — RELEASE GATE

## Known limitations
1. Worker PWA offline E2E verified in Chromium only; Android device testing pending.
2. AI OCR depends on a vision-capable provider being reachable (Z.ai sandbox SDK or OpenRouter); without one the endpoint returns an honest "unavailable" status.
3. The audit pack bundles registers and evidence links; evidence files are fetched through authenticated short-lived URLs rather than embedded in the ZIP (keeps storage private by default).
4. Supervisor scoping is company-wide in v1 (per-project assignment not yet enforced).
5. Neon free tier hosting chosen for this phase; residency/professional review must precede production payroll-grade use (ADR-002).
6. Local sandbox dev runs on a local Postgres (embedded) after sandbox resets wiped cloud credentials; production still uses Neon (see RUNBOOK "Sandbox reset recovery").
