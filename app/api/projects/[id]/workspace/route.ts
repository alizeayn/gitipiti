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
  const status = workspace?.status === "ready" && (workspace.context_version ?? 0) < 4
    ? "missing"
    : workspace?.status ?? "missing";
  return NextResponse.json({
    status,
    path: workspace?.path ?? null,
    revision: workspace?.revision ?? null,
    sizeBytes: workspace?.size_bytes ? Number(workspace.size_bytes) : null,
    prepareDurationMs: workspace?.prepare_duration_ms ?? null,
    lastCheckedAt: workspace?.last_checked_at ?? null,
    activityStatus: workspace?.activity_status ?? "missing",
    activityError: workspace?.activity_error ?? null,
    error: workspace?.error ?? null,
    excludedPaths: workspace?.excluded_paths ?? [],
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
  const body = (await request.json().catch(() => ({}))) as { refresh?: boolean };
  await enqueueWorkspace(project.id, project.pushedAt, { refresh: Boolean(body.refresh) });
  return NextResponse.json({ status: "queued", refresh: Boolean(body.refresh) }, { status: 202 });
}
