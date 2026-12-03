import { existsSync } from "node:fs";
import { getPool, ensureSchema } from "../lib/db";
import { fetchGitHubRateLimit, fetchReadme, fetchRepoHead, fetchRepoMetadata, fetchTopLevelPaths } from "../lib/github";
import { generateSummary, SUMMARY_PROMPT_VERSION, SUMMARY_SCHEMA_VERSION, summaryInputHash } from "../lib/summary";
import { getLlmSettingsView, getModelForPurpose } from "../lib/settings";
import { prepareWorkspace, pruneWorkspaceVolume, WorkspaceError } from "../lib/workspace";
import { syncRepositoryActivity } from "../lib/repo-data";
import { refreshProjectMetadata, runDiscoveryTask, runManualDiscoveryTask } from "../lib/discovery";
import { mapWithConcurrency } from "../lib/discovery-config";
import { refreshRecommendationScores } from "../lib/recommendation-store";
import { currentOwnerKey } from "../lib/owner";
import { isSummaryOutdated, isSummaryReusable } from "../lib/summary-meta";
import { findReusableSummaryVersion, reuseCachedSummary } from "../lib/summary-cache";
import { finishSummaryGeneration, getSummaryGenerationPolicy, getSummaryGenerationUsage, reserveSummaryGeneration, SummaryBudgetError } from "../lib/summary-policy";
import { LlmError } from "../lib/llm";
import type { Project } from "../lib/types";

try {
  for (const file of [".env.local", ".env"]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
} catch {
  // The container receives environment variables directly.
}

type TaskRow = {
  id: string;
  project_id: string | null;
  task_type: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
};

function log(event: string, data: Record<string, unknown> = {}) {
  console.log(JSON.stringify({ ts: new Date().toISOString(), service: "worker", event, ...data }));
}

async function resetStuckTasks() {
  await getPool().query(
    `UPDATE processing_tasks
     SET status = 'pending', lease_until = NULL, last_error = 'worker restarted'
     WHERE status = 'running' AND (lease_until IS NULL OR lease_until < now())`,
  );
  await getPool().query(
    `UPDATE projects SET summary_status = 'queued'
     WHERE summary_status = 'processing'
       AND id IN (SELECT project_id FROM processing_tasks WHERE status = 'pending' AND task_type = 'summary')`,
  );
  await getPool().query(
    `UPDATE processing_tasks SET status = 'failed', finished_at = now()
     WHERE status = 'pending' AND attempts >= max_attempts`,
  );
}

async function claimTask(taskTypes: string[]): Promise<TaskRow | null> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<TaskRow>(
      `SELECT id, project_id, task_type, payload, attempts, max_attempts
       FROM processing_tasks
       WHERE status = 'pending' AND attempts < max_attempts AND task_type = ANY($1::text[])
       ORDER BY priority DESC, created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1`,
      [taskTypes],
    );
    const task = result.rows[0];
    if (!task) {
      await client.query("COMMIT");
      return null;
    }
    const lease = ["discovery", "manual", "workspace"].includes(task.task_type) ? "15 minutes" : "5 minutes";
    await client.query(
      `UPDATE processing_tasks
       SET status = 'running', attempts = attempts + 1, started_at = now(),
           lease_until = now() + interval '${lease}', last_error = NULL
       WHERE id = $1`,
      [task.id],
    );
    await client.query("COMMIT");
    return task;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function loadProject(id: string): Promise<Project | null> {
  const result = await getPool().query(
    `SELECT p.*, f.value AS feedback
     FROM projects p
     LEFT JOIN owner_feedback f ON f.project_id = p.id AND f.owner_key = $2
     WHERE p.id = $1`,
    [id, currentOwnerKey()],
  );
  const row = result.rows[0];
  if (!row) return null;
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
    githubSizeKb: row.github_size_kb ?? null,
    topics: row.topics ?? [],
    defaultBranch: row.default_branch,
    pushedAt: row.pushed_at?.toISOString?.() ?? row.pushed_at,
    githubCreatedAt: row.github_created_at?.toISOString?.() ?? row.github_created_at,
    githubUpdatedAt: row.github_updated_at?.toISOString?.() ?? row.github_updated_at,
    metadataCheckedAt: row.metadata_checked_at?.toISOString?.() ?? row.metadata_checked_at,
    trendRank: row.trend_rank,
    starsGained: row.stars_gained,
    source: row.source,
    sources: row.sources ?? [row.source],
    isManual: Boolean(row.is_manual),
    discoveredAt: row.discovered_at?.toISOString?.() ?? row.discovered_at,
    lastDiscoveredAt: row.last_discovered_at?.toISOString?.() ?? row.last_discovered_at,
    updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    recommendationScore: Number(row.recommendation_score ?? 0),
    recommendationReason: row.recommendation_reason,
    recommendationUpdatedAt: row.recommendation_updated_at?.toISOString?.() ?? row.recommendation_updated_at,
    summaryStatus: row.summary_status,
    summaryModel: row.summary_model,
    summarySections: row.summary_sections,
    summaryGeneratedAt: row.summary_generated_at?.toISOString?.() ?? row.summary_generated_at,
    summaryRevision: row.summary_revision ?? null,
    summarySourcePushedAt: row.summary_source_pushed_at?.toISOString?.() ?? row.summary_source_pushed_at ?? null,
    summaryInputHash: row.summary_input_hash ?? null,
    summaryPromptVersion: row.summary_prompt_version ?? null,
    summarySchemaVersion: row.summary_schema_version ?? null,
    summaryOutdated: isSummaryOutdated({ hasSummary: Boolean(row.summary_sections), generatedAt: row.summary_generated_at, pushedAt: row.pushed_at, sourcePushedAt: row.summary_source_pushed_at }),
    summaryError: row.summary_error,
    feedback: row.feedback,
    saved: false,
  };
}

async function completeTask(taskId: string) {
  await getPool().query(
    `UPDATE processing_tasks SET status = 'succeeded', finished_at = now(), lease_until = NULL, last_error = NULL WHERE id = $1`,
    [taskId],
  );
}

async function processTask(task: TaskRow) {
  log("task.started", { taskId: task.id, projectId: task.project_id, type: task.task_type, attempt: task.attempts });

  if (task.task_type === "discovery") {
    await runDiscoveryTask(task.payload as { runId?: string; ownerKey?: string });
    await completeTask(task.id);
    log("discovery.succeeded", { taskId: task.id });
    return;
  }

  if (task.task_type === "manual") {
    await runManualDiscoveryTask(task.payload as { runId?: string; fullName?: string; url?: string; ownerKey?: string });
    await completeTask(task.id);
    log("manual.succeeded", { taskId: task.id });
    return;
  }

  if (!task.project_id) throw new Error("Project task has no project id");
  const project = await loadProject(task.project_id);
  if (!project) throw new Error("Project not found");

  if (task.task_type === "activity") {
    await getPool().query(
      `UPDATE project_workspaces SET activity_status = 'processing', updated_at = now() WHERE project_id = $1`,
      [task.project_id],
    );
    await syncRepositoryActivity(project);
    await getPool().query(
      `UPDATE project_workspaces SET activity_status = 'ready', activity_error = NULL, updated_at = now() WHERE project_id = $1`,
      [task.project_id],
    );
    await completeTask(task.id);
    log("activity.succeeded", { taskId: task.id, projectId: task.project_id });
    return;
  }

  if (task.task_type === "workspace") {
    const workspace = await prepareWorkspace(project, { force: Boolean(task.payload?.refresh) });
    await completeTask(task.id);
    log("workspace.succeeded", { taskId: task.id, projectId: task.project_id, size: workspace.size, revision: workspace.revision });
    return;
  }

  const ownerKey = typeof task.payload?.ownerKey === "string" ? task.payload.ownerKey : currentOwnerKey();
  const summaryPolicy = await getSummaryGenerationPolicy(ownerKey);
  const taskSource = typeof task.payload?.source === "string" ? task.payload.source : "backfill";
  if (summaryPolicy.mode === "manual" && taskSource !== "manual") {
    await getPool().query(
      `UPDATE processing_tasks SET status = 'cancelled', finished_at = now(), lease_until = NULL,
         last_error = 'automatic summary mode is disabled' WHERE id = $1`,
      [task.id],
    );
    await getPool().query(
      `UPDATE projects SET summary_status = CASE WHEN summary_sections IS NOT NULL THEN 'ready' ELSE 'pending' END,
         summary_error = NULL
       WHERE id = $1 AND summary_status = 'queued'`,
      [task.project_id],
    );
    log("summary.cancelled_by_policy", { taskId: task.id, projectId: task.project_id });
    return;
  }
  if (project.summaryStatus === "ready" && isSummaryReusable({
    hasSummary: Boolean(project.summarySections),
    generatedAt: project.summaryGeneratedAt,
    pushedAt: project.pushedAt,
    sourcePushedAt: project.summarySourcePushedAt,
    promptVersion: project.summaryPromptVersion,
    schemaVersion: project.summarySchemaVersion,
    expectedPromptVersion: SUMMARY_PROMPT_VERSION,
    expectedSchemaVersion: SUMMARY_SCHEMA_VERSION,
  })) {
    await completeTask(task.id);
    log("summary.cache_hit", { taskId: task.id, projectId: task.project_id, cache: "current_project" });
    return;
  }

  const [readme, paths, head] = await Promise.all([
    fetchReadme(project.fullName).catch((error) => {
      log("readme.error", { project: project.fullName, error: String(error) });
      return null;
    }),
    fetchTopLevelPaths(project.fullName).catch(() => []),
    fetchRepoHead(project.fullName, project.defaultBranch).catch(() => null),
  ]);
  const revision = head ?? project.pushedAt ?? project.githubUpdatedAt ?? "unknown";
  const revisionKind = head ? "commit" : project.pushedAt || project.githubUpdatedAt ? "pushed_at" : "legacy";
  const inputHash = summaryInputHash(project, readme, paths);
  const cached = await findReusableSummaryVersion({ projectId: project.id, revision, inputHash });
  if (cached) {
    await reuseCachedSummary({ projectId: project.id, cached });
    await finishSummaryGeneration(task.id, "completed");
    await completeTask(task.id);
    await refreshRecommendationScores(ownerKey);
    log("summary.cache_hit", { taskId: task.id, projectId: task.project_id, cache: "version", revision });
    return;
  }

  const settings = await getLlmSettingsView(ownerKey);
  if (settings.keySource === "missing") throw new LlmError("missing_key", "No API key is configured for this account");
  if (!await reserveSummaryGeneration(task.id, project.id, ownerKey)) throw new SummaryBudgetError();
  const model = await getModelForPurpose("summary", ownerKey);
  await getPool().query(`UPDATE projects SET summary_status = 'processing' WHERE id = $1`, [task.project_id]);
  const summary = await generateSummary({
    project,
    readme,
    paths,
    model,
    ownerKey,
    taskId: task.id,
    onPartial: async (partial) => {
      await getPool().query(
        `UPDATE projects
         SET summary_status = 'partial',
             summary_sections = COALESCE(summary_sections, '{}'::jsonb) || $2::jsonb,
             summary_error = NULL
         WHERE id = $1`,
        [task.project_id, JSON.stringify(partial)],
      );
    },
  });

  const version = await getPool().query<{ id: string }>(
    `INSERT INTO summary_versions
       (project_id, revision, revision_kind, input_hash, prompt_version, schema_version,
        model, generated_by, source, sections)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [task.project_id, revision, revisionKind, inputHash, SUMMARY_PROMPT_VERSION, SUMMARY_SCHEMA_VERSION,
      model, ownerKey, task.payload?.source === "manual" ? "manual" : "discovery", JSON.stringify(summary)],
  );
  if (!version.rows[0]) {
    const raced = await findReusableSummaryVersion({ projectId: project.id, revision, inputHash });
    if (!raced) throw new Error("Summary cache key conflicted without a reusable version");
    await reuseCachedSummary({ projectId: project.id, cached: raced });
  } else {
    await getPool().query(
      `UPDATE projects
       SET summary_status = 'ready', summary_model = $2, summary_revision = $3,
           summary_revision_kind = $4, summary_source_pushed_at = $5,
           summary_input_hash = $6, summary_prompt_version = $7, summary_schema_version = $8,
           summary_generated_by = $9, summary_sections = $10::jsonb,
           summary_generated_at = now(), summary_error = NULL
       WHERE id = $1`,
      [task.project_id, model, revision, revisionKind, project.pushedAt, inputHash,
        SUMMARY_PROMPT_VERSION, SUMMARY_SCHEMA_VERSION, ownerKey, JSON.stringify(summary)],
    );
  }
  await finishSummaryGeneration(task.id, "completed");
  await completeTask(task.id);
  await refreshRecommendationScores(ownerKey);
  log("task.succeeded", { taskId: task.id, projectId: task.project_id, model, ownerKey, revision, inputHash });
}

async function failTask(task: TaskRow, error: unknown) {
  const category = error instanceof SummaryBudgetError ? "summary_budget" : error instanceof LlmError ? error.category : error instanceof WorkspaceError ? error.code : "unknown";
  const message = error instanceof Error ? error.message : String(error);
  const blocked = category === "auth_invalid" || category === "quota_exhausted" || category === "missing_key" || category === "summary_budget";
  const permanent = category === "too_large" || category === "quota";
  const exhausted = permanent || task.attempts + 1 >= task.max_attempts;
  const nextStatus = blocked ? "blocked" : exhausted ? "failed" : "pending";

  await getPool().query(
    `UPDATE processing_tasks
     SET status = $2, last_error = $3, lease_until = NULL, finished_at = CASE WHEN $2 IN ('failed','blocked') THEN now() ELSE NULL END
     WHERE id = $1`,
    [task.id, nextStatus, `${category}: ${message}`.slice(0, 1000)],
  );
  if (task.project_id && task.task_type === "activity") {
    await getPool().query(
      `UPDATE project_workspaces SET activity_status = $2, activity_error = $3, updated_at = now() WHERE project_id = $1`,
      [task.project_id, blocked || exhausted ? "failed" : "queued", `${category}: ${message}`.slice(0, 1000)],
    );
  }
  if (task.project_id && task.task_type === "summary") {
    await finishSummaryGeneration(task.id, "failed").catch(() => {});
    await getPool().query(
      `UPDATE projects SET summary_status = $2, summary_error = $3 WHERE id = $1`,
      [task.project_id, blocked ? "blocked" : exhausted ? "failed" : "queued", `${category}: ${message}`.slice(0, 1000)],
    );
  }
  const runId = typeof task.payload?.runId === "string" ? task.payload.runId : null;
  if (runId && (task.task_type === "discovery" || task.task_type === "manual")) {
    await getPool().query(
      `UPDATE discovery_runs SET status = 'failed', finished_at = now(), errors = errors || $2::jsonb WHERE id = $1 AND status <> 'succeeded'`,
      [runId, JSON.stringify([`${category}: ${message}`.slice(0, 1000)])],
    );
  }
  log("task.failed", { taskId: task.id, projectId: task.project_id, type: task.task_type, category, nextStatus, message });
}

async function queuePendingSummaries(limit: number): Promise<number> {
  const ownerKey = currentOwnerKey();
  const [usage, pendingOwner] = await Promise.all([
    getSummaryGenerationUsage(ownerKey),
    getPool().query<{ count: string }>(
      `SELECT count(*)::text AS count FROM processing_tasks
       WHERE task_type = 'summary' AND status = 'pending' AND payload->>'ownerKey' = $1`,
      [ownerKey],
    ),
  ]);
  const remaining = Math.max(0, usage.limit - usage.usedTasks - Number(pendingOwner.rows[0]?.count ?? 0));
  const batchLimit = Math.min(limit, remaining);
  if (batchLimit <= 0) return 0;
  const result = await getPool().query<{ project_id: string }>(
    `WITH candidates AS (
       SELECT p.id, p.pushed_at, p.recommendation_score
       FROM projects p
       WHERE p.summary_status IN ('pending', 'queued')
         AND NOT EXISTS (
           SELECT 1 FROM processing_tasks t
           WHERE t.project_id = p.id AND t.task_type = 'summary'
             AND t.status IN ('pending', 'running', 'blocked')
         )
       ORDER BY COALESCE(p.pushed_at, p.discovered_at) DESC, p.recommendation_score DESC
       LIMIT $1
     ), inserted AS (
       INSERT INTO processing_tasks (project_id, task_type, dedup_key, priority, payload)
       SELECT id, 'summary',
              'summary:' || id::text || ':' || COALESCE(pushed_at::text, 'unknown') || ':' || CURRENT_DATE::text,
              LEAST(100, GREATEST(0, recommendation_score::int)),
              jsonb_build_object('ownerKey', $2::text, 'source', 'backfill')
       FROM candidates
       ON CONFLICT DO NOTHING
       RETURNING project_id
     )
     UPDATE projects SET summary_status = 'queued', summary_error = NULL
     WHERE id IN (SELECT project_id FROM inserted)
     RETURNING id AS project_id`,
    [batchLimit, ownerKey],
  );
  return result.rowCount ?? 0;
}

async function summaryBackfillLoop() {
  const interval = Math.min(Math.max(Number(process.env.SUMMARY_BACKFILL_INTERVAL_MS || 5_000), 1_000), 60_000);
  const batch = Math.min(Math.max(Number(process.env.SUMMARY_BACKFILL_BATCH || 8), 1), 30);
  const threshold = Math.min(Math.max(Number(process.env.SUMMARY_BACKFILL_THRESHOLD || 4), 1), 30);
  while (running) {
    try {
      const policy = await getSummaryGenerationPolicy(currentOwnerKey());
      const state = await getPool().query<{ active: string; blocked: string }>(
        `SELECT
           count(*) FILTER (WHERE status IN ('pending', 'running'))::text AS active,
           count(*) FILTER (WHERE status = 'blocked')::text AS blocked
         FROM processing_tasks WHERE task_type = 'summary'`,
      );
      const active = Number(state.rows[0]?.active ?? 0);
      const blocked = Number(state.rows[0]?.blocked ?? 0);
      if (policy.mode === "automatic" && !blocked && active < threshold) {
        const queued = await queuePendingSummaries(batch);
        if (queued) log("summary.backfill", { queued, active });
      }
    } catch (error) {
      log("summary.backfill_error", { error: error instanceof Error ? error.message : String(error) });
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

async function metadataBackfillLoop() {
  const batch = Math.min(Math.max(Number(process.env.METADATA_BACKFILL_BATCH || 10), 1), 100);
  const interval = Math.min(Math.max(Number(process.env.METADATA_BACKFILL_INTERVAL_MS || 30_000), 2_000), 120_000);
  let blockedUntil = 0;
  while (running) {
    try {
      if (Date.now() < blockedUntil) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(30_000, blockedUntil - Date.now())));
        continue;
      }
      const rate = await fetchGitHubRateLimit();
      if (rate.remaining < 25) {
        blockedUntil = Math.max(rate.resetAt, Date.now() + 60_000);
        log("metadata.rate_limited", { remaining: rate.remaining, resetAt: new Date(rate.resetAt).toISOString() });
        continue;
      }
      const stale = await getPool().query<{ id: string; full_name: string }>(
        `SELECT id, full_name FROM projects
         WHERE metadata_checked_at IS NULL OR metadata_checked_at < now() - interval '24 hours'
         ORDER BY COALESCE(pushed_at, discovered_at) DESC
         LIMIT $1`,
        [batch],
      );
      if (stale.rows.length) {
        let refreshed = 0;
        let rateLimited = false;
        await mapWithConcurrency(stale.rows, 4, async (project) => {
          try {
            await refreshProjectMetadata(await fetchRepoMetadata(project.full_name));
            refreshed += 1;
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (/HTTP (404|451)/.test(message)) {
              await getPool().query("UPDATE projects SET metadata_checked_at = now() WHERE id = $1", [project.id]);
            } else if (/HTTP 403/.test(message)) {
              rateLimited = true;
            }
            log("metadata.refresh_error", { project: project.full_name, error: message });
          }
        });
        if (refreshed) log("metadata.backfill", { refreshed, remaining: stale.rows.length - refreshed });
        // GitHub secondary/core limits need a real pause, not a retry storm.
        if (rateLimited) {
          blockedUntil = Date.now() + 5 * 60_000;
          log("metadata.rate_limited", { resetAt: new Date(blockedUntil).toISOString() });
        }
        await new Promise((resolve) => setTimeout(resolve, rateLimited ? 60_000 : 500));
        continue;
      }
    } catch (error) {
      log("metadata.backfill_error", { error: error instanceof Error ? error.message : String(error) });
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
}

let running = true;

async function runLoop(taskTypes: string[], label: string) {
  while (running) {
    try {
      const task = await claimTask(taskTypes);
      if (!task) {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        continue;
      }
      try {
        await processTask(task);
      } catch (error) {
        await failTask(task, error);
      }
    } catch (error) {
      log(`${label}.loop_error`, { error: error instanceof Error ? error.message : String(error) });
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }
}

async function main() {
  await ensureSchema();
  await resetStuckTasks();
  const pruned = await pruneWorkspaceVolume();
  if (pruned) log("workspace.snapshots_pruned", { count: pruned, phase: "startup" });
  await refreshRecommendationScores();
  const summaryConcurrency = Math.min(Math.max(Number(process.env.SUMMARY_CONCURRENCY || 2), 1), 4);
  const workspaceConcurrency = Math.min(Math.max(Number(process.env.WORKSPACE_CONCURRENCY || 2), 1), 3);
  log("worker.ready", { summaryConcurrency, workspaceConcurrency, controlLane: true });
  process.on("SIGTERM", () => {
    running = false;
    log("worker.stopping");
  });
  process.on("SIGINT", () => {
    running = false;
  });

  await Promise.all([
    runLoop(["discovery", "manual"], "control"),
    runLoop(["activity"], "activity"),
    metadataBackfillLoop(),
    summaryBackfillLoop(),
    ...Array.from({ length: workspaceConcurrency }, (_, index) => runLoop(["workspace"], `workspace-${index + 1}`)),
    ...Array.from({ length: summaryConcurrency }, (_, index) => runLoop(["summary"], `summary-${index + 1}`)),
  ]);

  await getPool().end();
  log("worker.stopped");
}

main().catch((error) => {
  log("worker.fatal", { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
