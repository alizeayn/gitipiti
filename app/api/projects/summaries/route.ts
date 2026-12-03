import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth";
import { requestSummaryBatch } from "@/lib/discovery";

export const runtime = "nodejs";

const requestSchema = z.object({
  allMissing: z.boolean().optional(),
  projectIds: z.array(z.string().uuid()).min(1).max(5000).optional(),
}).strict().refine((value) => Boolean(value.allMissing) !== Boolean(value.projectIds), {
  message: "Choose allMissing or projectIds",
});

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: { code: "invalid_summary_request" } }, { status: 400 });
  }
  try {
    const result = await requestSummaryBatch({
      allMissing: parsed.data.allMissing,
      projectIds: parsed.data.projectIds,
    });
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: { code: "summary_request_failed" } }, { status: 500 });
  }
}
