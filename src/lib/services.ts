import { q, sql } from "./db";
import { HttpError, audit, type Role, type SessionUser } from "./auth";
import { newInternalId, isValidInternalId, sha256Hex } from "./ids";
import { putObject, buildObjectKey, r2Configured, getObject } from "./r2";

/* ------------------------------- validation ------------------------------- */

export const EVIDENCE_TYPES = ["vat_invoice","electronic_invoice","ordinary_receipt","handwritten_receipt","no_receipt","incomplete_receipt","unclear_receipt"] as const;
export const PAYMENT_METHODS = ["cash","momo","bank_transfer","cheque","card","other"] as const;
export const DOC_TYPES = ["vat_invoice","electronic_invoice","supplier_receipt","handwritten_receipt","petty_voucher","payment_confirmation","delivery_note","waybill","purchase_order","material_request","site_acknowledgment","photo","other"] as const;

export type ExpenseInput = {
  project_id?: string | null;
  category_id?: string | null;
  supplier_id?: string | null;
  supplier_name?: string | null;
  supplier_phone?: string | null;
  supplier_location?: string | null;
  transaction_date: string;
  description: string;
  quantity?: number;
  unit?: string;
  unit_price?: number | null;
  amount: number;
  currency?: string;
  payment_method: string;
  payment_reference?: string | null;
  supplier_invoice_number?: string | null;
  supplier_receipt_number?: string | null;
  evidence_type: string;
  no_receipt_reason?: string | null;
  clarification?: string | null;
  goods_received?: boolean;
  supplier_ack?: boolean;
  internal_id?: string; // may be generated offline by the worker device
  idempotency_key?: string | null;
};

function req(cond: unknown, message: string): asserts cond {
  if (!cond) throw new HttpError(400, message);
}

function num(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function validateExpenseInput(b: Partial<ExpenseInput>): ExpenseInput {
  req(b.transaction_date && /^\d{4}-\d{2}-\d{2}$/.test(b.transaction_date), "transaction_date (YYYY-MM-DD) is required");
  req(b.description && String(b.description).trim().length >= 3, "A detailed purchase description is required (min 3 chars)");
  req(b.amount !== undefined && Number(b.amount) > 0, "amount must be a positive number");
  req(b.payment_method && PAYMENT_METHODS.includes(b.payment_method as never), `payment_method must be one of: ${PAYMENT_METHODS.join(", ")}`);
  req(b.evidence_type && EVIDENCE_TYPES.includes(b.evidence_type as never), `evidence_type must be one of: ${EVIDENCE_TYPES.join(", ")}`);

  if (b.evidence_type === "no_receipt") {
    req(b.no_receipt_reason && String(b.no_receipt_reason).trim().length >= 10,
      "When no supplier receipt was issued, an explanation (min 10 chars) is required for the internal voucher");
    // Flag instead of reject: the voucher carries "(to be completed)" and finance chases the payee identity (brief s.4.2).
    if (!b.supplier_name && !b.supplier_id) b.supplier_name = "(unidentified payee)";
  }
  if (["incomplete_receipt", "unclear_receipt"].includes(b.evidence_type ?? "")) {
    req(b.clarification && String(b.clarification).trim().length >= 10,
      "Incomplete or unclear receipts require a written explanation of what was purchased, from whom and for which project");
  }
  if (b.evidence_type === "vat_invoice") {
    req(b.supplier_invoice_number || b.supplier_receipt_number, "A VAT invoice must carry its invoice number");
  }
  if (b.internal_id) req(isValidInternalId(b.internal_id), "internal_id format must be EXP-YYYY-XXXXXXXXXXXX (Crockford base32)");
  return b as ExpenseInput;
}

/* ------------------------------ duplicate hints ---------------------------- */

export async function duplicateCheck(
  companyId: string,
  input: ExpenseInput,
): Promise<{ similar: { internal_id: string; description: string; amount: string; transaction_date: string }[] }> {
  const rows = await q(
    `select internal_id, description, amount, transaction_date from expenses
     where company_id = $1 and not voided and transaction_date between $2::date - interval '3 days' and $2::date + interval '3 days'
       and amount between ($3::numeric) * 0.999 and ($3::numeric) * 1.001
       and (supplier_id = $4 or (supplier_id is null and lower(coalesce(supplier_name,'')) = lower(coalesce($5,''))))
     limit 5`,
    [companyId, input.transaction_date, input.amount, input.supplier_id ?? null, input.supplier_name ?? null],
  );
  return { similar: rows };
}

/* ------------------------------- create ----------------------------------- */

export async function createExpense(
  user: SessionUser,
  input: ExpenseInput,
  source: "pwa" | "sync" | "api" = "pwa",
): Promise<{ expense: Record<string, unknown>; warnings: string[] }> {
  // idempotency: same offline submission retried must not create a second record
  if (input.idempotency_key) {
    const existing = await q(`select * from expenses where idempotency_key = $1`, [input.idempotency_key]);
    if (existing.length > 0) {
      return { expense: existing[0], warnings: ["idempotent-replay: existing transaction returned, no duplicate created"] };
    }
  }
  let internalId = input.internal_id;
  if (internalId) {
    const clash = await q(`select id from expenses where internal_id = $1`, [internalId]);
    req(clash.length === 0, `internal_id ${internalId} already exists - generate a new one for this submission`);
  } else {
    internalId = newInternalId();
  }

  const warnings: string[] = [];
  if (!input.supplier_id && !input.supplier_name) warnings.push("supplier unidentified: record the actual person/business paid where possible");
  if (!input.category_id) warnings.push("category not set: finance/accountant should assign the accounting category");
  if (String(input.description ?? "").trim().split(/\s+/).length < 3) warnings.push("description is short; auditors rejected receipts like 'Materials' without detail");
  if (input.evidence_type === "no_receipt") warnings.push("no supplier receipt: internal petty cash voucher required and finance review mandatory");
  if (["incomplete_receipt", "unclear_receipt"].includes(input.evidence_type)) warnings.push("receipt flagged as incomplete/unclear: attach supporting evidence (delivery note, photos) where available");
  if (input.currency && input.currency !== "GHS") warnings.push(`currency ${input.currency} differs from company default GHS`);

  const dup = await duplicateCheck(user.company_id, input);
  if (dup.similar.length > 0) warnings.push(`possible duplicate: ${dup.similar.length} similar transaction(s) found near this date/amount/supplier`);

  // VAT books are kept separate from evidence classification
  let taxStatus = "not_assessed";
  if (input.evidence_type === "vat_invoice") taxStatus = "pending_review";
  if (["ordinary_receipt", "handwritten_receipt", "no_receipt", "incomplete_receipt", "unclear_receipt"].includes(input.evidence_type)) {
    taxStatus = "vat_invoice_missing";
  }

  const rows = await q(
    `insert into expenses (
       internal_id, company_id, project_id, category_id, worker_id, supplier_id,
       supplier_name, supplier_phone, supplier_location,
       transaction_date, description, quantity, unit, unit_price, amount, currency,
       payment_method, payment_reference, supplier_invoice_number, supplier_receipt_number,
       evidence_type, tax_status, no_receipt_reason, clarification,
       goods_received, supplier_ack, idempotency_key, created_by, updated_by
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$28)
     returning *`,
    [
      internalId, user.company_id, input.project_id ?? null, input.category_id ?? null, user.id, input.supplier_id ?? null,
      input.supplier_name ?? null, input.supplier_phone ?? null, input.supplier_location ?? null,
      input.transaction_date, String(input.description).trim(), num(input.quantity) ?? 1, input.unit ?? "unit", num(input.unit_price), num(input.amount)!, input.currency ?? "GHS",
      input.payment_method, input.payment_reference ?? null, input.supplier_invoice_number ?? null, input.supplier_receipt_number ?? null,
      input.evidence_type, taxStatus, input.no_receipt_reason ?? null, input.clarification ?? null,
      Boolean(input.goods_received), Boolean(input.supplier_ack), input.idempotency_key ?? null, user.id,
    ],
  );
  const expense = rows[0];
  await audit(user.company_id, expense.id, user.id, "expense.created", {
    internal_id: internalId,
    evidence_type: input.evidence_type,
    amount: input.amount,
    source,
  });
  return { expense, warnings };
}

/* -------------------------------- read ------------------------------------ */

export type ListFilters = {
  month?: string; from?: string; to?: string;
  queue?: string; project_id?: string; supplier_id?: string; worker_id?: string; category_id?: string;
  evidence_type?: string; tax_status?: string; physical_status?: string; finance_status?: string; operational_status?: string;
  q?: string; page?: number; pageSize?: number; mine?: boolean;
};

const QUEUE_SQL: Record<string, string> = {
  pending_supervisor: `e.operational_status = 'pending_supervisor'`,
  pending_finance: `e.finance_status = 'pending_review'`,
  pending_tax: `e.tax_status in ('pending_review','not_assessed') and e.finance_status = 'approved'`,
  missing_originals: `e.physical_status in ('original_expected','missing')`,
  missing_invoice: `e.supplier_invoice_number is null and e.supplier_receipt_number is null`,
  unverified: `e.tax_status = 'vat_invoice_missing'`,
  exceptions: `(e.physical_status = 'missing' or e.finance_status = 'returned' or e.operational_status = 'returned' or e.tax_status = 'exception_review')`,
};

export async function listExpenses(user: SessionUser, f: ListFilters): Promise<{ rows: Record<string, unknown>[]; total: number; page: number; pageSize: number }> {
  const params: unknown[] = [user.company_id];
  const conds = ["e.company_id = $1", "not e.voided"];
  if (f.mine) { params.push(user.id); conds.push(`e.worker_id = $${params.length}`); }
  if (f.month && /^\d{4}-\d{2}$/.test(f.month)) { params.push(`${f.month}-01`); conds.push(`date_trunc('month', e.transaction_date) = date_trunc('month', $${params.length}::date)`); }
  if (f.from) { params.push(f.from); conds.push(`e.transaction_date >= $${params.length}::date`); }
  if (f.to) { params.push(f.to); conds.push(`e.transaction_date <= $${params.length}::date`); }
  if (f.queue && QUEUE_SQL[f.queue]) conds.push(QUEUE_SQL[f.queue]);
  for (const [key, col] of [["project_id", "e.project_id"], ["supplier_id", "e.supplier_id"], ["worker_id", "e.worker_id"], ["category_id", "e.category_id"], ["evidence_type", "e.evidence_type"], ["tax_status", "e.tax_status"], ["physical_status", "e.physical_status"], ["finance_status", "e.finance_status"], ["operational_status", "e.operational_status"]] as const) {
    const v = (f as Record<string, string | undefined>)[key];
    if (v) { params.push(v); conds.push(`${col} = $${params.length}`); }
  }
  if (f.q) {
    params.push(`%${f.q.toLowerCase()}%`);
    const n = params.length;
    conds.push(`(lower(e.internal_id) like $${n} or lower(e.description) like $${n} or lower(coalesce(e.supplier_name,'')) like $${n} or lower(coalesce(s.name,'')) like $${n} or lower(coalesce(e.supplier_invoice_number,'')) like $${n} or lower(coalesce(e.payment_reference,'')) like $${n})`);
  }

  const pageSize = Math.min(Math.max(f.pageSize ?? 50, 1), 200);
  const page = Math.max(f.page ?? 1, 1);
  params.push(pageSize);
  const lim = `$${params.length}`;
  params.push((page - 1) * pageSize);
  const off = `$${params.length}`;

  const rows = await q(
    `select e.*, p.code as project_code, p.name as project_name, s.name as supplier_display,
            s.vat_status as supplier_vat_status, s.supplier_type as supplier_type,
            c.code as category_code, c.name as category_name, c.account_code,
            u.name as worker_name,
            (select count(*)::int from documents d where d.expense_id = e.id) as document_count,
            (select count(*)::int from documents d where d.expense_id = e.id and d.doc_type = 'petty_voucher') as voucher_count
     from expenses e
     left join projects p on p.id = e.project_id
     left join suppliers s on s.id = e.supplier_id
     left join expense_categories c on c.id = e.category_id
     left join users u on u.id = e.worker_id
     where ${conds.join(" and ")}
     order by e.transaction_date desc, e.created_at desc
     limit ${lim} offset ${off}`,
    params,
  );
  const totals = await q<{ total: number }>(
    `select count(*)::int as total from expenses e
     left join suppliers s on s.id = e.supplier_id
     where ${conds.join(" and ")}`,
    params.slice(0, params.length - 2),
  );
  return { rows, total: totals[0]?.total ?? 0, page, pageSize };
}

export async function getExpenseOr404(user: SessionUser, id: string): Promise<Record<string, unknown>> {
  const rows = await q(
    `select e.*, p.code as project_code, p.name as project_name, s.name as supplier_display,
            s.vat_status as supplier_vat_status, s.supplier_type as supplier_type, s.phone as supplier_phone_reg,
            s.address as supplier_address, c.code as category_code, c.name as category_name, c.account_code,
            u.name as worker_name
     from expenses e
     left join projects p on p.id = e.project_id
     left join suppliers s on s.id = e.supplier_id
     left join expense_categories c on c.id = e.category_id
     left join users u on u.id = e.worker_id
     where e.id = $1 and e.company_id = $2`,
    [id, user.company_id],
  );
  if (rows.length === 0) throw new HttpError(404, "Transaction not found");
  const expense = rows[0];
  expense.documents = await q(
    `select id, doc_type, origin, original_filename, mime_type, size_bytes, sha256, uploaded_at, uploaded_by,
            verification_status, comments from documents where expense_id = $1 order by uploaded_at`,
    [id],
  );
  expense.audit_history = await q(
    `select a.id, a.action, a.details, a.at, u.name as actor_name, u.role as actor_role
     from audit_events a left join users u on u.id = a.actor_id
     where a.expense_id = $1 order by a.at asc`,
    [id],
  );
  expense.ai_suggestions = await q(
    `select id, kind, payload, confidence, model, note, created_at from ai_suggestions where expense_id = $1 order by created_at desc`,
    [id],
  );
  return expense;
}

/* ------------------------------- workflow --------------------------------- */

function canSee(user: SessionUser): boolean {
  return user.role !== "worker";
}

export async function applyVerify(user: SessionUser, expenseId: string, stage: "operational" | "finance", decision: "approve" | "return" | "reject", comment: string) {
  const rows = await q(`select * from expenses where id = $1 and company_id = $2`, [expenseId, user.company_id]);
  req(rows.length > 0, "Transaction not found");
  const e = rows[0];
  req(!e.voided, "Transaction is voided");
  req(comment && comment.trim().length >= 3, "A written comment is required for every approval, return or rejection");
  if (stage === "operational") {
    req(["supervisor", "admin"].includes(user.role), "Only site supervisors (or an administrator) may perform operational verification");
    req(e.worker_id !== user.id, "A worker must never approve their own expense");
    req(e.operational_status === "pending_supervisor", `Operational status is ${e.operational_status}, expected pending_supervisor`);
    const next = decision === "approve" ? "verified" : decision === "return" ? "returned" : "rejected";
    await q(`update expenses set operational_status = $1, updated_by = $2, updated_at = now() where id = $3`, [next, user.id, expenseId]);
  } else {
    req(["finance", "admin"].includes(user.role), "Only finance officers (or an administrator) may perform finance review");
    req(e.worker_id !== user.id, "A worker must never approve their own expense");
    req(e.finance_status === "pending_review", `Finance status is ${e.finance_status}, expected pending_review`);
    req(e.operational_status === "verified", "Operational verification by the site supervisor must happen before finance approval");
    const next = decision === "approve" ? "approved" : decision === "return" ? "returned" : "rejected";
    await q(`update expenses set finance_status = $1, updated_by = $2, updated_at = now() where id = $3`, [next, user.id, expenseId]);
  }
  await audit(user.company_id, expenseId, user.id, `${stage}_verification.${decision}`, { comment, decision, stage });
  return getExpenseOr404(user, expenseId);
}

export async function applyTax(user: SessionUser, expenseId: string, body: {
  tax_status?: string; income_tax_status?: string; vat_invoice_number?: string | null; vat_invoice_date?: string | null;
  vat_taxable_amount?: number | null; vat_amount?: number | null; note: string;
}) {
  req(["accountant", "admin"].includes(user.role), "Tax assessment is reserved to the accountant / tax reviewer");
  const rows = await q(`select * from expenses where id = $1 and company_id = $2`, [expenseId, user.company_id]);
  req(rows.length > 0, "Transaction not found");
  req(body.note && body.note.trim().length >= 3, "A documented reason is required for every tax assessment");
  const TAX = ["not_assessed","pending_review","vat_invoice_verified","vat_invoice_missing","vat_claim_not_eligible","vat_claim_approved","exception_review"];
  const ITX = ["not_assessed","deductible","not_deductible","pending_professional_review"];
  if (body.tax_status) req(TAX.includes(body.tax_status), `tax_status must be one of ${TAX.join(", ")}`);
  if (body.income_tax_status) req(ITX.includes(body.income_tax_status), `income_tax_status must be one of ${ITX.join(", ")}`);
  await q(
    `update expenses set
       tax_status = coalesce($1, tax_status),
       income_tax_status = coalesce($2, income_tax_status),
       vat_invoice_number = coalesce($3, vat_invoice_number),
       vat_invoice_date = coalesce($4::date, vat_invoice_date),
       vat_taxable_amount = coalesce($5, vat_taxable_amount),
       vat_amount = coalesce($6, vat_amount),
       updated_by = $7, updated_at = now()
     where id = $8`,
    [body.tax_status ?? null, body.income_tax_status ?? null, body.vat_invoice_number ?? null, body.vat_invoice_date ?? null,
     num(body.vat_taxable_amount), num(body.vat_amount), user.id, expenseId],
  );
  await audit(user.company_id, expenseId, user.id, "tax.assessment", { ...body });
  return getExpenseOr404(user, expenseId);
}

export async function applyPhysical(user: SessionUser, expenseId: string, body: { physical_status: string; filing_location?: string | null; note?: string }) {
  req(["finance", "admin"].includes(user.role), "Physical document tracking is managed by finance");
  const P = ["original_expected","original_received","matched","filed","missing","exception_documented","not_required"];
  req(P.includes(body.physical_status), `physical_status must be one of ${P.join(", ")}`);
  req(body.note || body.physical_status !== "exception_documented", "An exception note is required when documenting a missing original as an exception");
  await q(
    `update expenses set physical_status = $1, filing_location = coalesce($2, filing_location), updated_by = $3, updated_at = now() where id = $4`,
    [body.physical_status, body.filing_location ?? null, user.id, expenseId],
  );
  await audit(user.company_id, expenseId, user.id, "physical.status", { ...body });
  return getExpenseOr404(user, expenseId);
}

export async function amendExpense(user: SessionUser, expenseId: string, changes: Partial<ExpenseInput>, reason: string) {
  req(reason && reason.trim().length >= 5, "An amendment reason is required; the original evidence is preserved and the change is audited");
  const rows = await q(`select * from expenses where id = $1 and company_id = $2`, [expenseId, user.company_id]);
  req(rows.length > 0, "Transaction not found");
  const e = rows[0];
  const isOwnerPending = e.worker_id === user.id && e.operational_status === "pending_supervisor" && e.finance_status === "pending_review";
  req(isOwnerPending || canSee(user), "You may not amend this transaction");
  if (!isOwnerPending) {
    req(!e.legal_hold, "Transaction is under legal hold; no amendments permitted");
  }
  const editable: (keyof ExpenseInput)[] = ["description", "quantity", "unit", "unit_price", "amount", "payment_reference", "supplier_name", "supplier_phone", "supplier_location", "category_id", "project_id", "clarification", "no_receipt_reason", "transaction_date", "supplier_invoice_number", "supplier_receipt_number"];
  const updates: string[] = [];
  const params: unknown[] = [];
  for (const k of editable) {
    if (changes[k] !== undefined) {
      params.push(k === "amount" || k === "unit_price" || k === "quantity" ? num(changes[k]) : changes[k]);
      const col = k === "amount" ? "amount" : k;
      updates.push(`${col} = $${params.length}`);
    }
  }
  req(updates.length > 0, "No editable fields supplied");
  params.push(user.id, expenseId);
  await q(`update expenses set ${updates.join(", ")}, updated_by = $${params.length - 1}, updated_at = now() where id = $${params.length}`, params);
  await audit(user.company_id, expenseId, user.id, "expense.amended", { reason, changes: Object.keys(changes) });
  return getExpenseOr404(user, expenseId);
}

/* ------------------------------- documents -------------------------------- */

const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

export async function addDocument(user: SessionUser, expenseId: string, file: File, docType: string, origin: string, comments?: string) {
  req(DOC_TYPES.includes(docType as never), `doc_type must be one of: ${DOC_TYPES.join(", ")}`);
  req(["supplier_issued", "company_issued", "unknown"].includes(origin), "origin must be supplier_issued, company_issued or unknown");
  req(ALLOWED_MIME.includes(file.type), `File type ${file.type || "unknown"} not allowed (jpeg/png/webp/heic/pdf only)`);
  req(file.size > 0 && file.size <= 12 * 1024 * 1024, "File must be between 1 byte and 12 MB");
  const exp = await q(`select id, company_id, internal_id from expenses where id = $1 and company_id = $2`, [expenseId, user.company_id]);
  req(exp.length > 0, "Transaction not found");
  req(r2Configured(), "Object storage is not configured");

  const buf = Buffer.from(await file.arrayBuffer());
  const hash = sha256Hex(buf);
  const dup = await q(`select id from documents where expense_id = $1 and sha256 = $2`, [expenseId, hash]);
  if (dup.length > 0) return { document: dup[0], duplicate: true };

  const key = buildObjectKey(user.company_id, expenseId, file.name || "upload");
  await putObject(key, buf, file.type);

  const rows = await q(
    `insert into documents (expense_id, company_id, doc_type, origin, file_key, original_filename, mime_type, size_bytes, sha256, uploaded_by, comments)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
    [expenseId, user.company_id, docType, origin, key, file.name ?? null, file.type, buf.length, hash, user.id, comments ?? null],
  );
  await audit(user.company_id, expenseId, user.id, "document.uploaded", { doc_type: docType, origin, sha256: hash, filename: file.name });
  return { document: rows[0], duplicate: false };
}

export async function readDocumentForUser(user: SessionUser, documentId: string): Promise<{ key: string; mime: string | null; filename: string | null }> {
  const rows = await q(
    `select d.*, e.worker_id from documents d join expenses e on e.id = d.expense_id
     where d.id = $1 and d.company_id = $2`,
    [documentId, user.company_id],
  );
  req(rows.length > 0, "Document not found");
  const d = rows[0];
  if (user.role === "worker" && d.worker_id !== user.id) throw new HttpError(403, "Workers may only access documents of their own submissions");
  return { key: d.file_key, mime: d.mime_type, filename: d.original_filename };
}

export async function readObject(key: string): Promise<Buffer> {
  return getObject(key);
}

/* -------------------------------- reports --------------------------------- */

export async function reportSummary(user: SessionUser, month: string) {
  const first = `${month}-01`;
  const countOf = async (query: string, params: unknown[]) => (await q<{ n: number }>(query, params))[0]?.n ?? 0;
  const scope = `company_id = $1 and not voided and date_trunc('month', transaction_date) = date_trunc('month', $2::date)`;
  return {
    month,
    total_expenses: (await q<{ total: string }>(`select coalesce(sum(amount),0)::text as total from expenses where ${scope}`, [user.company_id, first]))[0]?.total ?? "0",
    count_submitted: await countOf(`select count(*)::int as n from expenses where ${scope}`, [user.company_id, first]),
    pending_supervisor: await countOf(`select count(*)::int as n from expenses where ${scope} and operational_status = 'pending_supervisor'`, [user.company_id, first]),
    pending_finance: await countOf(`select count(*)::int as n from expenses where ${scope} and finance_status = 'pending_review'`, [user.company_id, first]),
    pending_tax: await countOf(`select count(*)::int as n from expenses where ${scope} and tax_status in ('pending_review','not_assessed') and finance_status='approved'`, [user.company_id, first]),
    missing_invoice: await countOf(`select count(*)::int as n from expenses where ${scope} and supplier_invoice_number is null and supplier_receipt_number is null`, [user.company_id, first]),
    missing_originals: await countOf(`select count(*)::int as n from expenses where ${scope} and physical_status in ('original_expected','missing')`, [user.company_id, first]),
    unverified: await countOf(`select count(*)::int as n from expenses where ${scope} and tax_status = 'vat_invoice_missing'`, [user.company_id, first]),
    petty_cash: await countOf(`select count(*)::int as n from expenses where ${scope} and evidence_type = 'no_receipt'`, [user.company_id, first]),
    by_project: await q(`select coalesce(p.code,'(company-wide)') as project, count(*)::int as n, coalesce(sum(e.amount),0)::text as total
      from expenses e left join projects p on p.id = e.project_id
      where e.company_id = $1 and not e.voided and date_trunc('month', e.transaction_date) = date_trunc('month', $2::date) group by 1 order by sum(e.amount) desc`, [user.company_id, first]),
    by_category: await q(`select coalesce(c.code,'(uncategorized)') as category, count(*)::int as n, coalesce(sum(e.amount),0)::text as total
      from expenses e left join expense_categories c on c.id = e.category_id
      where e.company_id = $1 and not e.voided and date_trunc('month', e.transaction_date) = date_trunc('month', $2::date) group by 1 order by sum(e.amount) desc`, [user.company_id, first]),
    by_supplier: await q(`select coalesce(s.name, e.supplier_name, '(unidentified)') as supplier, count(*)::int as n, coalesce(sum(e.amount),0)::text as total
      from expenses e left join suppliers s on s.id = e.supplier_id
      where e.company_id = $1 and not e.voided and date_trunc('month', e.transaction_date) = date_trunc('month', $2::date) group by 1 order by sum(e.amount) desc limit 15`, [user.company_id, first]),
  };
}

export async function ledgerRows(user: SessionUser, month: string): Promise<Record<string, unknown>[]> {
  return q(
    `select e.internal_id, e.transaction_date, coalesce(s.name, e.supplier_name, '(unidentified)') as supplier,
            coalesce(p.code, '(company-wide)') as project, coalesce(c.code, '(uncategorized)') as category,
            e.description, e.quantity, e.unit, e.unit_price, e.amount, e.currency, e.payment_method, e.payment_reference,
            e.supplier_invoice_number, e.supplier_receipt_number, e.evidence_type,
            e.operational_status, e.finance_status, e.tax_status, e.income_tax_status, e.physical_status, e.filing_location,
            u.name as worker, e.vat_invoice_number, e.vat_amount, e.created_at, e.legal_hold
     from expenses e
     left join suppliers s on s.id = e.supplier_id
     left join projects p on p.id = e.project_id
     left join expense_categories c on c.id = e.category_id
     left join users u on u.id = e.worker_id
     where e.company_id = $1 and not e.voided and date_trunc('month', e.transaction_date) = date_trunc('month', $2::date)
     order by e.transaction_date, e.internal_id`,
    [user.company_id, `${month}-01`],
  );
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "no data\n";
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n") + "\n";
}

export function monthOf(dateStr: string | null | undefined): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  if (Number.isNaN(d.getTime())) throw new HttpError(400, "Invalid month; use YYYY-MM");
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
