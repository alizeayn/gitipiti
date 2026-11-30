import { existsSync } from "node:fs";
import { getPool, ensureSchema } from "../lib/db";
import { fetchReadme, fetchTopLevelPaths } from "../lib/github";
import { generateSummary } from "../lib/summary";
import { getModelForPurpose } from "../lib/settings";
import { prepareWorkspace, WorkspaceError } from "../lib/workspace";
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
  project_id: string;
  task_type: string;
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
}

async function claimTask(): Promise<TaskRow | null> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<TaskRow>(
      `SELECT id, project_id, task_type, attempts, max_attempts
       FROM processing_tasks
       WHERE status = 'pending' AND attempts < max_attempts
       ORDER BY created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1`,
    );
    const task = result.rows[0];
    if (!task) {
      await client.query("COMMIT");
      return null;
    }
    await client.query(
      `UPDATE processing_tasks
       SET status = 'running', attempts = attempts + 1, started_at = now(),
           lease_until = now() + interval '5 minutes', last_error = NULL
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
     LEFT JOIN feedback f ON f.project_id = p.id
     WHERE p.id = $1`,
    [id],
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
    topics: row.topics ?? [],
    defaultBranch: row.default_branch,
    pushedAt: row.pushed_at?.toISOString?.() ?? row.pushed_at,
    trendRank: row.trend_rank,
    starsGained: row.stars_gained,
    source: row.source,
    discoveredAt: row.discovered_at?.toISOString?.() ?? row.discovered_at,
    updatedAt: row.updated_at?.toISOString?.() ?? row.updated_at,
    summaryStatus: row.summary_status,
    summaryModel: row.summary_model,
    summarySections: row.summary_sections,
    summaryGeneratedAt: row.summary_generated_at?.toISOString?.() ?? row.summary_generated_at,
    summaryError: row.summary_error,
    feedback: row.feedback,
  };
}

async function processTask(task: TaskRow) {
  log("task.started", { taskId: task.id, projectId: task.project_id, type: task.task_type, attempt: task.attempts });
  const project = await loadProject(task.project_id);
  if (!project) throw new Error("Project not found");

  if (task.task_type === "workspace") {
    const workspace = await prepareWorkspace(project);
    await getPool().query(
      `UPDATE processing_tasks SET status = 'succeeded', finished_at = now(), lease_until = NULL, last_error = NULL WHERE id = $1`,
      [task.id],
    );
    log("workspace.succeeded", { taskId: task.id, projectId: task.project_id, size: workspace.size, revision: workspace.revision });
    return;
  }

  await getPool().query(
    `UPDATE projects SET summary_status = 'processing' WHERE id = $1`,
    [task.project_id],
  );

  const [readme, paths] = await Promise.all([
    fetchReadme(project.fullName).catch((error) => {
      log("readme.error", { project: project.fullName, error: String(error) });
      return null;
    }),
    fetchTopLevelPaths(project.fullName).catch(() => []),
  ]);

  const model = await getModelForPurpose("summary");
  const summary = await generateSummary({ project, readme, paths, model });

  await getPool().query(
    `UPDATE projects
     SET summary_status = 'ready', summary_model = $2, summary_sections = $3::jsonb,
         summary_generated_at = now(), summary_error = NULL
     WHERE id = $1`,
    [task.project_id, model, JSON.stringify(summary)],
  );
  await getPool().query(
    `UPDATE processing_tasks
     SET status = 'succeeded', finished_at = now(), lease_until = NULL, last_error = NULL
     WHERE id = $1`,
    [task.id],
  );
  log("task.succeeded", { taskId: task.id, projectId: task.project_id, model });
}

async function failTask(task: TaskRow, error: unknown) {
  const category = error instanceof LlmError ? error.category : error instanceof WorkspaceError ? error.code : "unknown";
  const message = error instanceof Error ? error.message : String(error);
  const blocked = category === "auth_invalid" || category === "quota_exhausted" || category === "missing_key";
  const permanent = category === "too_large" || category === "quota";
  const exhausted = permanent || task.attempts >= task.max_attempts;
  const nextStatus = blocked ? "blocked" : exhausted ? "failed" : "pending";

  await getPool().query(
    `UPDATE processing_tasks
     SET status = $2, last_error = $3, lease_until = NULL, finished_at = CASE WHEN $2 IN ('failed','blocked') THEN now() ELSE NULL END
     WHERE id = $1`,
    [task.id, nextStatus, `${category}: ${message}`.slice(0, 1000)],
  );
  if (task.task_type === "summary") {
    await getPool().query(
      `UPDATE projects SET summary_status = $2, summary_error = $3 WHERE id = $1`,
      [task.project_id, blocked ? "blocked" : exhausted ? "failed" : "queued", `${category}: ${message}`.slice(0, 1000)],
    );
  }
  log("task.failed", { taskId: task.id, projectId: task.project_id, type: task.task_type, category, nextStatus, message });
}

async function main() {
  await ensureSchema();
  await resetStuckTasks();
  log("worker.ready", { concurrency: 1 });
  let running = true;
  process.on("SIGTERM", () => {
    running = false;
    log("worker.stopping");
  });
  process.on("SIGINT", () => {
    running = false;
  });

  while (running) {
    try {
      const task = await claimTask();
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
      log("worker.loop_error", { error: error instanceof Error ? error.message : String(error) });
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }

  await getPool().end();
  log("worker.stopped");
}

main().catch((error) => {
  log("worker.fatal", { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
