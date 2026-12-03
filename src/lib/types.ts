/** Shared client/server types for the Receipt & Expense Control system. */

export type Role = "worker" | "supervisor" | "finance" | "accountant" | "admin";

export type SessionUser = {
  id: string;
  company_id: string;
  email: string;
  name: string;
  role: Role;
  company_name: string;
  currency: string;
  retention_years: number;
};

export type EvidenceType =
  | "vat_invoice" | "electronic_invoice" | "ordinary_receipt" | "handwritten_receipt"
  | "no_receipt" | "incomplete_receipt" | "unclear_receipt";

export type ExpenseRecord = {
  id: string;
  internal_id: string;
  company_id: string;
  project_id: string | null;
  category_id: string | null;
  worker_id: string;
  supplier_id: string | null;
  supplier_name: string | null;
  supplier_phone: string | null;
  supplier_location: string | null;
  transaction_date: string;
  description: string;
  quantity: string;
  unit: string;
  unit_price: string | null;
  amount: string;
  currency: string;
  payment_method: string;
  payment_reference: string | null;
  supplier_invoice_number: string | null;
  supplier_receipt_number: string | null;
  evidence_type: EvidenceType;
  operational_status: "pending_supervisor" | "verified" | "returned" | "rejected";
  finance_status: "pending_review" | "approved" | "returned" | "rejected";
  tax_status: "not_assessed" | "pending_review" | "vat_invoice_verified" | "vat_invoice_missing" | "vat_claim_not_eligible" | "vat_claim_approved" | "exception_review";
  income_tax_status: "not_assessed" | "deductible" | "not_deductible" | "pending_professional_review";
  physical_status: "original_expected" | "original_received" | "matched" | "filed" | "missing" | "exception_documented" | "not_required";
  filing_location: string | null;
  vat_invoice_number: string | null;
  vat_invoice_date: string | null;
  vat_taxable_amount: string | null;
  vat_amount: string | null;
  no_receipt_reason: string | null;
  clarification: string | null;
  goods_received: boolean;
  supplier_ack: boolean;
  legal_hold: boolean;
  voided: boolean;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
  /* joined fields */
  project_code?: string | null;
  project_name?: string | null;
  supplier_display?: string | null;
  supplier_vat_status?: string | null;
  supplier_type?: string | null;
  category_code?: string | null;
  category_name?: string | null;
  account_code?: string | null;
  worker_name?: string | null;
  document_count?: number;
  voucher_count?: number;
  documents?: DocumentRecord[];
  audit_history?: AuditEvent[];
  ai_suggestions?: AiSuggestion[];
};

export type DocumentRecord = {
  id: string;
  expense_id: string;
  doc_type: string;
  origin: "supplier_issued" | "company_issued" | "unknown";
  original_filename: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  sha256: string;
  uploaded_at: string;
  uploaded_by: string | null;
  verification_status: "unverified" | "verified" | "rejected";
  comments: string | null;
};

export type AuditEvent = {
  id: number;
  action: string;
  details: Record<string, unknown>;
  at: string;
  actor_name: string | null;
  actor_role: string | null;
};

export type AiSuggestion = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  confidence: number | null;
  model: string | null;
  note: string | null;
  created_at: string;
};

export type Supplier = {
  id: string;
  name: string;
  trading_name: string | null;
  supplier_type: "registered" | "informal" | "unknown";
  vat_status: "registered" | "not_registered" | "unknown" | "pending_verification";
  address?: string | null;
  phone: string | null;
  tin?: string | null;
  contact?: string | null;
  verified?: boolean;
};

export type Project = { id: string; code: string; name: string; status: "active" | "completed"; company_wide: boolean };
export type Category = { id: string; code: string; name: string; account_code: string | null };
export type Meta = {
  company: { id: string; name: string; currency: string; retention_years: number };
  projects: Project[];
  categories: Category[];
  suppliers: Supplier[];
  supervisors: { id: string; name: string; role: string }[];
};

export type QueueStatus = "pending" | "uploading" | "synced" | "failed";

export type QueuedSubmission = {
  localId: string;
  status: QueueStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  syncedAt: string | null;
  serverExpenseId: string | null;
  internalId: string;
  payload: Record<string, unknown>;
  files: { name: string; mime: string; dataUrl: string; docType: string; origin: string }[];
};
