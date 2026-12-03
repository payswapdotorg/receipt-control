# ADR-001: Stack and Architecture Boundaries

Status: Accepted · Date: 2026-12-03

## Context

The handoff requires a cloud-first financial system with an offline worker PWA
and a ZCode plugin, three interfaces sharing one backend, PostgreSQL (not
SQLite), durable records and audit-grade traceability.

## Decision

1. **Single Next.js 16 application** hosts the REST API (`/api/*`), the worker
   PWA and the finance dashboard as role-gated views of one SPA. Rationale:
   one deployable unit, one auth surface, no cross-service session plumbing;
   the preview environment exposes a single origin.
2. **PostgreSQL on Neon**, accessed through `@neondatabase/serverless`
   (HTTP driver). Rationale: works from restricted networks (sandbox and
   serverless) without raw TCP; Neon branching gives cheap isolation for
   backup/restore drills. SQL migrations are plain files applied by
   `scripts/migrate.mjs` with a `_migrations` ledger (Prisma was rejected: its
   migrate engine requires direct TCP which the deployment sandbox blocks; a
   hand-rolled runner keeps migration review trivial).
3. **Cloudflare R2** for evidence files, bucket `payswap-evidence-prod` under
   prefix `receipt-control/`. SigV4 signing implemented in `src/lib/r2.ts`
   (no SDK dependency). Objects are private; reads go through 60s presigned
   URLs issued only after authorization.
4. **Sessions** are server-side rows + httpOnly cookie; scrypt password
   hashing; bearer tokens (session or MCP API keys) supported for the plugin
   and sync clients.
5. **AI** behind `src/lib/ai.ts` (Z.ai SDK in sandbox, OpenRouter elsewhere).
   Only suggestion endpoints; results land in `ai_suggestions` with model +
   confidence + note.

## Boundaries

- `src/lib/services.ts` is the only module that mutates financial records;
  routes are thin validators/guards.
- Audit events are append-only (`audit_events`).
- The ZCode plugin (`plugin/`) contains no business logic and no storage.

## Consequences

- One codebase to review; horizontal scaling is Vercel's problem.
- The HTTP driver serializes queries (no pooled transactions); multi-statement
  flows are structured to be idempotent/compensable (audit inserts are
  append-only, so partial failure cannot corrupt state).
