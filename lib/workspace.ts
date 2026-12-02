import { spawn } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { query } from "./db";
import type { Project } from "./types";
import { fetchRepoHead } from "./github";

export function workspacesDir(): string {
  return process.env.WORKSPACES_DIR || "/data/workspaces";
}

function maxWorkspaceBytes(): number {
  return Number(process.env.MAX_WORKSPACE_BYTES || 250 * 1024 * 1024);
}

function totalWorkspaceLimit(): number {
  return Number(process.env.MAX_TOTAL_WORKSPACE_BYTES || 1_500_000_000);
}

export class WorkspaceError extends Error {
  constructor(message: string, public code: "too_large" | "clone_failed" | "export_failed" | "quota") {
    super(message);
    this.name = "WorkspaceError";
  }
}

function run(command: string, args: string[], options: { cwd?: string; timeoutMs?: number } = {}) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GIT_LFS_SKIP_SMUDGE: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new WorkspaceError(`Command timed out: ${command}`, "clone_failed"));
    }, options.timeoutMs ?? 180_000);
    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => { clearTimeout(timer); reject(error); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new WorkspaceError(stderr.slice(-1000) || `${command} exited with ${code}`, "clone_failed"));
    });
  });
}

function archiveAndExtract(mirrorDir: string, revision: string, sourceDir: string) {
  return new Promise<void>((resolve, reject) => {
    const git = spawn("git", ["archive", "--format=tar", revision], {
      cwd: mirrorDir,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const tar = spawn("tar", ["-x", "-C", sourceDir], {
      stdio: ["pipe", "ignore", "pipe"],
    });
    let gitError = "";
    let tarError = "";
    git.stderr.on("data", (chunk) => { gitError += String(chunk); });
    tar.stderr.on("data", (chunk) => { tarError += String(chunk); });
    git.stdout.pipe(tar.stdin);
    git.on("error", reject);
    tar.on("error", reject);
    git.on("close", (code) => {
      if (code !== 0) {
        tar.kill();
        reject(new WorkspaceError(gitError || `git archive exited with ${code}`, "export_failed"));
      }
    });
    tar.on("close", (code) => {
      if (code !== 0) reject(new WorkspaceError(tarError || `tar exited with ${code}`, "export_failed"));
      else resolve();
    });
  });
}

async function directorySize(dir: string): Promise<number> {
  let total = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const info = await stat(full);
    total += info.size;
    if (entry.isDirectory()) total += await directorySize(full);
  }
  return total;
}

async function totalWorkspaceSize(): Promise<number> {
  const root = workspacesDir();
  if (!existsSync(/* turbopackIgnore: true */ root)) return 0;
  return directorySize(/* turbopackIgnore: true */ root).catch(() => 0);
}

export function hasWorkspaceContext(workspacePath: string): boolean {
  return existsSync(/* turbopackIgnore: true */ path.join(workspacePath, ".gitipiti-context", "issues.json"));
}

export async function getWorkspace(projectId: string) {
  const result = await query<{
    project_id: string;
    status: string;
    path: string | null;
    revision: string | null;
    size_bytes: string | null;
    context_version: number | null;
    last_checked_at: string | null;
    prepare_duration_ms: number | null;
    activity_status: string;
    activity_error: string | null;
    error: string | null;
    updated_at: string;
  }>("SELECT * FROM project_workspaces WHERE project_id = $1", [projectId]);
  return result.rows[0] ?? null;
}

async function ensureMirror(project: Project, mirrorDir: string): Promise<{ revision: string; created: boolean }> {
  const url = `https://github.com/${project.fullName}.git`;
  const branch = project.defaultBranch || "HEAD";
  const exists = existsSync(path.join(mirrorDir, "HEAD"));
  if (!exists) {
    rmSync(mirrorDir, { recursive: true, force: true });
    await run("git", ["clone", "--bare", "--depth=1", "--single-branch", "--no-tags", url, mirrorDir], { timeoutMs: 180_000 });
    const { stdout } = await run("git", ["rev-parse", "HEAD"], { cwd: mirrorDir, timeoutMs: 15_000 });
    return { revision: stdout.trim(), created: true };
  }
  try {
    await run("git", ["fetch", "--depth=1", "--no-tags", "origin", branch], { cwd: mirrorDir, timeoutMs: 120_000 });
    const { stdout } = await run("git", ["rev-parse", "FETCH_HEAD"], { cwd: mirrorDir, timeoutMs: 15_000 });
    return { revision: stdout.trim(), created: false };
  } catch (error) {
    // A corrupted or force-pushed mirror should not permanently poison a project.
    if (!(error instanceof WorkspaceError)) throw error;
    rmSync(mirrorDir, { recursive: true, force: true });
    return ensureMirror(project, mirrorDir);
  }
}

async function queueActivity(project: Project, revision: string): Promise<void> {
  const key = `activity:${project.id}:${revision}`;
  const existing = await query<{ status: string }>("SELECT status FROM processing_tasks WHERE dedup_key = $1", [key]);
  if (existing.rows[0]?.status === "succeeded") {
    await query(
      `UPDATE project_workspaces SET activity_status = 'ready', activity_error = NULL, updated_at = now() WHERE project_id = $1`,
      [project.id],
    );
    return;
  }
  await query(
    `INSERT INTO processing_tasks (project_id, task_type, dedup_key, priority, max_attempts)
     VALUES ($1, 'activity', $2, 100, 3)
     ON CONFLICT (dedup_key) DO UPDATE SET
       status = CASE WHEN processing_tasks.status IN ('failed', 'blocked') THEN 'pending' ELSE processing_tasks.status END,
       attempts = CASE WHEN processing_tasks.status IN ('failed', 'blocked') THEN 0 ELSE processing_tasks.attempts END,
       lease_until = NULL, last_error = NULL, finished_at = NULL
     WHERE processing_tasks.status IN ('failed', 'blocked')`,
    [project.id, key],
  );
  await query(
    `UPDATE project_workspaces SET activity_status = 'queued', activity_error = NULL, updated_at = now()
     WHERE project_id = $1`,
    [project.id],
  );
}

export async function prepareWorkspace(project: Project, options: { force?: boolean } = {}): Promise<{ path: string; revision: string; size: number }> {
  const started = Date.now();
  const base = path.join(/* turbopackIgnore: true */ workspacesDir(), project.id);
  const mirrorDir = path.join(base, "mirror.git");
  const previous = await getWorkspace(project.id);

  if (!options.force && previous?.status === "ready" && (previous.context_version ?? 0) >= 3 && existsSync(/* turbopackIgnore: true */ previous.path ?? "")) {
    return { path: previous.path!, revision: previous.revision!, size: Number(previous.size_bytes ?? 0) };
  }
  if (options.force && previous?.status === "ready" && previous.revision && existsSync(/* turbopackIgnore: true */ previous.path ?? "")) {
    try {
      const remoteHead = await fetchRepoHead(project.fullName, project.defaultBranch);
      if (remoteHead && remoteHead === previous.revision) {
        await query(
          `UPDATE project_workspaces
           SET status = 'ready', last_checked_at = now(), prepare_duration_ms = $2, error = NULL, updated_at = now()
           WHERE project_id = $1`,
          [project.id, Date.now() - started],
        );
        await queueActivity(project, remoteHead);
        return { path: previous.path!, revision: previous.revision!, size: Number(previous.size_bytes ?? 0) };
      }
    } catch {
      // Fall through to the local mirror when GitHub HEAD is unavailable.
    }
  }

  const total = await totalWorkspaceSize();
  if (total > totalWorkspaceLimit()) {
    throw new WorkspaceError("Workspace storage quota exceeded", "quota");
  }

  await query(
    `INSERT INTO project_workspaces (project_id, status, last_checked_at, error, updated_at)
     VALUES ($1, 'preparing', now(), NULL, now())
     ON CONFLICT (project_id) DO UPDATE SET status = 'preparing', error = NULL, last_checked_at = now(), updated_at = now()`,
    [project.id],
  );
  mkdirSync(base, { recursive: true });

  let tempDir: string | null = null;
  try {
    const { revision } = await ensureMirror(project, mirrorDir);
    const shortRevision = revision.slice(0, 12);
    const sourceDir = path.join(base, `source-${shortRevision}`);
    const existingSource = existsSync(sourceDir);

    if (!existingSource) {
      tempDir = path.join(base, `.source-${shortRevision}-${process.pid}-${Date.now()}`);
      mkdirSync(tempDir, { recursive: true });
      await archiveAndExtract(mirrorDir, revision, tempDir);
      renameSync(tempDir, sourceDir);
      tempDir = null;
    }

    const size = await directorySize(sourceDir);
    if (size > maxWorkspaceBytes()) {
      rmSync(sourceDir, { recursive: true, force: true });
      throw new WorkspaceError(`Repository export is too large (${Math.round(size / 1024 / 1024)} MB)`, "too_large");
    }

    const duration = Date.now() - started;
    await query(
      `UPDATE project_workspaces
       SET status = 'ready', path = $2, revision = $3, size_bytes = $4, context_version = 3,
           prepare_duration_ms = $5, last_checked_at = now(), error = NULL, updated_at = now()
       WHERE project_id = $1`,
      [project.id, sourceDir, revision, size, duration],
    );
    await queueActivity(project, revision);
    return { path: sourceDir, revision, size };
  } catch (error) {
    if (tempDir) rmSync(tempDir, { recursive: true, force: true });
    const message = error instanceof Error ? error.message : "Workspace preparation failed";
    await query(
      `UPDATE project_workspaces SET status = 'failed', error = $2, last_checked_at = now(), updated_at = now() WHERE project_id = $1`,
      [project.id, message.slice(0, 1000)],
    );
    throw error;
  }
}

export async function enqueueWorkspace(projectId: string, pushedAt: string | null, options: { refresh?: boolean } = {}): Promise<void> {
  const suffix = options.refresh ? ":refresh" : "";
  const key = `workspace:v3:${projectId}:${pushedAt ?? "unknown"}${suffix}`;
  const [existing, current] = await Promise.all([
    query<{ status: string }>("SELECT status FROM processing_tasks WHERE dedup_key = $1", [key]),
    getWorkspace(projectId),
  ]);
  if (!options.refresh && existing.rows[0]?.status === "succeeded" && (current?.context_version ?? 0) >= 3) {
    return;
  }
  if (options.refresh && existing.rows[0]?.status === "pending") {
    return;
  }
  await query(
    `INSERT INTO processing_tasks (project_id, task_type, dedup_key, payload, priority, max_attempts)
     VALUES ($1, 'workspace', $2, $3::jsonb, 300, 2)
     ON CONFLICT (dedup_key) DO UPDATE SET
       status = 'pending', attempts = 0, lease_until = NULL, last_error = NULL,
       finished_at = NULL, priority = GREATEST(processing_tasks.priority, 300),
       payload = EXCLUDED.payload
     WHERE processing_tasks.status IN ('failed', 'succeeded')`,
    [projectId, key, JSON.stringify({ refresh: Boolean(options.refresh) })],
  );
  await query(
    `INSERT INTO project_workspaces (project_id, status, updated_at)
     VALUES ($1, 'queued', now())
     ON CONFLICT (project_id) DO UPDATE
       SET status = CASE WHEN project_workspaces.status = 'preparing' THEN project_workspaces.status ELSE 'queued' END,
           error = NULL, updated_at = now()`,
    [projectId],
  );
}
