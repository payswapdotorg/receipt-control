#!/usr/bin/env bun
// Seed demo data for the Receipt & Expense Control System.
// Idempotent: skips when the company already exists.
import { neon } from "@neondatabase/serverless";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";

const url = process.env.DATABASE_URL || parseEnv();
function parseEnv() {
  try {
    const line = readFileSync(new URL("../.env", import.meta.url), "utf8").match(/DATABASE_URL='([^']+)'/);
    return line?.[1];
  } catch { return undefined; }
}
if (!url) { console.error("DATABASE_URL missing"); process.exit(1); }
const q = neon(url).query.bind(neon(url));

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function newInternalId() {
  const n = BigInt("0x" + crypto.randomBytes(8).toString("hex"));
  let s = "", v = n;
  for (let i = 0; i < 12; i++) { s = ALPHABET[Number(v % 32n)] + s; v /= 32n; }
  return `EXP-${new Date().getUTCFullYear()}-${s}`;
}

const PASSWORD = "Demo-2026-GH";

const existing = await q("select id from companies limit 1");
if (existing.length > 0) {
  console.log("seed: company already exists, skipping");
  process.exit(0);
}

const company = (await q(
  `insert into companies (name, currency, retention_years) values ($1,'GHS',6) returning *`,
  ["Asante Ridge Construction Ltd"],
))[0];
const C = company.id;

const users = [
  ["kwame.mensah@asanteridge.com", "Kwame Mensah", "admin", "0244000001"],
  ["ama.boakye@asanteridge.com", "Ama Boakye", "finance", "0244000002"],
  ["yaw.owusu@asanteridge.com", "Yaw Owusu", "supervisor", "0244000003"],
  ["efua.hanson@asanteridge.com", "Efua Hanson", "accountant", "0244000004"],
  ["kofi.asante@asanteridge.com", "Kofi Asante", "worker", "0244000005"],
  ["akosua.mensah@asanteridge.com", "Akosua Mensah", "worker", "0244000006"],
  ["kwabena.frimpong@asanteridge.com", "Kwabena Frimpong", "worker", "0244000007"],
];
const uid = {};
for (const [email, name, role, phone] of users) {
  const r = await q(
    `insert into users (company_id, email, name, role, phone, password_hash) values ($1,$2,$3,$4,$5,$6) returning id`,
    [C, email, name, role, phone, hashPassword(PASSWORD)],
  );
  uid[name] = r[0].id;
}

const projects = [
  ["ADR-01", "Ashaiman Drainage Works", "Primary drainage channel reconstruction, Ashaiman", uid["Yaw Owusu"], false],
  ["TWE-02", "Tema Warehouse Extension", "Steel-frame warehouse extension, Tema Harbour Road", uid["Yaw Owusu"], false],
  ["OH-00", "Company Operations", "Company-wide expenditure (head office, fuel, admin)", uid["Kwame Mensah"], true],
];
const pid = {};
for (const [code, name, description, manager, wide] of projects) {
  const r = await q(
    `insert into projects (company_id, code, name, description, manager_id, company_wide) values ($1,$2,$3,$4,$5,$6) returning id`,
    [C, code, name, description, manager, wide],
  );
  pid[code] = r[0].id;
}

const cats = [
  ["CEM", "Cement & Aggregates", "5100"], ["STL", "Steel & Rebar", "5110"],
  ["FUEL", "Fuel & Lubricants", "5200"], ["LAB", "Site Labour", "5300"],
  ["EQP", "Equipment Hire", "5400"], ["SVC", "Professional Services", "5500"],
  ["SLP", "Site Consumables", "5600"], ["MISC", "Other", "5999"],
];
const cid = {};
for (const [code, name, acct] of cats) {
  const r = await q(
    `insert into expense_categories (company_id, code, name, account_code) values ($1,$2,$3,$4) returning id`,
    [C, code, name, acct],
  );
  cid[code] = r[0].id;
}

const suppliers = [
  ["Ghacem Limited", null, "registered", "Plot 4, Heavy Industrial Area, Tema", "0302742200", "C0012345668", "registered", "Sales office, Tema", "Company registration + GRA certificate on file"],
  ["Sena Building Materials", null, "informal", "Ashaiman Market, Row C, Shed 12", "0244123456", null, "not_registered", "Sena Owusu (owner)", "Informal trader; market shed lease photographed"],
  ["Kwaku Manu Fuel Depot", "Manu Fuels", "informal", "Tema-Aflao Road, Km 4", "0209876543", null, "unknown", "Kwaku Manu", "Handwritten receipts issued; VAT status to verify"],
  ["Mama Efya Food Joint", null, "informal", "Ashaiman site gate", "0555112233", null, "not_registered", "Efya Adjei", "Site crew catering; no receipts issued"],
  ["TotalEnergies Ghana PLC", null, "registered", "Airport City, Accra", "0307420910", "C000VAT00021", "registered", null, "Fuel card account"],
  ["Takoradi Steel Co Ltd", null, "registered", "Takoradi Harbour", "0312200111", "C0055512345", "pending_verification", null, "VAT certificate requested, pending verification"],
];
const sid = {};
for (const [name, trading, type, address, phone, tin, vat, contact, idInfo] of suppliers) {
  const r = await q(
    `insert into suppliers (company_id, name, trading_name, supplier_type, address, phone, tin, vat_status, contact, id_info, verified)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
    [C, name, trading, type, address, phone, tin, vat, contact, idInfo, type === "registered"],
  );
  sid[name] = r[0].id;
}

await q(
  `insert into tax_policies (company_id, effective_from, vat_rate, settings, approved_by, approved_at, notes)
   values ($1,$2,0.15,$3::jsonb,$4,now(),$5)`,
  [
    C, "2026-01-01",
    JSON.stringify({
      standard_vat_rate: 0.15, nhil_rate: 0.025, getfund_levy: 0.025, covid_levy: 0.01,
      note: "Ghana VAT Act 2025 (Act 1151) configurable rates - accountant must review before production use",
    }),
    uid["Efua Hanson"],
    "Rates implemented as configurable policy (Act 1151); professional review required before filing positions.",
  ],
);

const month = new Date().toISOString().slice(0, 8); // YYYY-MM-
function d(day) { return `${month}${String(day).padStart(2, "0")}`; }

const expenses = [
  {
    worker: "Kofi Asante", project: "ADR-01", cat: "CEM", supplier: "Ghacem Limited",
    date: d(2), desc: "Ghacem cement 42.5R, 600 bags (25 truck deliveries of 24 bags each) for headwall concreting, Ashaiman chainage 0+120-0+240",
    qty: 600, unit: "bag", price: 92, amount: 55200, pay: "bank_transfer", ref: "TT-88412-GCB",
    inv: "GH-VAT-118834", evidence: "vat_invoice", vat_no: "GH-VAT-118834",
  },
  {
    worker: "Kofi Asante", project: "ADR-01", cat: "CEM", supplier: "Sena Building Materials",
    date: d(4), desc: "3 tipper trips of chippings (3/4 inch) delivered to Ashaiman site, each trip 12 cubic yards",
    qty: 3, unit: "trip", price: 1800, amount: 5400, pay: "cash", ref: null,
    inv: "SR-00912", evidence: "ordinary_receipt", receipt_no: "SR-00912",
  },
  {
    worker: "Akosua Mensah", project: "TWE-02", cat: "FUEL", supplier: "Kwaku Manu Fuel Depot",
    date: d(5), desc: "Diesel for tower light generators, TWE-02 night shift, 120 litres at 15.50 per litre",
    qty: 120, unit: "litre", price: 15.5, amount: 1860, pay: "cash", ref: null,
    inv: "KMF-4471 (handwritten)", evidence: "handwritten_receipt", receipt_no: "KMF-4471",
  },
  {
    worker: "Kwabena Frimpong", project: "ADR-01", cat: "LAB", supplier: "Mama Efya Food Joint",
    date: d(6), desc: "Cooked lunch for 23 site workers on concrete pour day (23 plates at 15 each), vendor at Ashaiman site gate",
    qty: 23, unit: "plate", price: 15, amount: 345, pay: "cash", ref: null,
    evidence: "no_receipt", no_receipt_reason: "Vendor does not issue receipts; food joint operates informally at the site gate. Amount paid in cash in presence of storekeeper.",
    supplier_name_free: "Mama Efya Food Joint", supplier_phone_free: "0555112233", supplier_location_free: "Ashaiman site gate",
  },
  {
    worker: "Akosua Mensah", project: "TWE-02", cat: "MISC", supplier_name_free: "Unnamed hardware store, Tema Community 1",
    date: d(7), desc: "Materials", qty: 1, unit: "lot", price: 850, amount: 850, pay: "cash",
    evidence: "incomplete_receipt", receipt_no: "handwritten slip, no number",
    clarification: "Receipt slip says only 'Materials - 850'. Purchased: 2 wheelbarrows (300 each) and 1 bag of nails (250) for TWE-02 formwork crew. Store name illegible; shop is 3rd store on Market Lane, Community 1. Storekeeper declined to issue numbered receipt.",
  },
  {
    worker: "Kofi Asante", project: "OH-00", cat: "FUEL", supplier: "TotalEnergies Ghana PLC",
    date: d(8), desc: "Company pickup fuel refill, Tema Harbour Road station, fuel card purchase",
    qty: 65, unit: "litre", price: 15.9, amount: 1033.5, pay: "card", ref: "TE-FUEL-99120",
    inv: "TE-VAT-009112", evidence: "electronic_invoice", vat_no: "TE-VAT-009112",
  },
  {
    worker: "Kwabena Frimpong", project: "TWE-02", cat: "STL", supplier: "Takoradi Steel Co Ltd",
    date: d(9), desc: "12mm high-tensile deformed steel bars, 84 lengths of 12m, delivered to TWE-02 yard with delivery waybill TSC-2211",
    qty: 84, unit: "length", price: 210, amount: 17640, pay: "bank_transfer", ref: "TT-90122-ADB",
    inv: "TS-VAT-2210", evidence: "vat_invoice", vat_no: "TS-VAT-2210",
  },
  {
    worker: "Akosua Mensah", project: "OH-00", cat: "SLP", supplier_name_free: "City General Store, Tema",
    date: d(10), desc: "Site consumables: 12 pairs work gloves, 4 rolls masking tape, 2 boxes bin liners for site offices",
    qty: 1, unit: "lot", price: 470, amount: 470, pay: "cash",
    evidence: "no_receipt", no_receipt_reason: "Small general store does not provide receipts; purchased during material run. Store attendant known to site foreman.",
    supplier_phone_free: null, supplier_location_free: "Tema Community 1 market street",
  },
  {
    worker: "Kofi Asante", project: "ADR-01", cat: "EQP", supplier: "Sena Building Materials",
    date: d(11), desc: "3-day hire of plate compactor with operator, Ashaiman base course compaction",
    qty: 3, unit: "day", price: 550, amount: 1650, pay: "cash",
    evidence: "ordinary_receipt", receipt_no: "SR-00938",
  },
];

for (const x of expenses) {
  const r = await q(
    `insert into expenses (internal_id, company_id, project_id, category_id, worker_id, supplier_id,
       supplier_name, supplier_phone, supplier_location, transaction_date, description, quantity, unit,
       unit_price, amount, currency, payment_method, payment_reference, supplier_invoice_number,
       supplier_receipt_number, evidence_type, tax_status, no_receipt_reason, clarification)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'GHS',$16,$17,$18,$19,$20,$21,$22,$23)
     returning id, internal_id`,
    [
      newInternalId(), C, pid[x.project] ?? null, cid[x.cat] ?? null, uid[x.worker], x.supplier ? sid[x.supplier] : null,
      x.supplier ?? x.supplier_name_free ?? null, x.supplier_phone_free ?? null, x.supplier_location_free ?? null,
      x.date, x.desc, x.qty, x.unit, x.price, x.amount,
      x.pay, x.ref ?? null, x.vat_no ?? null, x.receipt_no ?? null, x.evidence,
      x.evidence === "vat_invoice" ? "pending_review" : ["ordinary_receipt","handwritten_receipt","no_receipt","incomplete_receipt","unclear_receipt","electronic_invoice"].includes(x.evidence) ? (x.evidence === "electronic_invoice" ? "pending_review" : "vat_invoice_missing") : "not_assessed",
      x.no_receipt_reason ?? null, x.clarification ?? null,
    ],
  );
  const eid = r[0].id;
  await q(
    `insert into audit_events (company_id, expense_id, actor_id, action, details)
     values ($1,$2,$3,'expense.created',$4::jsonb)`,
    [C, eid, uid[x.worker], JSON.stringify({ internal_id: r[0].internal_id, evidence_type: x.evidence, amount: x.amount, source: "seed" })],
  );
}

// demo workflow states: one fully approved, one returned for clarification
const approved = await q(
  `update expenses set operational_status='verified', finance_status='approved',
     physical_status='original_received', filing_location='2026 filing box 3, folder ADR-01'
   where description like 'Ghacem cement%' returning id`,
);
const returned = await q(
  `update expenses set operational_status='returned' where description like 'Materials%' returning id`,
);
for (const [row, action, actor] of [[approved[0], "operational_verification.approve", "Yaw Owusu"], [approved[0], "finance_verification.approve", "Ama Boakye"], [returned[0], "operational_verification.return", "Yaw Owusu"]]) {
  await q(
    `insert into audit_events (company_id, expense_id, actor_id, action, details)
     values ($1,$2,$3,$4,$5::jsonb)`,
    [C, row.id, uid[actor], action, JSON.stringify({ comment: action.includes("return") ? "Description too vague - state items, supplier and purpose" : "Verified against site delivery records" })],
  );
}

console.log(`seed complete: company ${company.name}, ${users.length} users, ${projects.length} projects, ${suppliers.length} suppliers, ${expenses.length} expenses`);
console.log(`demo password for all users: ${PASSWORD}`);
