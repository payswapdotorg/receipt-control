#!/usr/bin/env node
/**
 * Receipt Control MCP server (stdio) for the ZCode plugin.
 *
 * Thin, stateless proxy: implements the MCP JSON-RPC 2.0 stdio transport and
 * forwards tools/list and tools/call to the authoritative cloud backend
 * (/api/mcp). Financial authorization is enforced BY THE BACKEND against the
 * configured API key - this process holds no database credentials and keeps
 * no records. Plugin data is never authoritative.
 */
import readline from "node:readline";

const API_URL = (process.env.RECEIPT_API_URL || "https://receipt-control.vercel.app").replace(/\/$/, "");
const API_TOKEN = process.env.RECEIPT_API_TOKEN || "";

const SERVER_INFO = { name: "receipt-control", version: "1.0.0", title: "Receipt & Expense Control (Ghana)" };

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + "\n");
}

function rpcResult(id, result) {
  send({ jsonrpc: "2.0", id, result });
}
function rpcError(id, code, message) {
  send({ jsonrpc: "2.0", id, error: { code, message } });
}

async function backend(body) {
  if (!API_TOKEN) {
    throw new Error("RECEIPT_API_TOKEN is not configured. Set it in the plugin settings (an rcmcp_ key from the finance dashboard).");
  }
  const res = await fetch(`${API_URL}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${API_TOKEN}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || data.error) {
    throw new Error(data?.error?.message ?? `Backend HTTP ${res.status}`);
  }
  return data.result;
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line) => {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params = {} } = msg;
  if (id === undefined || id === null) return; // notification

  (async () => {
    try {
      switch (method) {
        case "initialize":
          rpcResult(id, {
            protocolVersion: params.protocolVersion ?? "2025-06-18",
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
            instructions:
              "Company receipt & expense operations. Every call is authorized on the backend against your role (worker/supervisor/finance/accountant/admin). AI-assisted outputs are suggestions with provenance, never authoritative accounting decisions.",
          });
          break;
        case "tools/list": {
          const result = await backend({ jsonrpc: "2.0", id: 1, method: "tools/list" });
          rpcResult(id, result);
          break;
        }
        case "tools/call": {
          const result = await backend({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: params.name, arguments: params.arguments ?? {} },
          });
          rpcResult(id, result);
          break;
        }
        case "ping":
          rpcResult(id, {});
          break;
        default:
          rpcError(id, -32601, `Method not found: ${method}`);
      }
    } catch (err) {
      rpcError(id, -32000, err.message);
    }
  })();
});

process.on("SIGINT", () => process.exit(0));
process.stderr.write(`[receipt-control] MCP stdio server -> ${API_URL}\n`);
