import QRCode from "qrcode";

type Company = { name: string; currency: string };
type Expense = Record<string, any>;

const PRINT_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Georgia, 'Times New Roman', serif; color: #111; padding: 24px; max-width: 780px; }
  .banner { border: 3px double #111; padding: 10px 14px; text-align: center; font-weight: bold;
            font-size: 15px; letter-spacing: 0.4px; margin-bottom: 14px; background: #f5f5f5; }
  h1 { font-size: 18px; text-align: center; margin-bottom: 4px; }
  .sub { text-align: center; font-size: 12px; color: #333; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td, th { border: 1px solid #444; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #efefef; width: 30%; font-weight: bold; }
  .warn { border: 2px solid #111; background: #fff3cd; padding: 8px 12px; font-size: 12px; margin-top: 14px; }
  .sig { margin-top: 26px; display: flex; gap: 18px; page-break-inside: avoid; }
  .sig div { flex: 1; border-top: 1px solid #111; padding-top: 4px; font-size: 11px; text-align: center; }
  .qr { text-align: center; margin-top: 18px; }
  .qr img, .qr svg { width: 110px; height: 110px; }
  .qr .cap { font-size: 10px; color: #333; margin-top: 4px; }
  .foot { margin-top: 16px; font-size: 10px; color: #444; text-align: justify; }
  @media print { body { padding: 10mm; } .noprint { display: none; } }
`;

export function money(v: unknown, currency = "GHS"): string {
  const n = Number(v ?? 0);
  return `${currency} ${n.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const STATUS_LABELS: Record<string, string> = {
  vat_invoice: "GRA VAT tax invoice (supplier-issued)",
  electronic_invoice: "Electronic / Certified Invoicing System invoice",
  ordinary_receipt: "Ordinary supplier receipt (non-VAT)",
  handwritten_receipt: "Handwritten supplier receipt",
  no_receipt: "No supplier receipt issued - internal petty cash voucher",
  incomplete_receipt: "Incomplete receipt - requires explanation",
  unclear_receipt: "Unclear receipt - requires explanation",
};

async function qrSvg(text: string): Promise<string> {
  try {
    return await QRCode.toString(text, { type: "svg", margin: 0, width: 220 });
  } catch {
    return "";
  }
}

/**
 * INTERNAL PETTY CASH EXPENSE VOUCHER. Prominently marked as NOT a supplier
 * tax invoice; never rendered to look like a supplier document.
 */
export async function voucherHtml(
  company: Company,
  e: Expense,
  appUrl: string,
): Promise<string> {
  const qr = await qrSvg(`${appUrl}/?expense=${e.internal_id}`);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Internal Petty Cash Voucher ${e.internal_id}</title><style>${PRINT_CSS}</style></head><body>
  <div class="banner">INTERNAL PETTY CASH EXPENSE VOUCHER &mdash; NOT A SUPPLIER TAX INVOICE</div>
  <h1>${company.name}</h1>
  <div class="sub">Internal Receipt &amp; Expense Control System &mdash; company-issued document</div>
  <table>
    <tr><th>Internal transaction ID</th><td><strong>${e.internal_id}</strong></td></tr>
    <tr><th>Purchase date</th><td>${e.transaction_date}</td></tr>
    <tr><th>Paid to (actual supplier / recipient)</th><td>${e.supplier_name || e.supplier_display || "(to be completed)"}${e.supplier_id ? " (registered supplier record)" : ""}</td></tr>
    <tr><th>Telephone</th><td>${e.supplier_phone || e.supplier_phone_reg || "not available"}</td></tr>
    <tr><th>Location</th><td>${e.supplier_location || e.supplier_address || "not recorded"}</td></tr>
    <tr><th>Purchase description</th><td>${e.description}</td></tr>
    <tr><th>Quantity &amp; unit</th><td>${e.quantity} ${e.unit}${e.unit_price ? ` @ ${money(e.unit_price, company.currency)}` : ""}</td></tr>
    <tr><th>Amount paid</th><td><strong>${money(e.amount, e.currency || company.currency)}</strong></td></tr>
    <tr><th>Payment method</th><td>${String(e.payment_method).replace("_", " ")}${e.payment_reference ? ` (ref: ${e.payment_reference})` : ""}</td></tr>
    <tr><th>Project / site</th><td>${e.project_code ? `${e.project_code} — ${e.project_name}` : "Company-wide"}</td></tr>
    <tr><th>Reason no supplier receipt was issued</th><td>${e.no_receipt_reason || "(reason not recorded)"}</td></tr>
    <tr><th>Goods / services received</th><td>${e.goods_received ? "Confirmed received" : "To be confirmed"}</td></tr>
    <tr><th>Supplier acknowledgment</th><td>${e.supplier_ack ? "Obtained" : "Not obtainable - independent supervisor verification required"}</td></tr>
  </table>
  <div class="warn"><strong>Purchaser declaration:</strong> I certify that this expenditure was made for company business, the amount stated was actually paid, and no supplier receipt was issued for this transaction.</div>
  <div class="warn"><strong>Tax notice:</strong> This voucher is an internal record of a genuine expenditure. It is <strong>not a VAT tax invoice</strong> issued under the Ghana VAT Act, 2025 (Act 1151) and does not by itself establish entitlement to input VAT or income-tax deductibility. Tax treatment is assessed separately by the company accountant.</div>
  <div class="sig">
    <div>Purchaser<br>${e.worker_name || ""}<br>Date / thumbprint</div>
    <div>Supplier acknowledgment<br>(name / thumbprint, where obtainable)</div>
    <div>Site supervisor verification<br>${"____________________"}<br>Date</div>
    <div>Finance review<br>${"____________________"}<br>Date</div>
  </div>
  <div class="qr">${qr}<div class="cap">Scan to open transaction ${e.internal_id} in the Receipt Control system</div></div>
  <div class="foot">Generated by the Receipt &amp; Expense Control System for ${company.name}. Retain with the physical filing record; retention period ${company.retention_years ?? 6}+ years per company policy and applicable record-keeping requirements (Revenue Administration Act, 2016 (Act 915), s. 27).</div>
  <script>window.onload = () => setTimeout(() => window.print(), 400);</script>
  </body></html>`;
}

/** Printable filing cover sheet with QR linking to the transaction record. */
export async function coverSheetHtml(
  company: Company,
  e: Expense,
  docs: { doc_type: string; origin: string; original_filename: string | null; verification_status: string }[],
  appUrl: string,
): Promise<string> {
  const qr = await qrSvg(`${appUrl}/?expense=${e.internal_id}`);
  const docRows = docs.length
    ? docs.map((d) => `<tr><td>${d.doc_type.replace(/_/g, " ")}</td><td>${d.origin.replace(/_/g, " ")}</td><td>${d.original_filename ?? ""}</td><td>${d.verification_status}</td></tr>`).join("")
    : `<tr><td colspan="4">No documents attached yet</td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Cover sheet ${e.internal_id}</title><style>${PRINT_CSS}</style></head><body>
  <h1>Physical Document Filing Cover Sheet</h1>
  <div class="sub">${company.name} &mdash; Receipt &amp; Expense Control System</div>
  <table>
    <tr><th>Internal transaction ID</th><td><strong>${e.internal_id}</strong></td></tr>
    <tr><th>Supplier</th><td>${e.supplier_name || e.supplier_display || "(unidentified)"}${e.supplier_id ? " (registered record)" : ""}</td></tr>
    <tr><th>Transaction date</th><td>${e.transaction_date}</td></tr>
    <tr><th>Amount</th><td>${money(e.amount, e.currency || company.currency)} (${String(e.payment_method).replace("_", " ")})</td></tr>
    <tr><th>Document classification</th><td>${STATUS_LABELS[e.evidence_type] ?? e.evidence_type}</td></tr>
    <tr><th>Project</th><td>${e.project_code ? `${e.project_code} — ${e.project_name}` : "Company-wide"}</td></tr>
    <tr><th>Physical status</th><td>${String(e.physical_status).replace(/_/g, " ")}${e.filing_location ? ` — ${e.filing_location}` : ""}</td></tr>
    <tr><th>Tax status</th><td>${String(e.tax_status).replace(/_/g, " ")} / income tax: ${String(e.income_tax_status).replace(/_/g, " ")}</td></tr>
  </table>
  <h1 style="font-size:14px; margin-top:14px; text-align:left;">Attached evidence on file</h1>
  <table><tr><th>Type</th><th>Origin</th><th>Filename</th><th>Verification</th></tr>${docRows}</table>
  <div class="warn">Filing procedure: worker photographs the document at site and keeps the physical original in the named weekly envelope; finance matches originals to this internal ID, files them in internal-ID order and records the filing location above.</div>
  <div class="qr">${qr}<div class="cap">Scan to retrieve the complete record of ${e.internal_id}</div></div>
  <script>window.onload = () => setTimeout(() => window.print(), 400);</script>
  </body></html>`;
}
