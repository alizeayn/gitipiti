import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { query } from "@/lib/db";
import { refreshRecommendationScores } from "@/lib/recommendation-store";
import { currentOwnerKey } from "@/lib/owner";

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
  const ownerKey = currentOwnerKey();
  if (body.value === null) {
    await query("DELETE FROM owner_feedback WHERE owner_key = $1 AND project_id = $2", [ownerKey, id]);
  } else {
    await query(
      `INSERT INTO owner_feedback (owner_key, project_id, value, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (owner_key, project_id) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [ownerKey, id, body.value],
    );
  }
  await refreshRecommendationScores(ownerKey);
  return NextResponse.json({ ok: true, value: body.value });
}
