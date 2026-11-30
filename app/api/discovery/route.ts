import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { discoverProjects } from "@/lib/discovery";
import { query } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  try {
    const result = await discoverProjects();
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        error: {
          code: "discovery_failed",
          message: error instanceof Error ? error.message : "Discovery failed",
        },
      },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const result = await query(
    `SELECT id, source, status, fetched, upserted, queued, errors, started_at, finished_at
     FROM discovery_runs ORDER BY started_at DESC LIMIT 1`,
  );
  return NextResponse.json({ run: result.rows[0] ?? null });
}
