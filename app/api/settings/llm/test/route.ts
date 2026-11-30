import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { LlmSettingsError, testActiveKey } from "@/lib/settings";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  try {
    return NextResponse.json(await testActiveKey(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof LlmSettingsError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: { code: "test_failed", message: "Connection test failed" } },
      { status: 500 },
    );
  }
}
