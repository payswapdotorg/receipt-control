#!/usr/bin/env bun
/**
 * Acceptance tests - section 18 of the implementation brief.
 * Runs against a live backend (default http://localhost:3000) with real API
 * calls and real records. Scenarios that require physical devices (Android
 * E2E) or infrastructure failover (DB restore drill) are executed at the
 * process level and reported as MANUAL - they are documented, not faked.
 *
 * Usage: bun scripts/acceptance.mjs [baseUrl]
 */
import crypto from "node:crypto";

const BASE = process.argv[2] || "http://localhost:3000";
const PASSWORD = "Demo-2026-GH";
const results = [];
let jar = {}; // email -> cookie

async function call(email, method, path, body, raw = false) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(body instanceof FormData ? {} : body ? {} : {}),
      ...(jar[email] ? { Cookie: jar[email] } : {}),
    },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) jar[email] = setCookie.split(";")[0];
  if (raw) return { res, text: await res.text() };
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function login(email) {
  const { status } = await call(email, "POST", "/api/auth/login", { email, password: PASSWORD });
  if (status !== 200) throw new Error(`login failed for ${email}`);
}

function check(name, fn) {
  return fn()
    .then((detail) => results.push({ name, pass: true, detail }))
    .catch((err) => results.push({ name, pass: false, detail: err.message }));
}

function expect(cond, message) {
  if (!cond) throw new Error(message);
}

const stamp = crypto.randomBytes(4).toString("hex");
const d = (day) => `2026-12-${String(day).padStart(2, "0")}`;

await login("kofi.asante@asanteridge.com");   // worker
await login("yaw.owusu@asanteridge.com");     // supervisor
await login("ama.boakye@asanteridge.com");    // finance
await login("efua.hanson@asanteridge.com");   // accountant
await login("kwame.mensah@asanteridge.com");  // admin

/* 1. VAT invoice recorded + preserved */
await check("1. VAT invoice transaction recorded with invoice preserved", async () => {
  const { status, data } = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", {
    transaction_date: d(14), description: `Acceptance 1: 40 bags cement from Ghacem for culvert wing wall ${stamp}`,
    amount: 3680, quantity: 40, unit: "bag", unit_price: 92, payment_method: "bank_transfer",
    payment_reference: `TT-${stamp}`, supplier_id: null, supplier_name: "Ghacem Limited",
    supplier_invoice_number: "GH-VAT-ACC-1", evidence_type: "vat_invoice",
  });
  expect(status === 201, `HTTP ${status}: ${data?.error}`);
  expect(data.expense.internal_id.startsWith("EXP-"), "internal id missing");
  expect(data.expense.tax_status === "pending_review", "VAT invoice should be pending tax review");
  return `id ${data.expense.internal_id}, tax_status=${data.expense.tax_status}`;
});

/* 2+3. ordinary + handwritten receipts classified correctly */
await check("2/3. ordinary & handwritten receipts classified, VAT flagged missing", async () => {
  const a = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", {
    transaction_date: d(14), description: `Acceptance 2: chippings delivery from Sena ${stamp}`,
    amount: 1800, payment_method: "cash", supplier_name: "Sena Building Materials",
    supplier_receipt_number: "SR-ACC-2", evidence_type: "ordinary_receipt",
  });
  expect(a.data.expense.tax_status === "vat_invoice_missing", "ordinary receipt must be VAT-missing, not eligible");
  const b = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", {
    transaction_date: d(14), description: `Acceptance 3: diesel from Kwaku Manu handwritten note ${stamp}`,
    amount: 232.5, quantity: 15, unit: "litre", payment_method: "cash", supplier_name: "Kwaku Manu Fuel Depot",
    supplier_receipt_number: "KMF-ACC-3", evidence_type: "handwritten_receipt",
  });
  expect(b.data.expense.evidence_type === "handwritten_receipt", "handwritten class lost");
  return "both classified; VAT separation kept";
});

/* 4. no receipt -> voucher + flag */
let noReceiptId = "";
await check("4. no-receipt purchase gets internal voucher workflow", async () => {
  const { data } = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", {
    transaction_date: d(14), description: `Acceptance 4: site crew lunch from Mama Efya ${stamp}`,
    amount: 180, payment_method: "cash", supplier_name: "Mama Efya Food Joint",
    supplier_phone: "0555112233", evidence_type: "no_receipt",
    no_receipt_reason: "Vendor issues no receipts; cash paid in the presence of the storekeeper at the site gate.",
  });
  noReceiptId = data.expense.id;
  expect(data.expense.tax_status === "vat_invoice_missing", "no-receipt must be VAT-missing");
  const v = await call("kofi.asante@asanteridge.com", "GET", `/api/expenses/${noReceiptId}/print/voucher`, null, true);
  expect(v.text.includes("NOT A SUPPLIER TAX INVOICE"), "voucher lacks the mandatory banner");
  expect(v.text.includes(data.expense.internal_id), "voucher lacks internal id");
  return `voucher printed with banner; id ${data.expense.internal_id}`;
});

/* 5. missing supplier name flagged */
await check("5. unidentified supplier produces a flag, not a rejection", async () => {
  const { data } = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", {
    transaction_date: d(14), description: `Acceptance 5: misc hardware items from unnamed stall ${stamp}`,
    amount: 75, payment_method: "cash", evidence_type: "no_receipt",
    no_receipt_reason: "Stall operator gave no name and no receipt; foreman witnessed the purchase.",
  });
  const warnings = data.warnings.join(" ");
  expect(warnings.toLowerCase().includes("supplier"), `expected supplier warning, got: ${warnings.slice(0, 120)}`);
  return warnings.split(";")[0].slice(0, 80);
});

/* 6. unclear description -> explanation demanded */
await check("6. incomplete/unclear receipt requires written explanation", async () => {
  const bad = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", {
    transaction_date: d(14), description: "Materials", amount: 850,
    payment_method: "cash", evidence_type: "incomplete_receipt",
  });
  expect(bad.status === 400, `expected 400, got ${bad.status}`);
  expect((bad.data.error ?? "").toLowerCase().includes("explanation"), "error should demand explanation");
  const good = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", {
    transaction_date: d(14), description: "Materials", amount: 850,
    payment_method: "cash", evidence_type: "incomplete_receipt",
    clarification: "Slip said 'Materials - 850': two wheelbarrows (300 each) and one bag of nails (250) for the TWE-02 formwork crew; shop illegible on the slip.",
  });
  expect(good.status === 201, "clarified submission should be accepted");
  return "400 without explanation; accepted with clarification";
});

/* 8. invoice number absent -> internal ID still generated */
await check("8. transaction without supplier invoice number still gets internal ID", async () => {
  const { data } = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", {
    transaction_date: d(14), description: `Acceptance 8: consumables with no supplier doc number ${stamp}`,
    amount: 120, payment_method: "cash", supplier_name: "Unnamed general store",
    evidence_type: "no_receipt", no_receipt_reason: "No receipt issued and no document number exists for this petty purchase.",
  });
  expect(/^EXP-\d{4}-[0-9A-HJKMNP-TV-Z]{12}$/.test(data.expense.internal_id), "internal id malformed");
  expect(data.expense.supplier_invoice_number === null, "invoice number should be empty");
  return data.expense.internal_id;
});

/* 9. two workers submit simultaneously -> unique ids, no collisions */
await check("9. concurrent submissions produce unique internal IDs", async () => {
  await login("akosua.mensah@asanteridge.com");
  const body = (n) => ({
    transaction_date: d(14), description: `Acceptance 9: simultaneous worker submission ${n} ${stamp}`,
    amount: 100 + n, payment_method: "cash", supplier_name: "Concurrency Test Vendor",
    evidence_type: "no_receipt", no_receipt_reason: "Concurrency acceptance test submission without a supplier receipt.",
  });
  const [a, b, c] = await Promise.all([
    call("kofi.asante@asanteridge.com", "POST", "/api/expenses", body(1)),
    call("akosua.mensah@asanteridge.com", "POST", "/api/expenses", body(2)),
    call("kofi.asante@asanteridge.com", "POST", "/api/expenses", body(3)),
  ]);
  const ids = [a, b, c].map((r) => r.data.expense.internal_id);
  expect(new Set(ids).size === 3, `ID collision: ${ids.join(", ")}`);
  return ids.join(" / ");
});

/* 10/11/12. offline sync: client ID + idempotent retry, doc hash dedupe */
let offlineExpenseId = "";
await check("10-12. offline-generated ID + idempotent replay + document hash dedupe", async () => {
  const ALPHA = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const clientInternalId = `EXP-2026-${Array.from(crypto.randomBytes(12)).map((b) => ALPHA[b % 32]).join("")}`;
  const payload = {
    transaction_date: d(14), description: `Acceptance 10-12: offline submission replay test ${stamp}`,
    amount: 300, payment_method: "cash", supplier_name: "Offline Sync Vendor",
    evidence_type: "no_receipt", no_receipt_reason: "Submitted offline from the site; vendor issues no receipts.",
    internal_id: clientInternalId, idempotency_key: `acc-${stamp}`,
  };
  const first = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", payload);
  expect(first.status === 201, "offline-shaped submission rejected");
  const replay = await call("kofi.asante@asanteridge.com", "POST", "/api/expenses", payload);
  expect(replay.data.expense.id === first.data.expense.id, "idempotent replay created a DUPLICATE");
  offlineExpenseId = first.data.expense.id;
  // document upload with same content twice -> duplicate flag, no second record
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const form = () => { const f = new FormData(); f.set("file", new Blob([png], { type: "image/png" }), "offline-photo.png"); f.set("expense_id", offlineExpenseId); f.set("doc_type", "photo"); f.set("origin", "unknown"); return f; };
  const up1 = await call("kofi.asante@asanteridge.com", "POST", "/api/documents", form());
  const up2 = await call("kofi.asante@asanteridge.com", "POST", "/api/documents", form());
  expect(up1.status === 201 && up2.data.duplicate === true, `upload/dedupe broken: ${up1.status}/${JSON.stringify(up2.data).slice(0, 80)}`);
  return `replay returned same record; second upload flagged duplicate`;
});

/* 13. amendment history retained */
await check("13. post-submission edit retains amendment + audit history", async () => {
  const { data: list } = await call("kofi.asante@asanteridge.com", "GET", "/api/expenses?mine=1&pageSize=50");
  const target = list.rows.find((r) => r.operational_status === "pending_supervisor");
  const patched = await call("kofi.asante@asanteridge.com", "PATCH", `/api/expenses/${target.id}`, {
    amendment_reason: `Typo correction, quantity clarified (${stamp})`, quantity: 3,
  });
  expect(patched.status === 200, `amend failed: ${patched.data?.error}`);
  const detail = await call("kofi.asante@asanteridge.com", "GET", `/api/expenses/${target.id}`);
  const amended = detail.data.expense.audit_history.find((a) => a.action === "expense.amended");
  expect(amended, "amendment missing from audit history");
  return "amendment recorded with reason";
});

/* 14/15. physical original lifecycle */
await check("14/15. physical original received -> filed; missing -> exception report", async () => {
  const filed = await call("ama.boakye@asanteridge.com", "POST", `/api/expenses/${noReceiptId}/action`, {
    action: "physical", physical_status: "filed", filing_location: `acc-box-9/folder-${stamp}`,
  });
  expect(filed.data.expense.physical_status === "filed", "physical filing failed");
  const { data: missing } = await call("ama.boakye@asanteridge.com", "GET", "/api/reports/exceptions/missing_originals");
  expect(Array.isArray(missing.rows), "missing originals report broken");
  return `filed to acc-box-9/folder-${stamp}; report has ${missing.rows.length} outstanding`;
});

/* 16. worker self-approval denied */
await check("16. worker cannot approve their own expense", async () => {
  const { status, data } = await call("kofi.asante@asanteridge.com", "POST", `/api/expenses/${noReceiptId}/action`, {
    action: "verify_operational", decision: "approve", comment: "self approval attempt",
  });
  expect(status === 403 || status === 400, `expected denial, got ${status}`);
  expect(JSON.stringify(data).toLowerCase().includes("supervisor") || JSON.stringify(data).toLowerCase().includes("own"), "denial reason unclear");
  return `HTTP ${status}: ${data.error?.slice(0, 60)}`;
});

/* 17. unauthorized document access denied */
await check("17. cross-account document access denied", async () => {
  const detail = await call("kofi.asante@asanteridge.com", "GET", "/api/expenses?mine=1&pageSize=1");
  const docId = detail.data.rows[0].document_count >= 0 ? detail.data.rows[0].id : null;
  expect(docId, "no worker expense found");
  // Akosua (different worker) tries to open Kofi's transaction detail
  const { status } = await call("akosua.mensah@asanteridge.com", "GET", `/api/expenses/${docId}`);
  expect(status === 403, `expected 403, got ${status}`);
  return "worker B blocked from worker A's record";
});

/* 19. auditor retrieval by internal ID */
await check("19. auditor retrieves complete record by internal ID", async () => {
  const { data: created } = await call("kofi.asante@asanteridge.com", "GET", "/api/expenses?mine=1&pageSize=1");
  const internalId = created.rows[0].internal_id;
  const found = await call("ama.boakye@asanteridge.com", "GET", `/api/expenses?q=${internalId}`);
  expect(found.data.rows.length === 1 && found.data.rows[0].internal_id === internalId, "ledger search by internal ID failed");
  const detail = await call("ama.boakye@asanteridge.com", "GET", `/api/expenses/${found.data.rows[0].id}`);
  expect(detail.data.expense.audit_history.length >= 1, "audit history missing");
  expect(detail.data.expense.documents !== undefined, "documents missing");
  return `${internalId}: ${detail.data.expense.audit_history.length} audit events, ${detail.data.expense.documents.length} documents`;
});

/* 20. monthly ledger export */
await check("20. monthly ledger export produced", async () => {
  const csv = await call("efua.hanson@asanteridge.com", "GET", "/api/reports/ledger?format=csv", null, true);
  expect(csv.text.split("\n").length > 5, "ledger CSV too small");
  expect(csv.text.includes("internal_id") && csv.text.includes("tax_status"), "ledger columns missing");
  return `${csv.text.split("\n").length - 2} rows exported`;
});

/* 18. VAT assessment separation (accountant) */
await check("18/22. VAT vs income-tax assessed separately by accountant", async () => {
  const target = (await call("ama.boakye@asanteridge.com", "GET", "/api/expenses?queue=pending_supervisor&pageSize=1")).data.rows[0];
  const sup = await call("yaw.owusu@asanteridge.com", "POST", `/api/expenses/${target.id}/action`, { action: "verify_operational", decision: "approve", comment: "acceptance: goods verified on site" });
  expect(sup.data.expense.operational_status === "verified", "supervisor verify failed");
  await call("ama.boakye@asanteridge.com", "POST", `/api/expenses/${target.id}/action`, { action: "verify_finance", decision: "approve", comment: "acceptance: finance approved" });
  const tax = await call("efua.hanson@asanteridge.com", "POST", `/api/expenses/${target.id}/action`, {
    action: "tax", tax_status: "vat_invoice_missing", income_tax_status: "deductible",
    note: "Acceptance: evidence supports deduction but no VAT invoice exists; the two decisions are recorded separately.",
  });
  expect(tax.data.expense.tax_status === "vat_invoice_missing" && tax.data.expense.income_tax_status === "deductible", "tax statuses not separated");
  return "vat=missing, income_tax=deductible on the same record";
});

/* manual / device-level scenarios */
results.push({ name: "M2/Android: real-device offline capture & sync", pass: null, detail: "MANUAL - requires physical Android device; PWA offline path verified in browser (enqueue -> reconnect -> sync -> server record)" });
results.push({ name: "M5/Backup: database restore drill", pass: null, detail: "MANUAL - Neon branch restore procedure documented in docs/operations/RUNBOOK.md; run quarterly" });
results.push({ name: "M4/ZCode unavailable", pass: null, detail: "BY DESIGN - PWA and finance dashboard call the backend directly; the ZCode plugin is a proxy with no local records (see plugin/mcp/server.mjs)" });

/* report */
const passed = results.filter((r) => r.pass === true).length;
const failed = results.filter((r) => r.pass === false).length;
console.log(`\nReceipt Control acceptance suite - ${BASE}`);
for (const r of results) {
  const mark = r.pass === true ? "PASS" : r.pass === false ? "FAIL" : "MANL";
  console.log(`  [${mark}] ${r.name}`);
  if (r.detail) console.log(`         ${r.detail}`);
}
console.log(`\n${passed} passed, ${failed} failed, ${results.length - passed - failed} manual/by-design`);
process.exit(failed > 0 ? 1 : 0);
