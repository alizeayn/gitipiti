import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { isProjectCursorValid, listProjectPage, type ProjectSort } from "@/lib/projects";

export const runtime = "nodejs";

function parseSort(value: string | null): ProjectSort {
  return value === "recent" || value === "new" || value === "discovered" ? value : "recommended";
}

function parseLimit(value: string | null): number | null {
  if (value === null) return 24;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= 100 ? parsed : null;
}

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiAuth(request);
  if (unauthorized) return unauthorized;

  const params = request.nextUrl.searchParams;
  const sort = parseSort(params.get("sort"));
  const cursor = params.get("after");
  const limit = parseLimit(params.get("limit"));
  const query = params.get("q")?.trim() ?? "";
  const source = params.get("source") ?? "all";
  const language = params.get("language") ?? "all";
  const manualOnly = params.get("manual") === "true";

  if (limit === null || query.length > 100 || !["all", "trending", "explore", "search", "manual"].includes(source) || language.length > 80 || (cursor && (cursor.length > 1024 || !isProjectCursorValid(cursor, sort)))) {
    return NextResponse.json({ error: { code: "invalid_query" } }, { status: 400 });
  }

  try {
    const page = await listProjectPage({
      limit,
      sort,
      cursor,
      filters: { query, source, language, manualOnly },
    });
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: { code: "projects_unavailable" } }, { status: 503 });
  }
}
