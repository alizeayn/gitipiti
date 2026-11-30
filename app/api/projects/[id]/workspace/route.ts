import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getProject } from "@/lib/projects";
import { enqueueWorkspace, getWorkspace } from "@/lib/workspace";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const { id } = await context.params;
  const workspace = await getWorkspace(id);
  const status = workspace?.status === "ready" && (workspace.context_version ?? 0) < 2
    ? "missing"
    : workspace?.status ?? "missing";
  return NextResponse.json({
    status,
    path: workspace?.path ?? null,
    revision: workspace?.revision ?? null,
    sizeBytes: workspace?.size_bytes ? Number(workspace.size_bytes) : null,
    error: workspace?.error ?? null,
  });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const { id } = await context.params;
  const project = await getProject(id);
  if (!project) return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  await enqueueWorkspace(project.id, project.pushedAt);
  return NextResponse.json({ status: "queued" }, { status: 202 });
}
