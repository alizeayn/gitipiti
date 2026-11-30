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

export async function listProjects(limit = 500): Promise<Project[]> {
  const result = await query<ProjectRow>(
    `SELECT p.*, f.value AS feedback
     FROM projects p
     LEFT JOIN feedback f ON f.project_id = p.id
     ORDER BY p.recommendation_score DESC, p.discovered_at DESC, p.trend_rank ASC NULLS LAST
     LIMIT $1`,
    [Math.min(Math.max(limit, 1), 500)],
  );
  return decorateProjects(result.rows.map(toProject));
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
