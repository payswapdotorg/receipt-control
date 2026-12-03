# API Contract

All endpoints are JSON unless noted. Authentication: httpOnly session cookie
(`rc_session`) or `Authorization: Bearer <session-token | rcmcp_ MCP key>`.
Authorization (roles, company scoping, workflow preconditions) is enforced
server-side; clients must never be trusted with IDs.

## Auth
| Method/Path | Roles | Notes |
|---|---|---|
| POST /api/auth/login {email,password} | public | sets cookie, returns bearer token |
| POST /api/auth/logout | any | clears session |
| GET /api/auth/me | any | session user + company |

## Reference
| GET /api/meta | any | company, projects, categories, suppliers, supervisors |

## Suppliers
| GET /api/suppliers?query= | any | registry search |
| POST /api/suppliers {name, supplier_type, vat_status, ...} | any | workers may register informal suppliers; duplicate name → 409 |
| PATCH /api/suppliers/{id} {..., verify?} | finance, accountant, admin | updates + verification stamp |

## Projects
| GET /api/projects | any | includes expenditure totals |
| POST /api/projects {code,name,...} | admin | |

## Expenses
| GET /api/expenses | any | workers forced to own; filters: month, from, to, queue, project_id, supplier_id, worker_id, category_id, evidence_type, tax_status, physical_status, finance_status, operational_status, q, page, pageSize, format=csv |
| POST /api/expenses | any | ExpenseInput; server generates internal_id when absent; client-generated IDs validated; idempotency_key dedupes offline retries; returns warnings[] |
| GET /api/expenses/{id} | owner-worker or staff | full detail: documents, audit_history, ai_suggestions |
| PATCH /api/expenses/{id} {amendment_reason, ...} | owner (pending) or staff | audited amendment |
| POST /api/expenses/{id}/action | per action | verify_operational (supervisor), verify_finance (finance), tax (accountant), physical (finance), flag_exception (finance+), void (admin) |
| GET /api/expenses/{id}/print/voucher | owner-worker or staff | printable internal petty cash voucher (HTML) |
| GET /api/expenses/{id}/print/cover-sheet | staff | filing cover sheet with QR |

Queues (`queue=`): pending_supervisor, pending_finance, pending_tax, missing_originals, missing_invoice, unverified, exceptions.

## Documents
| POST /api/documents (multipart: file, expense_id, doc_type, origin, comments) | owner-worker (pending) or staff | jpeg/png/webp/heic/pdf ≤12MB; SHA-256 dedupe per expense |
| GET /api/documents/{id}/download | owner-worker or staff | 302 → 60s presigned R2 URL |

## Reports (staff; supervisors included)
| GET /api/reports/summary?month= | KPIs + by project/supplier/category |
| GET /api/reports/ledger?month=&format=csv | complete receipt register |
| GET /api/reports/exceptions/{kind}?month= | missing_invoice, missing_originals, unverified, incomplete, pending_supervisor, pending_finance, vat, petty_cash, by_project, by_supplier, by_category |
| GET /api/reports/audit-pack?month= | audit pack manifest (registers, evidence links, vouchers, filing index) |

## AI (suggestions only, provenance stored)
| POST /api/ai/extract {document_id} | vision OCR of a receipt image |
| POST /api/ai/suggest-category {expense_id} | category suggestion |

## MCP
| POST /api/mcp | JSON-RPC 2.0: initialize, tools/list (16 tools), tools/call; auth via bearer |
| GET /api/mcp | capability document |

## Keys
| GET /api/keys | admin, finance | list MCP keys |
| POST /api/keys {label} | admin, finance | create rcmcp_ key (plaintext shown once) |

## Status codes
400 validation (server returns the specific business reason — e.g. which
explanation is missing) · 401 unauthenticated · 403 role/workflow denial
(includes reason, e.g. self-approval) · 404 not found or cross-tenant ·
409 duplicate supplier name.
