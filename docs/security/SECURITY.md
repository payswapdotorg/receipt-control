# Security Design

## Authentication
- Passwords: scrypt (N=16384 default, 64-byte key, per-user salt) — `src/lib/auth.ts`.
- Sessions: 32-byte random token; only the SHA-256 hash is stored; httpOnly +
  SameSite=Lax cookie; Secure in production; server-side expiry (30 days).
- Machine access: `rcmcp_` MCP API keys (hash-stored, revocable, last-used
  tracked) for the ZCode plugin; bearer tokens also accepted by all APIs.

## Authorization (server-side only)
- Roles: worker, supervisor, finance, accountant, admin (`users.role`).
- Every query is company-scoped (`company_id` from the session, never from the
  client).
- Workers: own submissions only (list is forced; cross-account reads → 403).
- Workflow preconditions enforced (e.g. finance approval requires operational
  verification; workers can never approve anything, themselves included).
- Tax assessment is accountant/admin only; voiding is admin-only with reason.

## Data protection
- Evidence objects are PRIVATE (no public bucket access); downloads are
  302 → 60-second presigned URLs issued only after authorization.
- Upload validation: MIME allow-list (jpeg/png/webp/heic/pdf), ≤12 MB,
  original files preserved (hash-named, never overwritten); per-expense SHA-256
  dedupe.
- No secrets in the repository: `.env*` gitignored; plugin API keys are
  userConfig secrets in ZCode's private storage.
- Financial integrity: transactions are never deleted — amendments and voids
  are audited with reasons; append-only `audit_events` records actor, role,
  action, details and timestamp for every state change, login-adjacent event
  and report export.

## Rate limiting & hardening (status)
- Upload size/type limits implemented; per-key rate limiting is a documented
  follow-up (Vercel platform limits apply meanwhile).
- Server returns specific business errors (e.g. which explanation is missing)
  without leaking internals; unhandled errors are logged server-side only.

## Backups & recovery
- Neon branch/restore procedure: docs/operations/RUNBOOK.md (restore drill is a
  recurring manual test).
- Evidence files are content-addressed in R2 (SHA-256 in DB) — integrity is
  verifiable after any restore.
