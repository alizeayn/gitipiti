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
  saved: boolean;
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
    summaryOutdated: isSummaryOutdated({
      hasSummary: Boolean(row.summary_sections),
      generatedAt: row.summary_generated_at,
      pushedAt: row.pushed_at,
    }),
    summaryError: row.summary_error,
    feedback: row.feedback,
    saved: Boolean(row.saved),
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
    `SELECT p.*, f.value AS feedback,
            EXISTS (SELECT 1 FROM saved_projects s WHERE s.project_id = p.id AND s.owner_key = $2) AS saved
     FROM projects p
     LEFT JOIN owner_feedback f ON f.project_id = p.id AND f.owner_key = $2
     ORDER BY ${order}
     LIMIT $1`,
    [limit, OWNER_KEY],
  );
  const projects = decorateProjects(result.rows.map(toProject));
  return sortProjects(projects, sort);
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
  return result.rows.map(toProject);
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
