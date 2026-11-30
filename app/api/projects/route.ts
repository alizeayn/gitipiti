import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { listProjects } from "@/lib/projects";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  return NextResponse.json({ projects: await listProjects() });
}
