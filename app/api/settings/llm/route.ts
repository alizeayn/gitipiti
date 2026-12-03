import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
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

const settingsSchema = z.object({
  apiKey: z.string().max(512).optional(),
  model: z.string().max(100).optional(),
  discoveryModel: z.string().max(100).optional(),
  agentModel: z.string().max(100).optional(),
  summaryMode: z.enum(["manual", "automatic"]).optional(),
  monthlySummaryLimit: z.number().int().min(0).max(5000).optional(),
}).strict();

export async function PUT(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: { code: "invalid_settings" } }, { status: 400 });
  }
  try {
    const view = await saveLlmSettings(parsed.data);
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
