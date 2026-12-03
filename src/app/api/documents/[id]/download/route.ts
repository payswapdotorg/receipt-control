import { NextRequest, NextResponse } from "next/server";
import { errorResponse, requireUser } from "@/lib/auth";
import { presignGetUrl } from "@/lib/r2";
import { readDocumentForUser } from "@/lib/services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Secure document download. Access is authorized per user + company (workers
 * restricted to their own submissions), then served via a short-lived presigned
 * URL - uploaded evidence is never publicly accessible.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser(req.headers.get("authorization"));
    const doc = await readDocumentForUser(user, id);
    const url = presignGetUrl(doc.key, 60);
    return NextResponse.redirect(url, { status: 302 });
  } catch (err) {
    return errorResponse(err);
  }
}
