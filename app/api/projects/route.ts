import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { listProjects, type ProjectSort } from "@/lib/projects";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;
  const rawSort = request.nextUrl.searchParams.get("sort");
  const sort: ProjectSort = rawSort === "recent" || rawSort === "new" || rawSort === "discovered" ? rawSort : "recommended";
  return NextResponse.json({ projects: await listProjects({ sort }) });
}
