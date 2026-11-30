import { NextResponse, type NextRequest } from "next/server";

export function requireInternalAuth(request: NextRequest): NextResponse | null {
  const expected = process.env.AGENT_INTERNAL_TOKEN;
  const provided = request.headers.get("authorization");
  if (!expected || provided !== `Bearer ${expected}`) {
    return NextResponse.json({ error: { code: "unauthorized" } }, { status: 401 });
  }
  return null;
}
