import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getSummaryRequestState, requeueSummary } from "@/lib/discovery";
import { getLlmSettingsView, getModelForPurpose } from "@/lib/settings";
import { summarySetupReason } from "@/lib/summary-readiness";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const { id } = await context.params;
  const state = await getSummaryRequestState(id);
  if (!state.exists) {
    return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  }
  if (state.cached) {
    return NextResponse.json({ ok: true, status: "cached" });
  }
  if (state.activeStatus) {
    if (state.activeStatus === "blocked") {
      const reason = state.activeError?.startsWith("summary_budget:") ? "budget" : "provider";
      return NextResponse.json({ ok: false, status: "blocked", reason });
    }
    return NextResponse.json({ ok: true, status: "in_progress" });
  }

  const settings = await getLlmSettingsView();
  const summaryModel = await getModelForPurpose("summary");
  const setupReason = summarySetupReason({
    keySource: settings.keySource,
    providerStatus: settings.providerStatus,
    summaryModel,
  });
  if (setupReason) {
    return NextResponse.json(
      { error: { code: "summary_setup_required", reason: setupReason } },
      { status: 409 },
    );
  }

  const result = await requeueSummary(id);
  if (!result) {
    return NextResponse.json({ error: { code: "not_found" } }, { status: 404 });
  }
  return NextResponse.json({ ok: result.status === "queued" || result.status === "cached", ...result });
}
