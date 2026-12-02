import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { startManualDiscovery } from "@/lib/discovery";
import { currentOwnerKey } from "@/lib/owner";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const body = (await request.json().catch(() => ({}))) as { url?: string };
  if (!body.url || body.url.length > 500) {
    return NextResponse.json({ error: { code: "invalid_url", message: "Enter a GitHub repository URL." } }, { status: 400 });
  }
  try {
    const result = await startManualDiscovery(body.url, currentOwnerKey());
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not add repository";
    return NextResponse.json({ error: { code: "invalid_url", message } }, { status: 400 });
  }
}
