import { NextRequest, NextResponse } from "next/server";
import { authUser, errorResponse } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await authUser(req.headers.get("authorization"));
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    return NextResponse.json({ user });
  } catch (err) {
    return errorResponse(err);
  }
}
