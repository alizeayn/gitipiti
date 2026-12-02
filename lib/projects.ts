import { query } from "./db";
import type { Project } from "./types";
import { decorateProjects } from "./recommendation-store";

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
  summary_error: string | null;
  feedback: "like" | "dislike" | null;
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

export function toProject(row: ProjectRow): Project {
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
    summarySections: row.summary_sections,
    summaryGeneratedAt: iso(row.summary_generated_at),
    summaryError: row.summary_error,
    feedback: row.feedback,
  };
}

export async function listProjects(options: { limit?: number; sort?: ProjectSort } = {}): Promise<Project[]> {
  const sort = options.sort ?? "recommended";
  const limit = Math.min(Math.max(options.limit ?? 500, 1), 500);
  const order =
    sort === "recent"
      ? "COALESCE(p.pushed_at, p.github_updated_at, p.discovered_at) DESC NULLS LAST"
      : sort === "new"
        ? "p.github_created_at DESC NULLS LAST, p.discovered_at DESC"
        : sort === "discovered"
          ? "p.discovered_at DESC"
          : "p.recommendation_score DESC, p.discovered_at DESC, p.trend_rank ASC NULLS LAST";
  const result = await query<ProjectRow>(
    `SELECT p.*, f.value AS feedback
     FROM projects p
     LEFT JOIN feedback f ON f.project_id = p.id
     ORDER BY ${order}
     LIMIT $1`,
    [limit],
  );
  const projects = decorateProjects(result.rows.map(toProject));
  return sortProjects(projects, sort);
}

export async function getProjectByFullName(fullName: string): Promise<Project | null> {
  const result = await query<ProjectRow>(
    `SELECT p.*, f.value AS feedback
     FROM projects p
     LEFT JOIN feedback f ON f.project_id = p.id
     WHERE lower(p.full_name) = lower($1)
     LIMIT 1`,
    [fullName],
  );
  const row = result.rows[0];
  return row ? toProject(row) : null;
}

export async function getProject(id: string): Promise<Project | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const result = await query<ProjectRow>(
    `SELECT p.*, f.value AS feedback
     FROM projects p
     LEFT JOIN feedback f ON f.project_id = p.id
     WHERE p.id = $1`,
    [id],
  );
  const row = result.rows[0];
  return row ? toProject(row) : null;
}

export async function getProcessingCounts(): Promise<Record<string, number>> {
  const result = await query<{ status: string; count: string }>(
    `SELECT summary_status AS status, count(*)::text AS count
     FROM projects GROUP BY summary_status`,
  );
  return Object.fromEntries(result.rows.map((row) => [row.status, Number(row.count)]));
}
