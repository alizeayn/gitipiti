import { query } from "./db";
import {
  fetchRepoMetadata,
  fetchSearchFallback,
  fetchTrendingCandidates,
  type RepoMetadata,
  type TrendingCandidate,
} from "./github";
import type { DiscoveryResult } from "./types";

type UpsertedRow = {
  id: string;
  summary_status: string;
  summary_generated_at: string | null;
  summary_sections: unknown | null;
  pushed_at: string | null;
};

async function upsertProject(
  candidate: TrendingCandidate,
  metadata: RepoMetadata,
): Promise<UpsertedRow> {
  const result = await query<UpsertedRow>(
    `INSERT INTO projects
      (github_id, full_name, owner, name, html_url, description, language,
       stars, forks, topics, default_branch, pushed_at, trend_rank, stars_gained, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     ON CONFLICT (github_id) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       owner = EXCLUDED.owner,
       name = EXCLUDED.name,
       html_url = EXCLUDED.html_url,
       description = EXCLUDED.description,
       language = EXCLUDED.language,
       stars = EXCLUDED.stars,
       forks = EXCLUDED.forks,
       topics = EXCLUDED.topics,
       default_branch = EXCLUDED.default_branch,
       pushed_at = EXCLUDED.pushed_at,
       trend_rank = EXCLUDED.trend_rank,
       stars_gained = EXCLUDED.stars_gained,
       source = EXCLUDED.source,
       updated_at = now()
     RETURNING id, summary_status, summary_generated_at, summary_sections, pushed_at`,
    [
      metadata.githubId,
      metadata.fullName,
      metadata.owner,
      metadata.name,
      metadata.htmlUrl,
      metadata.description,
      metadata.language,
      metadata.stars,
      metadata.forks,
      metadata.topics,
      metadata.defaultBranch,
      metadata.pushedAt,
      candidate.rank,
      candidate.starsGained,
      candidate.source,
    ],
  );
  return result.rows[0];
}

function needsSummary(row: UpsertedRow): boolean {
  if (!row.summary_sections) return true;
  if (!row.summary_generated_at) return true;
  if (!row.pushed_at) return false;
  return new Date(row.pushed_at).getTime() > new Date(row.summary_generated_at).getTime();
}

async function queueSummary(project: UpsertedRow, githubId: number): Promise<boolean> {
  if (!needsSummary(project)) return false;
  const day = new Date().toISOString().slice(0, 10);
  const dedupKey = `summary:${githubId}:${project.pushed_at ?? "unknown"}:${day}`;
  const inserted = await query(
    `INSERT INTO processing_tasks (project_id, task_type, dedup_key)
     VALUES ($1, 'summary', $2)
     ON CONFLICT (dedup_key) DO NOTHING
     RETURNING id`,
    [project.id, dedupKey],
  );
  if (inserted.rowCount) {
    await query(
      `UPDATE projects
       SET summary_status = 'queued', summary_error = NULL
       WHERE id = $1 AND summary_status <> 'processing'`,
      [project.id],
    );
    return true;
  }
  return false;
}

export async function discoverProjects(): Promise<DiscoveryResult> {
  const started = Date.now();
  const errors: string[] = [];
  const run = await query<{ id: string }>(
    `INSERT INTO discovery_runs (source, status) VALUES ('trending', 'running') RETURNING id`,
  );
  const runId = run.rows[0].id;

  let candidates: TrendingCandidate[] = [];
  let source = "trending";
  try {
    candidates = (await fetchTrendingCandidates()).slice(0, 12);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "Trending collection failed");
    source = "search";
  }
  if (candidates.length === 0) {
    try {
      candidates = (await fetchSearchFallback()).slice(0, 12);
      source = "search";
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Search fallback failed");
    }
  }

  let upserted = 0;
  let queued = 0;
  for (const candidate of candidates) {
    try {
      const metadata = await fetchRepoMetadata(candidate.fullName);
      const project = await upsertProject(candidate, metadata);
      upserted += 1;
      if (await queueSummary(project, metadata.githubId)) queued += 1;
    } catch (error) {
      errors.push(`${candidate.fullName}: ${error instanceof Error ? error.message : "failed"}`);
    }
  }

  await query(
    `UPDATE discovery_runs
     SET status = $2, fetched = $3, upserted = $4, queued = $5, errors = $6::jsonb, finished_at = now()
     WHERE id = $1`,
    [
      runId,
      errors.length ? (upserted ? "partial" : "failed") : "succeeded",
      candidates.length,
      upserted,
      queued,
      JSON.stringify(errors),
    ],
  );

  return {
    source,
    fetched: candidates.length,
    upserted,
    queued,
    errors,
    durationMs: Date.now() - started,
  };
}

export async function requeueSummary(projectId: string): Promise<boolean> {
  const result = await query<{ github_id: string; full_name: string }>(
    "SELECT github_id::text, full_name FROM projects WHERE id = $1",
    [projectId],
  );
  const project = result.rows[0];
  if (!project) return false;
  const dedupKey = `summary:${project.github_id}:manual:${Date.now()}`;
  await query(
    `INSERT INTO processing_tasks (project_id, task_type, dedup_key)
     VALUES ($1, 'summary', $2)
     ON CONFLICT (dedup_key) DO NOTHING`,
    [projectId, dedupKey],
  );
  await query(
    `UPDATE projects
     SET summary_status = 'queued', summary_error = NULL
     WHERE id = $1`,
    [projectId],
  );
  return true;
}
