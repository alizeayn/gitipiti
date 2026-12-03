import { query } from "./db";
import type { Project } from "./types";
import { decorateProjects } from "./recommendation-store";
import { isSummaryOutdated } from "./summary-meta";

export const OWNER_KEY = process.env.OWNER_KEY || "owner";

type ProjectRow = {
  id: string;
  github_id: string | number;
  full_name: string;
  owner: string;
  name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  github_size_kb: number | null;
  topics: string[] | null;
  default_branch: string | null;
  pushed_at: Date | string | null;
  github_created_at: Date | string | null;
  github_updated_at: Date | string | null;
  metadata_checked_at: Date | string | null;
  trend_rank: number | null;
  stars_gained: number | null;
  source: string;
  sources: string[] | null;
  is_manual: boolean;
  discovered_at: Date | string;
  last_discovered_at: Date | string | null;
  updated_at: Date | string;
  recommendation_score: string | number | null;
  recommendation_reason: Project["recommendationReason"] | null;
  recommendation_updated_at: Date | string | null;
  summary_status: Project["summaryStatus"];
  summary_model: string | null;
  summary_sections: Project["summarySections"];
  summary_generated_at: Date | string | null;
  summary_revision: string | null;
  summary_source_pushed_at: Date | string | null;
  summary_input_hash: string | null;
  summary_prompt_version: string | null;
  summary_schema_version: string | null;
  summary_error: string | null;
  feedback: "like" | "dislike" | null;
  saved: boolean;
};

type ProjectCursorRow = Pick<ProjectRow, "id" | "pushed_at" | "github_updated_at" | "github_created_at" | "discovered_at"> & {
  recommendation_score?: string | number | null;
};

function iso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

export type ProjectSort = "recommended" | "recent" | "new" | "discovered";

export function sortProjects(projects: Project[], sort: ProjectSort): Project[] {
  if (sort === "recommended") return projects;
  const copy = [...projects];
  if (sort === "recent") {
    return copy.sort((a, b) => {
      const aTime = new Date(a.pushedAt ?? a.githubUpdatedAt ?? a.discoveredAt).getTime();
      const bTime = new Date(b.pushedAt ?? b.githubUpdatedAt ?? b.discoveredAt).getTime();
      return bTime - aTime;
    });
  }
  if (sort === "new") {
    return copy.sort((a, b) => {
      const aTime = a.githubCreatedAt ? new Date(a.githubCreatedAt).getTime() : 0;
      const bTime = b.githubCreatedAt ? new Date(b.githubCreatedAt).getTime() : 0;
      return bTime - aTime || new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime();
    });
  }
  return copy.sort((a, b) => new Date(b.discoveredAt).getTime() - new Date(a.discoveredAt).getTime());
}

export function toProject(row: ProjectRow, options: { summaryOverviewOnly?: boolean } = {}): Project {
  return {
    id: row.id,
    githubId: Number(row.github_id),
    fullName: row.full_name,
    owner: row.owner,
    name: row.name,
    htmlUrl: row.html_url,
    description: row.description,
    language: row.language,
    stars: row.stars,
    forks: row.forks,
    githubSizeKb: row.github_size_kb,
    topics: row.topics ?? [],
    defaultBranch: row.default_branch,
    pushedAt: iso(row.pushed_at),
    githubCreatedAt: iso(row.github_created_at),
    githubUpdatedAt: iso(row.github_updated_at),
    metadataCheckedAt: iso(row.metadata_checked_at),
    trendRank: row.trend_rank,
    starsGained: row.stars_gained,
    source: row.source,
    sources: row.sources?.length ? row.sources : [row.source],
    isManual: row.is_manual,
    discoveredAt: iso(row.discovered_at) ?? new Date().toISOString(),
    lastDiscoveredAt: iso(row.last_discovered_at),
    updatedAt: iso(row.updated_at) ?? new Date().toISOString(),
    recommendationScore: Number(row.recommendation_score ?? 0),
    recommendationReason: row.recommendation_reason,
    recommendationUpdatedAt: iso(row.recommendation_updated_at),
    summaryStatus: row.summary_status,
    summaryModel: row.summary_model,
    summarySections: options.summaryOverviewOnly && row.summary_sections
      ? { overview: row.summary_sections.overview } as Project["summarySections"]
      : row.summary_sections,
    summaryGeneratedAt: iso(row.summary_generated_at),
    summaryRevision: row.summary_revision,
    summarySourcePushedAt: iso(row.summary_source_pushed_at),
    summaryInputHash: row.summary_input_hash,
    summaryPromptVersion: row.summary_prompt_version,
    summarySchemaVersion: row.summary_schema_version,
    summaryOutdated: isSummaryOutdated({
      hasSummary: Boolean(row.summary_sections),
      generatedAt: row.summary_generated_at,
      pushedAt: row.pushed_at,
      sourcePushedAt: row.summary_source_pushed_at,
    }),
    summaryError: row.summary_error,
    feedback: row.feedback,
    saved: Boolean(row.saved),
  };
}

export type ProjectPageFilters = {
  query?: string;
  source?: string;
  language?: string;
  manualOnly?: boolean;
};

export type ProjectPage<T> = {
  projects: T[];
  nextCursor: string | null;
  total: number | null;
};

export type PublicProjectPreview = {
  id: string;
  fullName: string;
  owner: string;
  name: string;
  htmlUrl: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  topics: string[];
  pushedAt: string | null;
  githubCreatedAt: string | null;
  discoveredAt: string;
  trendRank: number | null;
  starsGained: number | null;
  source: string;
  sources: string[];
};

export type ProjectPageCursor = { sort: ProjectSort; primary: string; secondary?: string; id: string };
type ProjectCursor = ProjectPageCursor;
const CURSOR_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PAGE_SIZE_MAX = 100;
const EPOCH = new Date(0).toISOString();

export function encodeProjectCursor(cursor: ProjectPageCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function isProjectCursorValid(value: string | null | undefined, sort: ProjectSort): boolean {
  if (!value) return true;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<ProjectCursor>;
    if (parsed.sort !== sort || typeof parsed.primary !== "string" || !CURSOR_UUID.test(parsed.id ?? "")) return false;
    if (sort === "recommended") {
      return Number.isFinite(Number(parsed.primary)) && typeof parsed.secondary === "string" && Number.isFinite(Date.parse(parsed.secondary));
    }
    if (sort === "new") {
      return Number.isFinite(Date.parse(parsed.primary)) && typeof parsed.secondary === "string" && Number.isFinite(Date.parse(parsed.secondary));
    }
    return Number.isFinite(Date.parse(parsed.primary));
  } catch {
    return false;
  }
}

function cursorForRow(row: ProjectCursorRow, sort: ProjectSort): string {
  if (sort === "recent") {
    return encodeProjectCursor({ sort, primary: iso(row.pushed_at ?? row.github_updated_at) ?? iso(row.discovered_at)!, id: row.id });
  }
  if (sort === "new") {
    return encodeProjectCursor({ sort, primary: iso(row.github_created_at) ?? EPOCH, secondary: iso(row.discovered_at)!, id: row.id });
  }
  if (sort === "recommended") {
    return encodeProjectCursor({ sort, primary: String(Number(row.recommendation_score ?? 0)), secondary: iso(row.discovered_at)!, id: row.id });
  }
  return encodeProjectCursor({ sort, primary: iso(row.discovered_at)!, id: row.id });
}

function makeFilters(filters: ProjectPageFilters, startAt: number): { sql: string; values: unknown[] } {
  const clauses: string[] = [];
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return `$${startAt + values.length - 1}`;
  };
  const needle = filters.query?.trim().slice(0, 100);
  if (needle) {
    const value = bind(needle);
    clauses.push(`(
      lower(p.full_name) LIKE '%' || lower(${value}) || '%'
      OR lower(COALESCE(p.description, '')) LIKE '%' || lower(${value}) || '%'
      OR EXISTS (SELECT 1 FROM unnest(p.topics) AS topic_item(value) WHERE lower(topic_item.value) LIKE '%' || lower(${value}) || '%')
    )`);
  }
  const source = filters.source?.trim();
  if (source && source !== "all") {
    const value = bind(source);
    clauses.push(`(p.source = ${value} OR ${value} = ANY(p.sources))`);
  }
  const language = filters.language?.trim();
  if (language && language !== "all") clauses.push(`lower(p.language) = lower(${bind(language.slice(0, 80))})`);
  if (filters.manualOnly) clauses.push("p.is_manual = true");
  return { sql: clauses.length ? clauses.join(" AND ") : "TRUE", values };
}

function orderFor(sort: ProjectSort): { order: string; cursor: string } {
  if (sort === "recent") return {
    order: "COALESCE(p.pushed_at, p.github_updated_at, p.discovered_at) DESC, p.id DESC",
    cursor: "(COALESCE(p.pushed_at, p.github_updated_at, p.discovered_at), p.id) < ($CURSOR_PRIMARY::timestamptz, $CURSOR_ID::uuid)",
  };
  if (sort === "new") return {
    order: "COALESCE(p.github_created_at, 'epoch'::timestamptz) DESC, p.discovered_at DESC, p.id DESC",
    cursor: "(COALESCE(p.github_created_at, 'epoch'::timestamptz), p.discovered_at, p.id) < ($CURSOR_PRIMARY::timestamptz, $CURSOR_SECONDARY::timestamptz, $CURSOR_ID::uuid)",
  };
  if (sort === "recommended") return {
    order: "p.recommendation_score DESC, p.discovered_at DESC, p.id DESC",
    cursor: "(p.recommendation_score, p.discovered_at, p.id) < ($CURSOR_PRIMARY::numeric, $CURSOR_SECONDARY::timestamptz, $CURSOR_ID::uuid)",
  };
  return {
    order: "p.discovered_at DESC, p.id DESC",
    cursor: "(p.discovered_at, p.id) < ($CURSOR_PRIMARY::timestamptz, $CURSOR_ID::uuid)",
  };
}

function cursorClause(cursor: string | null | undefined, sort: ProjectSort, startAt: number): { sql: string; values: unknown[] } {
  if (!cursor) return { sql: "", values: [] };
  if (!isProjectCursorValid(cursor, sort)) throw new Error("Invalid project cursor");
  const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as ProjectCursor;
  const { cursor: template } = orderFor(sort);
  const hasSecondary = sort === "new" || sort === "recommended";
  let sql = template.replace("$CURSOR_PRIMARY", `$${startAt}`);
  if (hasSecondary) {
    sql = sql.replace("$CURSOR_SECONDARY", `$${startAt + 1}`).replace("$CURSOR_ID", `$${startAt + 2}`);
  } else {
    sql = sql.replace("$CURSOR_ID", `$${startAt + 1}`);
  }
  const values = hasSecondary
    ? [parsed.primary, parsed.secondary, parsed.id]
    : [parsed.primary, parsed.id];
  return { sql, values };
}

export async function listProjectPage(options: {
  limit?: number;
  sort?: ProjectSort;
  cursor?: string | null;
  filters?: ProjectPageFilters;
} = {}): Promise<ProjectPage<Project>> {
  const sort = options.sort ?? "recent";
  const limit = Math.min(Math.max(options.limit ?? 24, 1), PAGE_SIZE_MAX);
  const filters = makeFilters(options.filters ?? {}, 2);
  const countFilters = makeFilters(options.filters ?? {}, 1);
  const countResult = options.cursor ? null : await query<{ count: string }>(
    `SELECT count(*)::text AS count FROM projects p WHERE ${countFilters.sql}`,
    countFilters.values,
  );
  const cursor = cursorClause(options.cursor, sort, 2 + filters.values.length);
  const { order } = orderFor(sort);
  const params = [OWNER_KEY, ...filters.values, ...cursor.values, limit + 1];
  const result = await query<ProjectRow>(
    `SELECT p.*, f.value AS feedback,
            EXISTS (SELECT 1 FROM saved_projects s WHERE s.project_id = p.id AND s.owner_key = $1) AS saved
     FROM projects p
     LEFT JOIN owner_feedback f ON f.project_id = p.id AND f.owner_key = $1
     WHERE ${filters.sql}${cursor.sql ? ` AND ${cursor.sql}` : ""}
     ORDER BY ${order}
     LIMIT $${params.length}`,
    params,
  );
  const hasMore = result.rows.length > limit;
  const rows = result.rows.slice(0, limit);
  const projects = sortProjects(decorateProjects(rows.map((row) => toProject(row, { summaryOverviewOnly: true }))), sort);
  return {
    projects,
    nextCursor: hasMore && rows.length ? cursorForRow(rows[rows.length - 1], sort) : null,
    total: countResult ? Number(countResult.rows[0]?.count ?? 0) : null,
  };
}

export type PublicProjectPreviewRow = Pick<ProjectRow, "id" | "full_name" | "owner" | "name" | "html_url" | "description" | "language" | "stars" | "forks" | "topics" | "pushed_at" | "github_created_at" | "github_updated_at" | "discovered_at" | "trend_rank" | "stars_gained" | "source" | "sources">;

export function toPublicProjectPreview(row: PublicProjectPreviewRow): PublicProjectPreview {
  return {
    id: row.id,
    fullName: row.full_name,
    owner: row.owner,
    name: row.name,
    htmlUrl: row.html_url,
    description: row.description,
    language: row.language,
    stars: row.stars,
    forks: row.forks,
    topics: row.topics ?? [],
    pushedAt: iso(row.pushed_at),
    githubCreatedAt: iso(row.github_created_at),
    discoveredAt: iso(row.discovered_at) ?? new Date().toISOString(),
    trendRank: row.trend_rank,
    starsGained: row.stars_gained,
    source: row.source,
    sources: row.sources?.length ? row.sources : [row.source],
  };
}

export async function listPublicProjectPreviewPage(options: {
  limit?: number;
  sort?: Exclude<ProjectSort, "recommended">;
  cursor?: string | null;
  filters?: ProjectPageFilters;
} = {}): Promise<ProjectPage<PublicProjectPreview>> {
  const sort = options.sort ?? "recent";
  const limit = Math.min(Math.max(options.limit ?? 24, 1), PAGE_SIZE_MAX);
  const filters = makeFilters(options.filters ?? {}, 1);
  const countFilters = makeFilters(options.filters ?? {}, 1);
  const countResult = options.cursor ? null : await query<{ count: string }>(
    `SELECT count(*)::text AS count FROM projects p WHERE ${countFilters.sql}`,
    countFilters.values,
  );
  const cursor = cursorClause(options.cursor, sort, 1 + filters.values.length);
  const { order } = orderFor(sort);
  const params = [...filters.values, ...cursor.values, limit + 1];
  const result = await query<PublicProjectPreviewRow>(
    `SELECT p.id, p.full_name, p.owner, p.name, p.html_url, p.description, p.language,
            p.stars, p.forks, p.topics, p.pushed_at, p.github_created_at, p.github_updated_at, p.discovered_at,
            p.trend_rank, p.stars_gained, p.source, p.sources
     FROM projects p
     WHERE ${filters.sql}${cursor.sql ? ` AND ${cursor.sql}` : ""}
     ORDER BY ${order}
     LIMIT $${params.length}`,
    params,
  );
  const hasMore = result.rows.length > limit;
  const rows = result.rows.slice(0, limit);
  return {
    projects: rows.map(toPublicProjectPreview),
    nextCursor: hasMore && rows.length ? cursorForRow(rows[rows.length - 1], sort) : null,
    total: countResult ? Number(countResult.rows[0]?.count ?? 0) : null,
  };
}

export async function getPublicProjectPreview(id: string): Promise<PublicProjectPreview | null> {
  if (!CURSOR_UUID.test(id)) return null;
  const result = await query<PublicProjectPreviewRow>(
    `SELECT id, full_name, owner, name, html_url, description, language, stars, forks,
            topics, pushed_at, github_created_at, github_updated_at, discovered_at, trend_rank, stars_gained, source, sources
     FROM projects WHERE id = $1 LIMIT 1`,
    [id],
  );
  return result.rows[0] ? toPublicProjectPreview(result.rows[0]) : null;
}

export async function getProjectByFullName(fullName: string): Promise<Project | null> {
  const result = await query<ProjectRow>(
    `SELECT p.*, f.value AS feedback,
            EXISTS (SELECT 1 FROM saved_projects s WHERE s.project_id = p.id AND s.owner_key = $2) AS saved
     FROM projects p
     LEFT JOIN owner_feedback f ON f.project_id = p.id AND f.owner_key = $2
     WHERE lower(p.full_name) = lower($1)
     LIMIT 1`,
    [fullName, OWNER_KEY],
  );
  const row = result.rows[0];
  return row ? toProject(row) : null;
}

export async function getProject(id: string): Promise<Project | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const result = await query<ProjectRow>(
    `SELECT p.*, f.value AS feedback,
            EXISTS (SELECT 1 FROM saved_projects s WHERE s.project_id = p.id AND s.owner_key = $2) AS saved
     FROM projects p
     LEFT JOIN owner_feedback f ON f.project_id = p.id AND f.owner_key = $2
     WHERE p.id = $1`,
    [id, OWNER_KEY],
  );
  const row = result.rows[0];
  return row ? toProject(row) : null;
}

export async function listSavedProjects(): Promise<Project[]> {
  const result = await query<ProjectRow>(
    `SELECT p.*, f.value AS feedback, true AS saved
     FROM saved_projects s
     JOIN projects p ON p.id = s.project_id
     LEFT JOIN owner_feedback f ON f.project_id = p.id AND f.owner_key = $1
     WHERE s.owner_key = $1
     ORDER BY s.created_at DESC
     LIMIT 500`,
    [OWNER_KEY],
  );
  return result.rows.map((row) => toProject(row, { summaryOverviewOnly: true }));
}

export async function setProjectSaved(projectId: string, saved: boolean): Promise<boolean> {
  if (saved) {
    await query(
      `INSERT INTO saved_projects (owner_key, project_id)
       VALUES ($1, $2)
       ON CONFLICT (owner_key, project_id) DO NOTHING`,
      [OWNER_KEY, projectId],
    );
  } else {
    await query("DELETE FROM saved_projects WHERE owner_key = $1 AND project_id = $2", [OWNER_KEY, projectId]);
  }
  return saved;
}

export async function getProcessingCounts(): Promise<Record<string, number>> {
  const result = await query<{ status: string; count: string }>(
    `SELECT summary_status AS status, count(*)::text AS count
     FROM projects GROUP BY summary_status`,
  );
  return Object.fromEntries(result.rows.map((row) => [row.status, Number(row.count)]));
}
