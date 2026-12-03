import { NextRequest, NextResponse } from "next/server";
import { HttpError, requireUser, audit, type SessionUser } from "@/lib/auth";
import { q } from "@/lib/db";
import {
  amendExpense, applyPhysical, applyTax, applyVerify, createExpense,
  getExpenseOr404, ledgerRows, listExpenses, monthOf, toCsv, validateExpenseInput,
  type ExpenseInput,
} from "@/lib/services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* ------------------------------ tool catalogue ----------------------------- */

const TOOLS = [
  {
    name: "receipts.submit", description: "Register an expenditure (worker or reviewer). Supports offline-generated internal IDs and idempotency keys.",
    inputSchema: { type: "object", properties: { expense: { type: "object", description: "ExpenseInput: transaction_date, description, amount, payment_method, evidence_type, supplier_id|supplier_name, project_id, category_id, quantity, unit, internal_id?, idempotency_key?, no_receipt_reason?, clarification?" } }, required: ["expense"] },
    roles: ["worker", "supervisor", "finance", "accountant", "admin"],
  },
  {
    name: "receipts.get", description: "Retrieve a transaction with all documents, approval history, tax assessment and AI suggestions by internal id or uuid.",
    inputSchema: { type: "object", properties: { id_or_internal_id: { type: "string" } }, required: ["id_or_internal_id"] },
    roles: ["worker", "supervisor", "finance", "accountant", "admin"],
  },
  {
    name: "receipts.search", description: "Search the receipt ledger with filters (month, queue, project, supplier, worker, evidence, statuses, text).",
    inputSchema: { type: "object", properties: { month: { type: "string" }, queue: { type: "string" }, q: { type: "string" }, project_id: { type: "string" }, supplier_id: { type: "string" }, evidence_type: { type: "string" }, page: { type: "number" } } },
    roles: ["supervisor", "finance", "accountant", "admin"],
  },
  {
    name: "receipts.update", description: "Amend a transaction (originals preserved, audited).", inputSchema: { type: "object", properties: { expense_id: { type: "string" }, changes: { type: "object" }, reason: { type: "string" } }, required: ["expense_id", "reason"] },
    roles: ["worker", "supervisor", "finance", "accountant", "admin"],
  },
  {
    name: "receipts.flag_exception", description: "Flag a transaction as an exception requiring professional tax review.", inputSchema: { type: "object", properties: { expense_id: { type: "string" }, note: { type: "string" } }, required: ["expense_id", "note"] },
    roles: ["finance", "accountant", "admin"],
  },
  {
    name: "receipts.generate_voucher", description: "Get the printable internal petty cash voucher URL for a no-receipt transaction.", inputSchema: { type: "object", properties: { expense_id: { type: "string" } }, required: ["expense_id"] },
    roles: ["worker", "supervisor", "finance", "accountant", "admin"],
  },
  { name: "suppliers.search", description: "Search the supplier registry.", inputSchema: { type: "object", properties: { query: { type: "string" } } }, roles: ["worker", "supervisor", "finance", "accountant", "admin"] },
  { name: "suppliers.get", description: "Supplier details by uuid.", inputSchema: { type: "object", properties: { supplier_id: { type: "string" } }, required: ["supplier_id"] }, roles: ["supervisor", "finance", "accountant", "admin"] },
  { name: "projects.list", description: "List projects and sites.", inputSchema: { type: "object", properties: {} }, roles: ["worker", "supervisor", "finance", "accountant", "admin"] },
  { name: "projects.get", description: "Project details with expenditure totals.", inputSchema: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"] }, roles: ["supervisor", "finance", "accountant", "admin"] },
  { name: "expenses.pending_approval", description: "Transactions awaiting supervisor or finance verification.", inputSchema: { type: "object", properties: { stage: { type: "string", enum: ["supervisor", "finance"] } }, required: ["stage"] }, roles: ["supervisor", "finance", "accountant", "admin"] },
  { name: "expenses.approve", description: "Approve at supervisor (operational) or finance stage with a written comment.", inputSchema: { type: "object", properties: { expense_id: { type: "string" }, stage: { type: "string", enum: ["supervisor", "finance"] }, comment: { type: "string" } }, required: ["expense_id", "stage", "comment"] }, roles: ["supervisor", "finance", "accountant", "admin"] },
  { name: "expenses.reject", description: "Return or reject at supervisor or finance stage with a written comment (decision: return|reject).", inputSchema: { type: "object", properties: { expense_id: { type: "string" }, stage: { type: "string", enum: ["supervisor", "finance"] }, decision: { type: "string", enum: ["return", "reject"] }, comment: { type: "string" } }, required: ["expense_id", "stage", "decision", "comment"] }, roles: ["supervisor", "finance", "accountant", "admin"] },
  { name: "audit.generate_monthly_ledger", description: "Complete monthly receipt ledger (JSON or CSV).", inputSchema: { type: "object", properties: { month: { type: "string" }, format: { type: "string", enum: ["json", "csv"] } } }, roles: ["finance", "accountant", "admin"] },
  { name: "audit.generate_missing_documents_report", description: "Missing supplier invoices and/or missing physical originals report.", inputSchema: { type: "object", properties: { month: { type: "string" } } }, roles: ["finance", "accountant", "admin"] },
  { name: "audit.generate_audit_pack", description: "Audit pack manifest: registers, exception reports, evidence and voucher links, filing index.", inputSchema: { type: "object", properties: { month: { type: "string" } } }, roles: ["finance", "accountant", "admin"] },
];

/* -------------------------------- dispatch --------------------------------- */

async function resolveExpense(user: SessionUser, idOrInternal: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrInternal);
  const rows = await q<{ id: string }>(
    isUuid
      ? `select id from expenses where id = $1 and company_id = $2`
      : `select id from expenses where internal_id = $1 and company_id = $2`,
    [idOrInternal, user.company_id],
  );
  if (rows.length === 0) throw new HttpError(404, "Transaction not found");
  return rows[0].id;
}

async function callTool(user: SessionUser, name: string, args: Record<string, unknown>): Promise<unknown> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new HttpError(400, `Unknown tool "${name}"`);
  if (!tool.roles.includes(user.role)) throw new HttpError(403, `Role "${user.role}" may not call ${name}`);

  switch (name) {
    case "receipts.submit": {
      const input = validateExpenseInput(args.expense as Partial<ExpenseInput>);
      return createExpense(user, input, "api");
    }
    case "receipts.get": {
      const id = await resolveExpense(user, String(args.id_or_internal_id));
      const expense = await getExpenseOr404(user, id);
      if (user.role === "worker" && expense.worker_id !== user.id) throw new HttpError(403, "Workers may only view their own submissions");
      return { expense };
    }
    case "receipts.search":
      return listExpenses(user, {
        month: args.month as string | undefined, queue: args.queue as string | undefined,
        q: args.q as string | undefined, project_id: args.project_id as string | undefined,
        supplier_id: args.supplier_id as string | undefined, evidence_type: args.evidence_type as string | undefined,
        page: Number(args.page ?? 1), pageSize: 25,
      });
    case "receipts.update": {
      const id = await resolveExpense(user, String(args.expense_id));
      return amendExpense(user, id, (args.changes ?? {}) as Partial<ExpenseInput>, String(args.reason ?? ""));
    }
    case "receipts.flag_exception": {
      const id = await resolveExpense(user, String(args.expense_id));
      const note = String(args.note ?? "");
      if (note.trim().length < 5) throw new HttpError(400, "An exception note is required");
      await q(`update expenses set tax_status = 'exception_review', updated_by = $1, updated_at = now() where id = $2`, [user.id, id]);
      await audit(user.company_id, id, user.id, "expense.flag_exception", { note, via: "mcp" });
      return getExpenseOr404(user, id);
    }
    case "receipts.generate_voucher": {
      const id = await resolveExpense(user, String(args.expense_id));
      const base = process.env.APP_URL ?? "https://receipt-control.vercel.app";
      return { voucher_print_url: `${base}/api/expenses/${id}/print/voucher` };
    }
    case "suppliers.search":
      return { suppliers: await q(`select id, name, supplier_type, vat_status, phone, verified from suppliers where company_id = $1 and ($2 = '' or lower(name) like '%' || $2 || '%') order by name limit 50`, [user.company_id, String(args.query ?? "").toLowerCase()]) };
    case "suppliers.get": {
      const rows = await q(`select * from suppliers where id = $1 and company_id = $2`, [args.supplier_id, user.company_id]);
      if (rows.length === 0) throw new HttpError(404, "Supplier not found");
      return { supplier: rows[0] };
    }
    case "projects.list":
      return { projects: await q(`select id, code, name, status, company_wide from projects where company_id = $1 order by code`, [user.company_id]) };
    case "projects.get": {
      const rows = await q(`select p.*, u.name as manager_name from projects p left join users u on u.id = p.manager_id where p.id = $1 and p.company_id = $2`, [args.project_id, user.company_id]);
      if (rows.length === 0) throw new HttpError(404, "Project not found");
      const totals = await q<{ n: number; total: string }>(`select count(*)::int as n, coalesce(sum(amount),0)::text as total from expenses where project_id = $1 and not voided`, [args.project_id]);
      return { project: rows[0], expenditure: { transactions: totals[0]?.n ?? 0, total: totals[0]?.total ?? "0" } };
    }
    case "expenses.pending_approval":
      return listExpenses(user, { queue: args.stage === "finance" ? "pending_finance" : "pending_supervisor", pageSize: 50 });
    case "expenses.approve": {
      const id = await resolveExpense(user, String(args.expense_id));
      const stage = args.stage === "finance" ? "finance" : "operational";
      return { expense: await applyVerify(user, id, stage, "approve", String(args.comment ?? "")) };
    }
    case "expenses.reject": {
      const id = await resolveExpense(user, String(args.expense_id));
      const stage = args.stage === "finance" ? "finance" : "operational";
      const decision = args.decision === "reject" ? "reject" : "return";
      return { expense: await applyVerify(user, id, stage, decision, String(args.comment ?? "")) };
    }
    case "audit.generate_monthly_ledger": {
      const month = monthOf(args.month as string | undefined);
      const rows = await ledgerRows(user, month);
      return args.format === "csv"
        ? { month, csv: toCsv(rows) }
        : { month, count: rows.length, rows };
    }
    case "audit.generate_missing_documents_report": {
      const month = monthOf(args.month as string | undefined);
      const missing = await q(
        `select e.internal_id, e.transaction_date, coalesce(s.name, e.supplier_name, '(unidentified)') as supplier,
                e.description, e.amount, e.evidence_type, e.physical_status
         from expenses e left join suppliers s on s.id = e.supplier_id
         where e.company_id = $1 and not e.voided and date_trunc('month', e.transaction_date) = date_trunc('month', $2::date)
           and ((e.supplier_invoice_number is null and e.supplier_receipt_number is null) or e.physical_status in ('original_expected','missing'))
         order by e.transaction_date`,
        [user.company_id, `${month}-01`],
      );
      return { month, missing_documents: missing };
    }
    case "audit.generate_audit_pack": {
      const month = monthOf(args.month as string | undefined);
      return {
        month,
        ledger: await ledgerRows(user, month),
        note: "Full audit pack manifest (evidence + voucher links, exception registers) is at GET /api/reports/audit-pack?month=...; assemble client-side.",
      };
    }
    default:
      throw new HttpError(400, `Tool "${name}" not implemented`);
  }
}

/* ------------------------------ JSON-RPC handler --------------------------- */

export async function POST(req: NextRequest) {
  const rpcId = (await req.json().catch(() => null)) as { id?: unknown; method?: string; params?: Record<string, unknown> } | null;
  try {
    if (!rpcId || typeof rpcId.method !== "string") {
      return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } }, { status: 400 });
    }
    const { method, id, params = {} } = rpcId;

    if (method === "initialize") {
      return NextResponse.json({
        jsonrpc: "2.0", id,
        result: {
          protocolVersion: "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "receipt-control", version: "1.0.0", title: "Receipt & Expense Control (Ghana)" },
          instructions: "Business operations for the company receipt ledger. Every call is authorized against the authenticated user; workers see only their own submissions. AI/accounting outputs are suggestions with provenance, never authoritative.",
        },
      });
    }
    if (method === "notifications/initialized") {
      return NextResponse.json({ jsonrpc: "2.0", id, result: {} });
    }
    if (method === "tools/list") {
      return NextResponse.json({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    }
    if (method === "tools/call") {
      const name = String(params.name ?? "");
      const args = (params.arguments ?? {}) as Record<string, unknown>;
      const user = await requireUser(req.headers.get("authorization"));
      try {
        const result = await callTool(user, name, args);
        return NextResponse.json({
          jsonrpc: "2.0", id,
          result: { content: [{ type: "text", text: JSON.stringify(result, null, 1) }], isError: false },
        });
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 500;
        return NextResponse.json({
          jsonrpc: "2.0", id,
          result: { content: [{ type: "text", text: `Tool error (HTTP ${status}): ${(err as Error).message}` }], isError: true },
        });
      }
    }
    if (method === "ping") {
      return NextResponse.json({ jsonrpc: "2.0", id, result: {} });
    }
    return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } }, { status: 200 });
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    return NextResponse.json(
      { jsonrpc: "2.0", id: rpcId?.id ?? null, error: { code: status === 401 ? -32001 : -32000, message: (err as Error).message } },
      { status },
    );
  }
}

export async function GET() {
  return NextResponse.json({
    server: "receipt-control",
    transport: "streamable-http (JSON-RPC 2.0 via POST)",
    auth: "Authorization: Bearer <MCP key or session token>",
    tools: TOOLS.map((t) => ({ name: t.name, description: t.description, roles: t.roles })),
  });
}
