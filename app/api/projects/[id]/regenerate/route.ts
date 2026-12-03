import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { requeueSummary } from "@/lib/discovery";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const { id } = await context.params;
  const result = await requeueSummary(id);
  if (!result) {
    return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  }
  return NextResponse.json({ ok: true, ...result });
}
