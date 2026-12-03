-- Receipt & Expense Control System - initial schema (PostgreSQL / Neon)
-- Internal transaction IDs, supplier registry, evidence documents, audit trail.
create extension if not exists "pgcrypto";

create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency text not null default 'GHS',
  retention_years int not null default 6,
  legal_hold_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  email text not null unique,
  name text not null,
  role text not null check (role in ('worker','supervisor','finance','accountant','admin')),
  phone text,
  password_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  ip text,
  user_agent text
);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  name text not null,
  trading_name text,
  supplier_type text not null default 'unknown' check (supplier_type in ('registered','informal','unknown')),
  address text,
  phone text,
  tin text,
  vat_status text not null default 'unknown' check (vat_status in ('registered','not_registered','unknown','pending_verification')),
  contact text,
  id_info text,
  notes text,
  verified boolean not null default false,
  verified_at timestamptz,
  verified_by uuid references users(id),
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index suppliers_company_name_uq on suppliers (company_id, lower(name));
create index suppliers_company_idx on suppliers (company_id);

create table projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  code text not null,
  name text not null,
  description text,
  manager_id uuid references users(id),
  status text not null default 'active' check (status in ('active','completed')),
  company_wide boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, code)
);

create table expense_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  code text not null,
  name text not null,
  account_code text,
  active boolean not null default true,
  unique (company_id, code)
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  internal_id text not null unique,
  company_id uuid not null references companies(id),
  project_id uuid references projects(id),
  category_id uuid references expense_categories(id),
  worker_id uuid not null references users(id),
  supplier_id uuid references suppliers(id),
  supplier_name text,
  supplier_phone text,
  supplier_location text,
  transaction_date date not null,
  description text not null,
  quantity numeric(14,3) not null default 1,
  unit text not null default 'unit',
  unit_price numeric(14,2),
  amount numeric(14,2) not null,
  currency text not null default 'GHS',
  payment_method text not null check (payment_method in ('cash','momo','bank_transfer','cheque','card','other')),
  payment_reference text,
  supplier_invoice_number text,
  supplier_receipt_number text,
  evidence_type text not null check (evidence_type in ('vat_invoice','electronic_invoice','ordinary_receipt','handwritten_receipt','no_receipt','incomplete_receipt','unclear_receipt')),
  operational_status text not null default 'pending_supervisor' check (operational_status in ('pending_supervisor','verified','returned','rejected')),
  finance_status text not null default 'pending_review' check (finance_status in ('pending_review','approved','returned','rejected')),
  tax_status text not null default 'not_assessed' check (tax_status in ('not_assessed','pending_review','vat_invoice_verified','vat_invoice_missing','vat_claim_not_eligible','vat_claim_approved','exception_review')),
  income_tax_status text not null default 'not_assessed' check (income_tax_status in ('not_assessed','deductible','not_deductible','pending_professional_review')),
  physical_status text not null default 'original_expected' check (physical_status in ('original_expected','original_received','matched','filed','missing','exception_documented','not_required')),
  filing_location text,
  vat_invoice_number text,
  vat_invoice_date date,
  vat_taxable_amount numeric(14,2),
  vat_amount numeric(14,2),
  no_receipt_reason text,
  clarification text,
  goods_received boolean not null default false,
  supplier_ack boolean not null default false,
  legal_hold boolean not null default false,
  voided boolean not null default false,
  void_reason text,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references users(id),
  updated_by uuid references users(id)
);
create index expenses_company_date_idx on expenses (company_id, transaction_date desc);
create index expenses_project_idx on expenses (project_id);
create index expenses_supplier_idx on expenses (supplier_id);
create index expenses_worker_idx on expenses (worker_id);
create index expenses_status_idx on expenses (company_id, finance_status, operational_status);
create index expenses_tax_idx on expenses (company_id, tax_status);
create index expenses_physical_idx on expenses (company_id, physical_status);

create table documents (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references expenses(id),
  company_id uuid not null references companies(id),
  doc_type text not null check (doc_type in ('vat_invoice','electronic_invoice','supplier_receipt','handwritten_receipt','petty_voucher','payment_confirmation','delivery_note','waybill','purchase_order','material_request','site_acknowledgment','photo','other')),
  origin text not null default 'unknown' check (origin in ('supplier_issued','company_issued','unknown')),
  file_key text not null,
  original_filename text,
  mime_type text,
  size_bytes bigint,
  sha256 text not null,
  uploaded_by uuid references users(id),
  uploaded_at timestamptz not null default now(),
  verification_status text not null default 'unverified' check (verification_status in ('unverified','verified','rejected')),
  comments text
);
create index documents_expense_idx on documents (expense_id);
create unique index documents_sha_idx on documents (expense_id, sha256);

create table audit_events (
  id bigint generated always as identity primary key,
  company_id uuid not null references companies(id),
  expense_id uuid references expenses(id),
  actor_id uuid references users(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);
create index audit_expense_idx on audit_events (expense_id, at);
create index audit_company_idx on audit_events (company_id, at);

create table ai_suggestions (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid references expenses(id),
  document_id uuid references documents(id),
  kind text not null,
  payload jsonb not null,
  confidence numeric(4,3),
  model text,
  note text,
  created_at timestamptz not null default now()
);
create index ai_suggestions_expense_idx on ai_suggestions (expense_id);

create table tax_policies (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  effective_from date not null,
  vat_rate numeric(5,4) not null default 0.15,
  settings jsonb not null default '{}'::jsonb,
  approved_by uuid references users(id),
  approved_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create table mcp_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  company_id uuid not null references companies(id),
  key_hash text not null unique,
  label text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked boolean not null default false
);
