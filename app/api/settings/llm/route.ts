import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import {
  getLlmSettingsView,
  LlmSettingsError,
  saveLlmSettings,
} from "@/lib/settings";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  return NextResponse.json(await getLlmSettingsView(), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function PUT(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const body = (await request.json().catch(() => ({}))) as {
    apiKey?: string;
    model?: string;
    discoveryModel?: string;
    agentModel?: string;
  };
  try {
    const view = await saveLlmSettings(body);
    return NextResponse.json(view, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof LlmSettingsError) {
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: { code: "settings_failed", message: "Could not save settings" } },
      { status: 500 },
    );
  }
}
