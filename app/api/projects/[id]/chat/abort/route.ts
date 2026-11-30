import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  await context.params;
  const body = (await request.json().catch(() => ({}))) as { runId?: string };
  if (!body.runId) {
    return NextResponse.json({ error: { code: "invalid_run" } }, { status: 400 });
  }
  const agentUrl = process.env.AGENT_INTERNAL_URL || "http://agent:8080";
  const agentToken = process.env.AGENT_INTERNAL_TOKEN;
  if (!agentToken) {
    return NextResponse.json({ error: { code: "agent_not_configured" } }, { status: 503 });
  }
  try {
    const response = await fetch(`${agentUrl.replace(/\/$/, "")}/v1/abort`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${agentToken}` },
      body: JSON.stringify({ runId: body.runId }),
    });
    return NextResponse.json({ ok: response.ok }, { status: response.ok ? 200 : response.status });
  } catch {
    return NextResponse.json({ error: { code: "agent_unavailable" } }, { status: 503 });
  }
}
