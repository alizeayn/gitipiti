import { randomUUID } from "node:crypto";
import { query } from "./db";
import { discoveryConfig, mapWithConcurrency, pickDiscoveryTopics, type DiscoveryConfig } from "./discovery-config";
import {
  fetchExploreCandidates,
  fetchRepoMetadata,
  fetchSearchCandidates,
  fetchSearchFallback,
  fetchSearchFreshCandidates,
  fetchSearchNewCandidates,
  fetchTrendingCandidates,
  fetchGitHubRateLimit,
  type RepoMetadata,
  type TrendingCandidate,
} from "./github";
import { parseGitHubRepositoryUrl } from "./github-url";
import { refreshRecommendationScores } from "./recommendation-store";
import { currentOwnerKey } from "./owner";
import { getSummaryGenerationPolicy, getSummaryGenerationUsage } from "./summary-policy";
import { isSummaryReusable, needsInitialSummary } from "./summary-meta";
import { SUMMARY_PROMPT_VERSION, SUMMARY_SCHEMA_VERSION } from "./summary";
import type { DiscoveryRunView } from "./types";

type RunRow = {
  id: string;
  source: string;
  trigger: string;
  status: DiscoveryRunView["status"];
  fetched: number;
  upserted: number;
  added: number;
  refreshed: number;
  queued: number;
  deferred: number;
  limit_count: number;
  sources: DiscoveryRunView["sources"];
  errors: string[];
  started_at: Date | string;
  finished_at: Date | string | null;
};

type UpsertedRow = {
  id: string;
  inserted: boolean;
  summary_status: string;
  summary_generated_at: Date | string | null;
  summary_sections: unknown | null;
  pushed_at: Date | string | null;
};

type SourceResult = { name: string; fetched: number; error?: string };
type ManualPayload = { runId?: string; fullName?: string; url?: string; ownerKey?: string };

function iso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function mapRun(row: RunRow): DiscoveryRunView {
  return {
    id: row.id,
    source: row.source,
    trigger: row.trigger,
    status: row.status,
    fetched: row.fetched,
    upserted: row.upserted,
    added: row.added,
    refreshed: row.refreshed,
    queued: row.queued,
    deferred: row.deferred,
    limitCount: row.limit_count,
    sources: Array.isArray(row.sources) ? row.sources : [],
    errors: Array.isArray(row.errors) ? row.errors : [],
    startedAt: iso(row.started_at) ?? new Date().toISOString(),
    finishedAt: iso(row.finished_at),
  };
}

export async function getLatestDiscoveryRun(): Promise<DiscoveryRunView | null> {
  const result = await query<RunRow>("SELECT * FROM discovery_runs ORDER BY started_at DESC LIMIT 1");
  return result.rows[0] ? mapRun(result.rows[0]) : null;
}

export async function getDiscoveryRun(id: string): Promise<DiscoveryRunView | null> {
  const result = await query<RunRow>("SELECT * FROM discovery_runs WHERE id = $1", [id]);
  return result.rows[0] ? mapRun(result.rows[0]) : null;
}

async function activeAutoRun(): Promise<{ id: string; status: string } | null> {
  const result = await query<{ id: string; status: string }>(
    "SELECT id, status FROM discovery_runs WHERE trigger = 'auto' AND status IN ('queued', 'running') ORDER BY started_at DESC LIMIT 1",
  );
  return result.rows[0] ?? null;
}

export async function startDiscovery(trigger: "auto" | "manual" = "manual", ownerKey = currentOwnerKey()): Promise<{ runId: string; status: string; candidateLimit: number; retryAfter?: number }> {
  const config = discoveryConfig();
  const active = await activeAutoRun();
  if (active) return { runId: active.id, status: active.status, candidateLimit: config.candidateLimit };
  const last = await query<{ id: string; finished_at: Date | string }>(
    `SELECT id, finished_at FROM discovery_runs
     WHERE trigger = 'auto' AND status IN ('succeeded', 'partial') AND finished_at IS NOT NULL
     ORDER BY finished_at DESC LIMIT 1`,
  );
  const finishedAt = last.rows[0]?.finished_at ? new Date(last.rows[0].finished_at).getTime() : 0;
  if (finishedAt && config.minIntervalSeconds > 0 && Date.now() - finishedAt < config.minIntervalSeconds * 1000) {
    return {
      runId: last.rows[0].id,
      status: "cooldown",
      candidateLimit: config.candidateLimit,
      retryAfter: Math.ceil((config.minIntervalSeconds * 1000 - (Date.now() - finishedAt)) / 1000),
    };
  }
  const inserted = await query<{ id: string }>(
    `INSERT INTO discovery_runs (source, trigger, status, limit_count)
     VALUES ('trending,explore,search', $1, 'queued', $2)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [trigger, config.candidateLimit],
  );
  let runId = inserted.rows[0]?.id;
  if (!runId) {
    const current = await activeAutoRun();
    if (!current) throw new Error("Could not queue discovery");
    return { runId: current.id, status: current.status, candidateLimit: config.candidateLimit };
  }
  try {
    await query(
      `INSERT INTO processing_tasks (project_id, task_type, dedup_key, payload, priority, max_attempts)
       VALUES (NULL, 'discovery', $1, $2::jsonb, 500, 2)
       ON CONFLICT (dedup_key) DO NOTHING`,
      [`discovery:${runId}`, JSON.stringify({ runId, trigger, ownerKey })],
    );
  } catch (error) {
    await query("UPDATE discovery_runs SET status = 'failed', finished_at = now(), errors = $2::jsonb WHERE id = $1", [runId, JSON.stringify([String(error)])]);
    throw error;
  }
  return { runId, status: "queued", candidateLimit: config.candidateLimit };
}

export async function startManualDiscovery(input: string, ownerKey = currentOwnerKey()): Promise<{ runId: string; status: string; fullName: string; existingProjectId: string | null }> {
  const parsed = parseGitHubRepositoryUrl(input);
  if (!parsed) throw new Error("Enter a valid GitHub repository URL");
  const duplicate = await query<{ run_id: string }>(
    `SELECT (payload->>'runId') AS run_id
     FROM processing_tasks
     WHERE task_type = 'manual'
       AND status IN ('pending', 'running')
       AND attempts < max_attempts
       AND lower(payload->>'fullName') = lower($1)
     ORDER BY created_at DESC LIMIT 1`,
    [parsed.fullName],
  );
  const existing = await query<{ id: string }>("SELECT id FROM projects WHERE lower(full_name) = lower($1) LIMIT 1", [parsed.fullName]);
  if (duplicate.rows[0]?.run_id) {
    return { runId: duplicate.rows[0].run_id, status: "queued", fullName: parsed.fullName, existingProjectId: existing.rows[0]?.id ?? null };
  }
  const run = await query<{ id: string }>(
    `INSERT INTO discovery_runs (source, trigger, status, limit_count, sources)
     VALUES ('manual', 'repository', 'queued', 1, $1::jsonb)
     RETURNING id`,
    [JSON.stringify([{ name: "manual", fetched: 0 }])],
  );
  const runId = run.rows[0].id;
  await query(
    `INSERT INTO processing_tasks (project_id, task_type, dedup_key, payload, priority, max_attempts)
     VALUES (NULL, 'manual', $1, $2::jsonb, 600, 3)`,
    [
      `manual:${runId}`,
      JSON.stringify({ runId, fullName: parsed.fullName, url: parsed.htmlUrl, ownerKey }),
    ],
  );
  return { runId, status: "queued", fullName: parsed.fullName, existingProjectId: existing.rows[0]?.id ?? null };
}

async function upsertProject(candidate: TrendingCandidate, metadata: RepoMetadata, manual = false): Promise<UpsertedRow> {
  const source = manual ? "manual" : candidate.source;
  const result = await query<UpsertedRow>(
    `INSERT INTO projects
      (github_id, full_name, owner, name, html_url, description, language,
       stars, forks, github_size_kb, topics, default_branch, pushed_at, github_created_at,
       github_updated_at, metadata_checked_at, trend_rank, stars_gained,
       source, sources, is_manual, last_discovered_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,now(),$16,$17,$18,$19::text[],$20,now())
     ON CONFLICT (github_id) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       owner = EXCLUDED.owner,
       name = EXCLUDED.name,
       html_url = EXCLUDED.html_url,
       description = EXCLUDED.description,
       language = EXCLUDED.language,
       stars = EXCLUDED.stars,
       forks = EXCLUDED.forks,
       github_size_kb = COALESCE(EXCLUDED.github_size_kb, projects.github_size_kb),
       topics = EXCLUDED.topics,
       default_branch = EXCLUDED.default_branch,
       pushed_at = COALESCE(EXCLUDED.pushed_at, projects.pushed_at),
       github_created_at = COALESCE(EXCLUDED.github_created_at, projects.github_created_at),
       github_updated_at = COALESCE(EXCLUDED.github_updated_at, projects.github_updated_at),
       metadata_checked_at = now(),
       sources = ARRAY(SELECT DISTINCT unnest(projects.sources || EXCLUDED.sources)),
       is_manual = projects.is_manual OR EXCLUDED.is_manual,
       source = CASE WHEN projects.is_manual OR EXCLUDED.is_manual THEN 'manual' ELSE projects.source END,
       trend_rank = COALESCE(EXCLUDED.trend_rank, projects.trend_rank),
       stars_gained = COALESCE(EXCLUDED.stars_gained, projects.stars_gained),
       last_discovered_at = now(),
       updated_at = now()
     RETURNING id, (xmax = 0) AS inserted, summary_status, summary_generated_at, summary_sections, pushed_at`,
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
      metadata.sizeKb,
      metadata.topics,
      metadata.defaultBranch,
      metadata.pushedAt,
      metadata.createdAt,
      metadata.updatedAt,
      candidate.rank,
      candidate.starsGained,
      source,
      [source],
      manual,
    ],
  );
  return result.rows[0];
}

export async function refreshProjectMetadata(metadata: RepoMetadata): Promise<UpsertedRow> {
  const result = await query<UpsertedRow>(
    `UPDATE projects SET
       full_name = $2, owner = $3, name = $4, html_url = $5,
       description = $6, language = $7, stars = $8, forks = $9, github_size_kb = $10,
       topics = $11, default_branch = $12, pushed_at = $13,
       github_created_at = COALESCE($14, github_created_at),
       github_updated_at = COALESCE($15, github_updated_at),
       metadata_checked_at = now(), updated_at = now()
     WHERE github_id = $1
     RETURNING id, false AS inserted, summary_status, summary_generated_at, summary_sections, pushed_at`,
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
      metadata.sizeKb,
      metadata.topics,
      metadata.defaultBranch,
      metadata.pushedAt,
      metadata.createdAt,
      metadata.updatedAt,
    ],
  );
  return result.rows[0];
}

function needsSummary(row: UpsertedRow): boolean {
  // An existing summary is a shared asset. Repository updates only mark it as
  // stale in the UI; regeneration is an explicit, user-funded action.
  return needsInitialSummary({ hasSummary: Boolean(row.summary_sections), generatedAt: row.summary_generated_at });
}

async function summaryBacklog(): Promise<number> {
  const result = await query<{ count: string }>(
    "SELECT count(*)::text AS count FROM processing_tasks WHERE task_type = 'summary' AND status IN ('pending', 'running', 'blocked')",
  );
  return Number(result.rows[0]?.count ?? 0);
}

async function queueSummary(row: UpsertedRow, priority: number, ownerKey = currentOwnerKey()): Promise<boolean> {
  if (!needsSummary(row)) return false;
  const day = new Date().toISOString().slice(0, 10);
  const dedupKey = `summary:${row.id}:${iso(row.pushed_at) ?? "unknown"}:${day}`;
  const inserted = await query<{ id: string }>(
    `INSERT INTO processing_tasks (project_id, task_type, dedup_key, priority, payload)
     VALUES ($1, 'summary', $2, $3, $4::jsonb)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [row.id, dedupKey, Math.round(priority), JSON.stringify({ ownerKey, source: "discovery" })],
  );
  if (!inserted.rows[0]) return false;
  await query(
    `UPDATE projects SET summary_status = 'queued', summary_error = NULL
     WHERE id = $1 AND summary_status <> 'processing'`,
    [row.id],
  );
  return true;
}

async function queueSummaries(rows: UpsertedRow[], config: DiscoveryConfig, ownerKey = currentOwnerKey()): Promise<{ queued: number; deferred: number }> {
  const [pending, usage, ownerPending] = await Promise.all([
    summaryBacklog(),
    getSummaryGenerationUsage(ownerKey),
    query<{ count: string }>(
      `SELECT count(*)::text AS count FROM processing_tasks
       WHERE task_type = 'summary' AND status = 'pending' AND payload->>'ownerKey' = $1`,
      [ownerKey],
    ),
  ]);
  const monthlyRemaining = Math.max(0, usage.limit - usage.usedTasks - Number(ownerPending.rows[0]?.count ?? 0));
  let budget = Math.max(0, Math.min(config.summaryBudget, config.maxPendingSummaries - pending, monthlyRemaining));
  let queued = 0;
  let deferred = 0;
  if (budget <= 0) {
    return { queued: 0, deferred: rows.filter(needsSummary).length };
  }
  const scores = await query<{ id: string; recommendation_score: string }>(
    "SELECT id, recommendation_score::text FROM projects WHERE id = ANY($1::uuid[])",
    [rows.map((row) => row.id)],
  );
  const scoreById = new Map(scores.rows.map((row) => [row.id, Number(row.recommendation_score)]));
  const ordered = [...rows].sort((a, b) => (scoreById.get(b.id) ?? 0) - (scoreById.get(a.id) ?? 0));
  for (const row of ordered) {
    if (budget <= 0) break;
    if (!needsSummary(row)) continue;
    if (await queueSummary(row, scoreById.get(row.id) ?? 0, ownerKey)) {
      queued += 1;
      budget -= 1;
    }
  }
  deferred += ordered.filter((row) => needsSummary(row)).length - queued;

  if (budget > 0 && rows.length) {
    const selectedIds = rows.map((row) => row.id);
    const pending = await query<UpsertedRow>(
      `SELECT id, false AS inserted, summary_status, summary_generated_at, summary_sections, pushed_at
       FROM projects
       WHERE summary_status = 'pending' AND NOT (id = ANY($1::uuid[]))
       ORDER BY recommendation_score DESC, discovered_at DESC
       LIMIT $2`,
      [selectedIds, budget],
    );
    for (const row of pending.rows) {
      if (budget <= 0) break;
      if (await queueSummary(row, 0, ownerKey)) {
        queued += 1;
        budget -= 1;
      }
    }
  }
  return { queued, deferred };
}

async function collectSources(config: DiscoveryConfig, seed: number): Promise<{ candidates: TrendingCandidate[]; sources: SourceResult[] }> {
  const candidates: TrendingCandidate[] = [];
  const sources: SourceResult[] = [];
  const add = (name: string, list: TrendingCandidate[]) => {
    candidates.push(...list);
    sources.push({ name, fetched: list.length });
  };
  const failure = (name: string, error: unknown) => {
    sources.push({ name, fetched: 0, error: error instanceof Error ? error.message : String(error) });
  };

  try {
    add("trending", await fetchTrendingCandidates("daily"));
  } catch (error) {
    failure("trending", error);
  }
  try {
    add("explore", await fetchExploreCandidates());
  } catch (error) {
    failure("explore", error);
  }
  try {
    add("search", await fetchSearchFallback(config.searchPerPage));
  } catch (error) {
    failure("search", error);
  }
  try {
    add("fresh", await fetchSearchFreshCandidates(config.searchPerPage));
  } catch (error) {
    failure("fresh", error);
  }
  try {
    add("new", await fetchSearchNewCandidates(Math.min(config.searchPerPage, 30)));
  } catch (error) {
    failure("new", error);
  }

  const topics = pickDiscoveryTopics(config.topics, config.searchTopics, seed);
  if (topics.length) {
    const topicResults = await mapWithConcurrency(topics, 2, async (topic) => {
      const since = new Date(Date.now() - 45 * 86_400_000).toISOString().slice(0, 10);
      const all: TrendingCandidate[] = [];
      for (let page = 1; page <= config.searchPages; page += 1) {
        try {
          const list = await fetchSearchCandidates(
            `topic:${topic} stars:>=100 fork:false archived:false pushed:>=${since}`,
            { perPage: config.searchPerPage, page },
          );
          all.push(...list);
        } catch (error) {
          return { topic, list: all, error: error instanceof Error ? error.message : String(error) };
        }
      }
      return { topic, list: all };
    });
    for (const result of topicResults) {
      if (result.error) failure(`explore:${result.topic}`, result.error);
      else add(`explore:${result.topic}`, result.list);
    }
  }

  const unique = new Map<string, TrendingCandidate>();
  for (const candidate of candidates) {
    if (!candidate.fullName || unique.has(candidate.fullName.toLowerCase())) continue;
    unique.set(candidate.fullName.toLowerCase(), candidate);
  }
  return { candidates: [...unique.values()], sources };
}

export function selectCandidates(
  candidates: TrendingCandidate[],
  knownNames: Set<string>,
  limit: number,
): TrendingCandidate[] {
  const unique = [...new Map(candidates.map((candidate) => [candidate.fullName.toLowerCase(), candidate])).values()];
  const current = unique
    .filter((candidate) => candidate.source === "trending" || candidate.source === "explore")
    .sort((a, b) => a.rank - b.rank);
  const currentNames = new Set(current.map((candidate) => candidate.fullName.toLowerCase()));
  const unseen = unique
    .filter((candidate) => !currentNames.has(candidate.fullName.toLowerCase()) && !knownNames.has(candidate.fullName.toLowerCase()))
    .sort((a, b) => a.rank - b.rank);
  const known = unique
    .filter((candidate) => !currentNames.has(candidate.fullName.toLowerCase()) && knownNames.has(candidate.fullName.toLowerCase()))
    .sort((a, b) => new Date(b.pushedAt ?? b.githubUpdatedAt ?? 0).getTime() - new Date(a.pushedAt ?? a.githubUpdatedAt ?? 0).getTime() || a.rank - b.rank);
  return [...current, ...unseen, ...known].slice(0, limit);
}

async function selectedCandidates(candidates: TrendingCandidate[], limit: number): Promise<TrendingCandidate[]> {
  if (!candidates.length) return [];
  const known = await query<{ full_name: string }>("SELECT lower(full_name) AS full_name FROM projects");
  const knownNames = new Set(known.rows.map((row) => row.full_name));
  return selectCandidates(candidates, knownNames, limit);
}

async function refreshKnownMetadata(
  selectedProjectIds: string[],
  limit: number,
  concurrency: number,
): Promise<UpsertedRow[]> {
  if (limit <= 0) return [];
  const stale = await query<{ id: string; full_name: string }>(
    `SELECT id, full_name FROM projects
     WHERE github_id IS NOT NULL
       AND (metadata_checked_at IS NULL OR metadata_checked_at < now() - interval '6 hours')
       AND NOT (id = ANY($1::uuid[]))
     ORDER BY COALESCE(pushed_at, discovered_at) DESC
     LIMIT $2`,
    [selectedProjectIds, limit],
  );
  const rows = await mapWithConcurrency(stale.rows, concurrency, async (project) => {
    try {
      const metadata = await fetchRepoMetadata(project.full_name);
      return await refreshProjectMetadata(metadata);
    } catch {
      return null;
    }
  });
  return rows.filter((row): row is UpsertedRow => Boolean(row));
}

export async function runDiscoveryTask(payload: { runId?: string; ownerKey?: string }): Promise<void> {
  if (!payload.runId) throw new Error("Discovery task has no run id");
  const run = await getDiscoveryRun(payload.runId);
  if (!run) throw new Error("Discovery run not found");
  const config = discoveryConfig();
  await query("UPDATE discovery_runs SET status = 'running', limit_count = $2 WHERE id = $1", [payload.runId, config.candidateLimit]);
  try {
    const rate = await fetchGitHubRateLimit();
    if (rate.remaining < 25) {
      throw new Error(`GitHub rate limit is nearly exhausted (${rate.remaining} remaining); retry after ${new Date(rate.resetAt).toISOString()}`);
    }
    const seed = (await query<{ count: string }>("SELECT count(*)::text AS count FROM discovery_runs WHERE trigger = 'auto'")).rows[0]?.count ?? "1";
    const { candidates, sources } = await collectSources(config, Number(seed));
    const selected = await selectedCandidates(candidates, config.candidateLimit);
    const errors: string[] = sources.filter((source) => source.error).map((source) => `${source.name}: ${source.error}`);
    const upserted: UpsertedRow[] = [];
    let added = 0;

    const results = await mapWithConcurrency(selected, config.metadataConcurrency, async (candidate) => {
      try {
        const metadata = await fetchRepoMetadata(candidate.fullName);
        const project = await upsertProject(candidate, metadata);
        const isNew = project.inserted;
        await query(
          `INSERT INTO discovery_events (run_id, project_id, source, rank, stars_gained, is_new)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (run_id, project_id, source) DO NOTHING`,
          [payload.runId, project.id, candidate.source, candidate.rank, candidate.starsGained, isNew],
        );
        return { project, isNew };
      } catch (error) {
        errors.push(`${candidate.fullName}: ${error instanceof Error ? error.message : "metadata failed"}`);
        return null;
      }
    });
    for (const result of results) {
      if (!result) continue;
      upserted.push(result.project);
      if (result.isNew) added += 1;
    }

    const refreshedRows = await refreshKnownMetadata(
      upserted.map((row) => row.id),
      config.metadataRefreshLimit,
      config.metadataConcurrency,
    );
    const allChangedRows = [...upserted, ...refreshedRows];
    await refreshRecommendationScores();
    const ownerKey = payload.ownerKey ?? currentOwnerKey();
    const policy = await getSummaryGenerationPolicy(ownerKey);
    const needsGeneration = allChangedRows.filter(needsSummary).length;
    const { queued, deferred } = policy.mode === "automatic"
      ? await queueSummaries(allChangedRows, config, ownerKey)
      : { queued: 0, deferred: needsGeneration };
    const status: DiscoveryRunView["status"] = errors.length ? (upserted.length ? "partial" : "failed") : "succeeded";
    await query(
      `UPDATE discovery_runs
       SET status = $2, fetched = $3, upserted = $4, added = $5, refreshed = $6,
           queued = $7, deferred = $8, sources = $9::jsonb, errors = $10::jsonb, finished_at = now()
       WHERE id = $1`,
      [payload.runId, status, selected.length, upserted.length, added, refreshedRows.length, queued, deferred, JSON.stringify(sources), JSON.stringify(errors)],
    );
  } catch (error) {
    await query(
      `UPDATE discovery_runs SET status = 'failed', finished_at = now(), errors = $2::jsonb WHERE id = $1`,
      [payload.runId, JSON.stringify([error instanceof Error ? error.message : String(error)])],
    );
    throw error;
  }
}

export async function runManualDiscoveryTask(payload: ManualPayload): Promise<void> {
  const parsed = payload.url
    ? parseGitHubRepositoryUrl(payload.url)
    : payload.fullName
      ? parseGitHubRepositoryUrl(`https://github.com/${payload.fullName}`)
      : null;
  if (!payload.runId || !parsed) throw new Error("Invalid manual discovery payload");
  await query("UPDATE discovery_runs SET status = 'running' WHERE id = $1", [payload.runId]);
  try {
    const metadata = await fetchRepoMetadata(parsed.fullName);
    const project = await upsertProject(
      {
        fullName: metadata.fullName,
        owner: metadata.owner,
        name: metadata.name,
        description: metadata.description,
        language: metadata.language,
        stars: metadata.stars,
        forks: metadata.forks,
        starsGained: null,
        rank: 1,
        source: "manual",
      },
      metadata,
      true,
    );
    const isNew = project.inserted;
    await query(
      `INSERT INTO discovery_events (run_id, project_id, source, rank, is_new)
       VALUES ($1,$2,'manual',1,$3)
       ON CONFLICT (run_id, project_id, source) DO NOTHING`,
      [payload.runId, project.id, isNew],
    );
    await refreshRecommendationScores();
    const ownerKey = payload.ownerKey ?? currentOwnerKey();
    const policy = await getSummaryGenerationPolicy(ownerKey);
    const queued = policy.mode === "automatic" ? await queueSummary(project, 100, ownerKey) : false;
    await query(
      `UPDATE discovery_runs
       SET status = 'succeeded', fetched = 1, upserted = 1, added = $2, queued = $3,
           sources = $4::jsonb, finished_at = now()
       WHERE id = $1`,
      [payload.runId, isNew ? 1 : 0, queued ? 1 : 0, JSON.stringify([{ name: "manual", fetched: 1 }])],
    );
  } catch (error) {
    await query(
      `UPDATE discovery_runs SET status = 'failed', finished_at = now(), errors = $2::jsonb WHERE id = $1`,
      [payload.runId, JSON.stringify([error instanceof Error ? error.message : String(error)])],
    );
    throw error;
  }
}

export type SummaryRequestResult = {
  status: "cached" | "queued" | "in_progress" | "blocked";
  reason?: "budget" | "provider" | "missing_key" | "model";
};

export type SummaryBatchRequestResult = {
  requested: number;
  cached: number;
  inProgress: number;
  eligible: number;
  queued: number;
  deferred: number;
  monthlyUsed: number;
  monthlyLimit: number;
};

function currentSummaryPredicate(promptParam: string, schemaParam: string): string {
  return `(
    p.summary_sections IS NOT NULL AND p.summary_status = 'ready'
    AND (p.summary_prompt_version IS NULL OR p.summary_prompt_version = ${promptParam})
    AND (p.summary_schema_version IS NULL OR p.summary_schema_version = ${schemaParam})
    AND (
      (p.summary_source_pushed_at IS NOT NULL AND (p.pushed_at IS NULL OR p.pushed_at <= p.summary_source_pushed_at))
      OR (p.summary_source_pushed_at IS NULL AND (p.pushed_at IS NULL OR p.summary_generated_at >= p.pushed_at))
    )
  )`;
}

export async function requestSummaryBatch(options: {
  projectIds?: string[];
  allMissing?: boolean;
  ownerKey?: string;
}): Promise<SummaryBatchRequestResult> {
  const ownerKey = options.ownerKey ?? currentOwnerKey();
  if (!options.allMissing && !options.projectIds?.length) throw new Error("Select projects or request all missing summaries");
  const projectIds = options.allMissing ? null : [...new Set(options.projectIds ?? [])];
  const predicateForCount = currentSummaryPredicate("$2", "$3");
  const selected = await query<{ requested: string; cached: string; in_progress: string; eligible: string }>(
    `SELECT count(*)::text AS requested,
            count(*) FILTER (WHERE ${predicateForCount})::text AS cached,
            count(*) FILTER (WHERE NOT ${predicateForCount} AND EXISTS (
              SELECT 1 FROM processing_tasks t WHERE t.project_id = p.id AND t.task_type = 'summary'
                AND t.status IN ('pending', 'running', 'blocked')
            ))::text AS in_progress,
            count(*) FILTER (WHERE NOT ${predicateForCount} AND NOT EXISTS (
              SELECT 1 FROM processing_tasks t WHERE t.project_id = p.id AND t.task_type = 'summary'
                AND t.status IN ('pending', 'running', 'blocked')
            ))::text AS eligible
     FROM projects p
     WHERE ($1::uuid[] IS NULL OR p.id = ANY($1::uuid[]))`,
    [projectIds, SUMMARY_PROMPT_VERSION, SUMMARY_SCHEMA_VERSION],
  );
  const row = selected.rows[0];
  const requested = Number(row?.requested ?? 0);
  const cached = Number(row?.cached ?? 0);
  const inProgress = Number(row?.in_progress ?? 0);
  const eligible = Number(row?.eligible ?? 0);
  const [usage, backlog, ownerPending] = await Promise.all([
    getSummaryGenerationUsage(ownerKey),
    summaryBacklog(),
    query<{ count: string }>(
      `SELECT count(*)::text AS count FROM processing_tasks
       WHERE task_type = 'summary' AND status = 'pending' AND payload->>'ownerKey' = $1`,
      [ownerKey],
    ),
  ]);
  const monthlyRemaining = Math.max(0, usage.limit - usage.usedTasks - Number(ownerPending.rows[0]?.count ?? 0));
  const queueRemaining = Math.max(0, discoveryConfig().maxPendingSummaries - backlog);
  const slots = Math.min(eligible, monthlyRemaining, queueRemaining);
  let queued = 0;

  if (slots > 0) {
    const batchId = randomUUID();
    const predicateForInsert = currentSummaryPredicate("$3", "$6");
    const result = await query<{ project_id: string }>(
      `WITH candidates AS (
         SELECT p.id
         FROM projects p
         WHERE ($1::uuid[] IS NULL OR p.id = ANY($1::uuid[]))
           AND NOT ${predicateForInsert}
           AND NOT EXISTS (
             SELECT 1 FROM processing_tasks t WHERE t.project_id = p.id AND t.task_type = 'summary'
               AND t.status IN ('pending', 'running', 'blocked')
           )
         ORDER BY p.recommendation_score DESC, p.discovered_at DESC, p.id
         LIMIT $4
       ), inserted AS (
         INSERT INTO processing_tasks (project_id, task_type, dedup_key, priority, payload)
         SELECT id, 'summary', 'summary:batch:' || $5::text || ':' || id::text,
                150, jsonb_build_object('ownerKey', $2::text, 'source', 'manual')
         FROM candidates
         ON CONFLICT DO NOTHING
         RETURNING project_id
       )
       UPDATE projects p SET summary_status = 'queued', summary_error = NULL
       WHERE p.id IN (SELECT project_id FROM inserted)
       RETURNING p.id AS project_id`,
      [projectIds, ownerKey, SUMMARY_PROMPT_VERSION, slots, batchId, SUMMARY_SCHEMA_VERSION],
    );
    queued = result.rowCount ?? 0;
  }

  return {
    requested,
    cached,
    inProgress,
    eligible,
    queued,
    deferred: Math.max(0, eligible - queued),
    monthlyUsed: usage.usedTasks,
    monthlyLimit: usage.limit,
  };
}

export type SummaryRequestState = {
  exists: boolean;
  cached: boolean;
  activeStatus: "pending" | "running" | "blocked" | null;
  activeError: string | null;
};

export async function getSummaryRequestState(projectId: string): Promise<SummaryRequestState> {
  const result = await query<{
    summary_status: string;
    summary_sections: unknown | null;
    summary_generated_at: Date | string | null;
    summary_source_pushed_at: Date | string | null;
    summary_prompt_version: string | null;
    summary_schema_version: string | null;
    pushed_at: Date | string | null;
  }>(
    `SELECT summary_status, summary_sections, summary_generated_at, summary_source_pushed_at,
            summary_prompt_version, summary_schema_version, pushed_at
     FROM projects WHERE id = $1`,
    [projectId],
  );
  const project = result.rows[0];
  if (!project) return { exists: false, cached: false, activeStatus: null, activeError: null };
  const hasSummary = Boolean(project.summary_sections && project.summary_generated_at);
  const cached = project.summary_status === "ready" && isSummaryReusable({
    hasSummary,
    generatedAt: project.summary_generated_at,
    pushedAt: project.pushed_at,
    sourcePushedAt: project.summary_source_pushed_at,
    promptVersion: project.summary_prompt_version,
    schemaVersion: project.summary_schema_version,
    expectedPromptVersion: SUMMARY_PROMPT_VERSION,
    expectedSchemaVersion: SUMMARY_SCHEMA_VERSION,
  });
  const active = await query<{ status: "pending" | "running" | "blocked"; last_error: string | null }>(
    `SELECT status, last_error FROM processing_tasks
     WHERE project_id = $1 AND task_type = 'summary'
       AND status IN ('pending', 'running', 'blocked')
     ORDER BY created_at DESC LIMIT 1`,
    [projectId],
  );
  return {
    exists: true,
    cached,
    activeStatus: active.rows[0]?.status ?? null,
    activeError: active.rows[0]?.last_error ?? null,
  };
}

export async function requeueSummary(projectId: string, ownerKey = currentOwnerKey()): Promise<SummaryRequestResult | null> {
  const state = await getSummaryRequestState(projectId);
  if (!state.exists) return null;
  if (state.cached) return { status: "cached" };
  if (state.activeStatus) {
    if (state.activeStatus === "blocked") {
      return { status: "blocked", reason: state.activeError?.startsWith("summary_budget:") ? "budget" : "provider" };
    }
    return { status: "in_progress" };
  }

  const usage = await getSummaryGenerationUsage(ownerKey);
  if (usage.usedTasks >= usage.limit) return { status: "blocked", reason: "budget" };

  const dedupKey = `summary:${projectId}:manual:${Date.now()}`;
  const inserted = await query<{ id: string }>(
    `INSERT INTO processing_tasks (project_id, task_type, dedup_key, priority, payload)
     VALUES ($1, 'summary', $2, 200, $3::jsonb)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [projectId, dedupKey, JSON.stringify({ ownerKey, source: "manual" })],
  );
  if (!inserted.rows[0]) return { status: "in_progress" };
  await query(
    `UPDATE projects SET summary_status = 'queued', summary_error = NULL WHERE id = $1`,
    [projectId],
  );
  return { status: "queued" };
}
