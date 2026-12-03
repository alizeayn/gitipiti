import { NextResponse, type NextRequest } from "next/server";
import { isProjectCursorValid, listPublicProjectPreviewPage, type ProjectSort } from "@/lib/projects";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PublicProjectSort = Exclude<ProjectSort, "recommended">;

function parseSort(value: string | null): PublicProjectSort {
  return value === "new" || value === "discovered" ? value : "recent";
}

function parseLimit(value: string | null): number | null {
  if (value === null) return 24;
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= 100 ? parsed : null;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const sort = parseSort(params.get("sort"));
  const cursor = params.get("after");
  const limit = parseLimit(params.get("limit"));
  const query = params.get("q")?.trim() ?? "";
  const source = params.get("source") ?? "all";
  const language = params.get("language") ?? "all";

  if (limit === null || query.length > 100 || !["all", "trending", "explore", "search", "manual"].includes(source) || language.length > 80 || (cursor && (cursor.length > 1024 || !isProjectCursorValid(cursor, sort)))) {
    return NextResponse.json({ error: { code: "invalid_query" } }, { status: 400 });
  }

  try {
    const page = await listPublicProjectPreviewPage({
      limit,
      sort,
      cursor,
      filters: { query, source, language },
    });
    return NextResponse.json(page, {
      headers: {
        "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch {
    return NextResponse.json(
      { error: { code: "public_projects_unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
