import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { query } from "@/lib/db";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { value?: string };
  if (body.value !== "like" && body.value !== "dislike") {
    return NextResponse.json({ error: { code: "invalid_value" } }, { status: 400 });
  }
  await query(
    `INSERT INTO feedback (project_id, value, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (project_id) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [id, body.value],
  );
  return NextResponse.json({ ok: true, value: body.value });
}
