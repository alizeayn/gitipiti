import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { query } from "@/lib/db";
import { refreshRecommendationScores } from "@/lib/recommendation-store";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as { value?: string };
  if (body.value !== "like" && body.value !== "dislike" && body.value !== null) {
    return NextResponse.json({ error: { code: "invalid_value" } }, { status: 400 });
  }
  if (body.value === null) {
    await query("DELETE FROM feedback WHERE project_id = $1", [id]);
  } else {
    await query(
      `INSERT INTO feedback (project_id, value, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (project_id) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [id, body.value],
    );
  }
  await refreshRecommendationScores();
  return NextResponse.json({ ok: true, value: body.value });
}
