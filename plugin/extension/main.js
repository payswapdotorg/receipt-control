/**
 * Receipt Control extension for ZCode's extension host (extension API ^1.0.0).
 *
 * Runs inside ZCode's single extension process. It surfaces live finance
 * signals from the authoritative backend and opens the Receipt Control view.
 * All data is fetched read-only with the user's API key; the extension never
 * writes financial records and never bypasses approval workflows.
 *
 * NOTE: the @zcode-dev/plugin-api package is types-only and not published to
 * public npm, so this file uses defensive capability checks instead of imports.
 * Backend connection details are injected at activation via ctx (settings).
 */
"use strict";

function resolveConfig(ctx) {
  try {
    const settings = ctx?.settings?.get?.("receipt-control") ?? {};
    return {
      apiUrl: (settings.api_url || process.env.RECEIPT_API_URL || "https://receipt-control.vercel.app").replace(/\/$/, ""),
      apiKey: settings.api_key || process.env.RECEIPT_API_TOKEN || "",
    };
  } catch {
    return { apiUrl: process.env.RECEIPT_API_URL || "https://receipt-control.vercel.app", apiKey: process.env.RECEIPT_API_TOKEN || "" };
  }
}

async function api(cfg, path) {
  const res = await fetch(`${cfg.apiUrl}${path}`, {
    headers: { Authorization: `Bearer ${cfg.apiKey}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Receipt Control API HTTP ${res.status}`);
  return res.json();
}

async function refreshStatus(ctx, cfg) {
  try {
    const summary = await api(cfg, "/api/reports/summary");
    const text = `RC: ${summary.pending_supervisor} sup / ${summary.pending_finance} fin pending`;
    if (ctx?.slots?.update) {
      await ctx.slots.update("pending-count", { text: text.slice(0, 40), tooltip: "Receipt Control pending approvals" });
    }
    return summary;
  } catch (err) {
    ctx?.log?.warn?.(`receipt-control status refresh failed: ${err.message}`);
    return null;
  }
}

export function activate(ctx) {
  ctx.log?.info?.("Receipt Control extension activating");
  const cfg = resolveConfig(ctx);
  try {
    ctx.commands?.register?.("receipt-control.openDashboard", async () => {
      const summary = await refreshStatus(ctx, cfg);
      if (ctx.views?.open) {
        await ctx.views.open("dashboard");
      }
      return summary ?? "Receipt Control dashboard (backend unreachable)";
    });
    ctx.commands?.register?.("receipt-control.pendingApprovals", async () => {
      const res = await api(cfg, "/api/expenses?queue=pending_supervisor&pageSize=10");
      return res.rows.map((r) => `${r.internal_id} · GHS ${r.amount} · ${r.supplier_display ?? r.supplier_name ?? "?"}`);
    });
    if (ctx.subscriptions) {
      ctx.subscriptions.push({ dispose() { ctx.log?.info?.("Receipt Control disposed"); } });
    }
    void refreshStatus(ctx, cfg);
    const timer = setInterval(() => void refreshStatus(ctx, cfg), 300000);
    if (timer.unref) timer.unref();
    ctx.log?.info?.("Receipt Control extension active");
  } catch (err) {
    ctx.log?.error?.(`Receipt Control activation error: ${err.message}`);
  }
}

export function deactivate() {
  /* nothing persistent */
}
