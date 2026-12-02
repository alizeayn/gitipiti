import { query } from "./db";
import { balancedRank, buildInterestProfile, scoreProject, type RecommendationProject } from "./recommendations";
import { currentOwnerKey } from "./owner";
import type { Project } from "./types";

type ScoringRow = {
  id: string;
  language: string | null;
  topics: string[] | null;
  description: string | null;
  summary_sections: Project["summarySections"];
  stars: number;
  forks: number;
  stars_gained: number | null;
  source: string;
  sources: string[] | null;
  discovered_at: Date | string;
  pushed_at: Date | string | null;
  feedback: "like" | "dislike" | null;
};

function iso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

export async function refreshRecommendationScores(ownerKey = currentOwnerKey()): Promise<void> {
  const result = await query<ScoringRow>(
    `SELECT p.id, p.language, p.topics, p.description, p.summary_sections, p.stars,
            p.forks, p.stars_gained, p.source, p.sources, p.discovered_at, p.pushed_at,
            f.value AS feedback
     FROM projects p
     LEFT JOIN owner_feedback f ON f.project_id = p.id AND f.owner_key = $1
     ORDER BY p.discovered_at DESC
     LIMIT 1000`,
    [ownerKey],
  );
  const projects: RecommendationProject[] = result.rows.map((row) => ({
    id: row.id,
    language: row.language,
    topics: row.topics ?? [],
    description: row.description,
    summarySections: row.summary_sections,
    stars: row.stars,
    forks: row.forks,
    starsGained: row.stars_gained,
    source: row.source,
    sources: row.sources ?? [row.source],
    discoveredAt: iso(row.discovered_at) ?? new Date().toISOString(),
    pushedAt: iso(row.pushed_at),
    feedback: row.feedback,
  }));
  const profile = buildInterestProfile(projects);
  const scored = projects.map((project) => {
    const insight = scoreProject(project, profile);
    return { id: project.id, score: insight.score, reason: insight };
  });
  if (!scored.length) return;
  await query(
    `UPDATE projects p
     SET recommendation_score = v.score,
         recommendation_reason = v.reason,
         recommendation_updated_at = now()
     FROM jsonb_to_recordset($1::jsonb) AS v(id uuid, score numeric, reason jsonb)
     WHERE p.id = v.id`,
    [JSON.stringify(scored)],
  );
}

export function decorateProjects(projects: Project[]): Project[] {
  if (!projects.length) return projects;
  const profile = buildInterestProfile(projects);
  return balancedRank(projects.map((project) => ({ project, insight: scoreProject(project, profile) })))
    .map(({ project, insight }) => ({
      ...project,
      recommendationScore: insight.score,
      recommendationReason: insight,
    }));
}
