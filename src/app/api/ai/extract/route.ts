import { NextRequest, NextResponse } from "next/server";
import { audit, errorResponse, HttpError, requireUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { getObject } from "@/lib/r2";
import { extractReceiptFields } from "@/lib/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * OCR / document extraction. Returns SUGGESTED values with model provenance and
 * stores them in ai_suggestions. Workers confirm or correct before anything
 * becomes authoritative; the AI never writes to the financial record directly.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req.headers.get("authorization"));
    const body = (await req.json().catch(() => ({}))) as { document_id?: string };
    if (!body.document_id) throw new HttpError(400, "document_id is required");
    const rows = await q(
      `select d.*, e.worker_id, e.internal_id, d.id as doc_id from documents d join expenses e on e.id = d.expense_id
       where d.id = $1 and d.company_id = $2`,
      [body.document_id, user.company_id],
    );
    if (rows.length === 0) throw new HttpError(404, "Document not found");
    const doc = rows[0];
    if (user.role === "worker" && doc.worker_id !== user.id) throw new HttpError(403, "Workers may process their own documents only");
    if (!/^(image\/(jpeg|png|webp|heic))/.test(doc.mime_type ?? "")) {
      throw new HttpError(400, "AI extraction currently supports image documents (jpeg/png/webp/heic)");
    }

    const buf = await getObject(doc.file_key);
    const result = await extractReceiptFields(buf.toString("base64"), doc.mime_type!);

    const stored = await q(
      `insert into ai_suggestions (expense_id, document_id, kind, payload, confidence, model, note)
       values ($1,$2,'extract',$3::jsonb,$4,$5,$6) returning id`,
      [
        doc.expense_id, doc.doc_id,
        JSON.stringify(result.ok ? result.data : { error: result.error }),
        result.ok ? Number((result.data as { confidence?: number }).confidence ?? 0.6) : 0,
        result.ok ? result.model : "none",
        result.ok ? "Suggested values - confirm or correct before saving to the transaction" : result.error,
      ],
    );
    await audit(user.company_id, doc.expense_id, user.id, "ai.extract_suggested", { document_id: doc.doc_id, ok: result.ok, model: result.ok ? result.model : "none" });
    return NextResponse.json({
      suggestion_id: stored[0].id,
      ok: result.ok,
      model: result.ok ? result.model : "none",
      suggestions: result.ok ? result.data : null,
      error: result.ok ? null : result.error,
      note: "AI-suggested values with provenance. They are suggestions only - never authoritative accounting decisions.",
    });
  } catch (err) {
    return errorResponse(err);
  }
}
