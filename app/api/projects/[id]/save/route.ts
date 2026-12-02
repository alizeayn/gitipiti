import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getProject, setProjectSaved } from "@/lib/projects";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const { id } = await context.params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { saved?: boolean };
  if (typeof body.saved !== "boolean") {
    return NextResponse.json({ error: { code: "invalid_value" } }, { status: 400 });
  }
  const saved = await setProjectSaved(id, body.saved);
  return NextResponse.json({ ok: true, saved });
}
