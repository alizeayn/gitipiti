import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { getProcessingCounts } from "@/lib/projects";
import { query } from "@/lib/db";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const tasks = await query(
    `SELECT status, count(*)::int AS count FROM processing_tasks GROUP BY status`,
  );
  return NextResponse.json({
    projects: await getProcessingCounts(),
    tasks: Object.fromEntries(tasks.rows.map((row) => [row.status, row.count])),
  });
}
