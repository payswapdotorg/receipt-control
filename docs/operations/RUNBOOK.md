# Operations Runbook

## Environments
| Environment | URL | Notes |
|---|---|---|
| Production | https://receipt-control.vercel.app | Vercel project `receipt-control`, auto-deploy on push to `main` |
| Sandbox dev | http://localhost:3000 | same backend API; demo data |

## Deploy
1. Push to `main` (origin = github.com/payswapdotorg/receipt-control) — Vercel builds automatically.
2. Env vars (Vercel project settings): `DATABASE_URL` (Neon URI), `APP_URL`,
   `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_R2_ACCESS_KEY_ID`,
   `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `R2_BUCKET=payswap-evidence-prod`,
   `OPENROUTER_API_KEY` (+ optional `OPENROUTER_VISION_MODEL`).
3. Verify: `curl https://receipt-control.vercel.app/api/auth/me` → 401 JSON (API alive), then sign in on the web UI.

## Database migrations
```bash
export DATABASE_URL="postgresql://.../receipt?sslmode=require"
bun scripts/migrate.mjs     # applies pending files in db/migrations, records in _migrations
```
Schema changes are append-only SQL files named `NNNN_description.sql`. Review
in PR; never edit an applied migration — add a new one.

## Seeding (fresh environment)
```bash
bun scripts/seed.mjs        # idempotent: skips when a company exists
```

## Backups & restore drill (quarterly, MANDATORY)
1. Neon Console → project `sparkling-forest-44052051` → branch `br-misty-salad-auoc67q9`
   → create point-in-time restore branch.
2. Get the restore branch URI (roles → neondb_owner → reveal password).
3. Run against the restore branch: `bun scripts/acceptance.mjs http://<restore-host>` —
   record integrity must pass (acceptance queries real records).
4. R2 evidence: content-addressed (SHA-256 in `documents.sha256`) — verify a
   sample of objects round-trip (`GET /api/documents/{id}/download`).
5. Archive ledger CSV (`/api/reports/ledger?format=csv`) to the physical
   archive for the month; record the drill in docs/testing/ACCEPTANCE.md.

## Incident notes
- "Wrong URL scheme / connection parameters": a stale `DATABASE_URL` is being
  injected by the local sandbox shell — export the Neon URI explicitly before
  starting the dev server (handled in `.zscripts/dev.sh`).
- Neon project creation via API may hang; the database lives as a dedicated
  `receipt` database on branch `br-misty-salad-auoc67q9` (empty by design).

## User onboarding
1. Admin creates users (role per person) — password hashing automatic; ship
   initial password through a private channel; users change it (follow-up).
2. Workers install the PWA: open the site on the phone → "Add to home screen".
3. Finance creates an MCP key for the ZCode plugin (Keys → new) and stores it
   in the plugin settings on the reviewer's machine.
