# ADR-003: ZCode Integration

Status: Accepted (based on verified source) · Date: 2026-12-03

## Verified facts (from zai-org/ZCode main, 2026-12-03)

- Plugins are install units with `plugin.json` (`.zcode-plugin/`, also
  `.claude-plugin/`, `.codex-plugin/` accepted).
- Plugin manifests support: `skills` (directory), `commands` (directory),
  `mcpServers` (stdio servers with `${ZCODE_PLUGIN_ROOT}`, `${user_config.*}`
  interpolation and `isolation`), `userConfig` (typed settings; secrets live in
  the user's private plugin-secrets file), and `ui.surfaces`.
- The extension architecture (`docs/plugins/extension-host.md`) adds an
  `extension` key: `engines.zcode` version range (host `EXTENSION_API_VERSION`
  is `1.0.0` at P1), `main` (extension process entry), `activationEvents`,
  `contributes.commands/views`; top-level `slots` for UI entries
  (`sidePane.launcher`, `composer.status`). Extensions run in a SINGLE shared
  process — the security docs themselves warn per-plugin grants are not a
  security boundary.
- `@zcode-dev/plugin-api` is types-only and not published to public npm
  (registry returns no versions); the README instructs `import type` usage.
- Official examples ship MCP servers as plain Node stdio scripts
  (e.g. android-emulator-plugin).

## Decision

1. **MCP-first.** The plugin's `mcp/server.mjs` is a stateless stdio proxy to
   the backend `/api/mcp`. All 16 business tools live in ONE place (the
   backend), authorized per user/role there. The plugin holds no records and
   cannot bypass approvals — matching the handoff's security requirements for a
   shared extension process.
2. **Extension view + slots.** `extension/main.js` registers the
   `receipt-control` view, two commands and a `sidePane.launcher` entry,
   against `engines.zcode: ^1.0.0`. Capability access is defensive (optional
   chaining) so the extension degrades gracefully on hosts with fewer
   capabilities.
3. **Skills and commands** encode the company's accounting procedures
   (verification, VAT documentation, month-end audit pack) and drive the same
   MCP tools — keeping procedures versioned with the code that executes them.
4. **Secrets**: the API key is a `userConfig` field, stored by ZCode in the
   user's private plugin-secrets file, never committed. Keys are created
   per-user in the dashboard (`POST /api/keys`) and are revocable.

## Consequences

- The plugin tracks the backend contract automatically (tools/list is served by
  the backend), so no plugin release is needed for new backend capabilities.
- Runtime verification inside ZCode desktop is outstanding (no host in this
  environment); the manifest follows the verified schema strictly and the MCP
  stdio server is verified end-to-end with real JSON-RPC traffic.
- Mobile/web remotes do not render slots/extension views (documented ZCode
  limitation) — worker access always goes through the PWA, never the plugin.
