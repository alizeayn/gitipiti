import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  const started = Date.now();
  let database = "down";
  try {
    await getPool().query("SELECT 1");
    database = "up";
  } catch {
    database = "down";
  }
  return NextResponse.json(
    {
      ok: database === "up",
      service: "gitipiti",
      version: process.env.npm_package_version ?? "0.1.0",
      database,
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - started,
    },
    { status: database === "up" ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
