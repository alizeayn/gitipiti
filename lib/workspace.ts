import { spawn } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import path from "node:path";
import { query } from "./db";
import type { Project } from "./types";
import { fetchRepoHead, fetchRepoMetadata } from "./github";

export function workspacesDir(): string {
  return process.env.WORKSPACES_DIR || "/data/workspaces";
}

function maxWorkspaceBytes(): number {
  return Number(process.env.MAX_WORKSPACE_BYTES || 300 * 1024 * 1024);
}

function inside(root: string, candidate: string): boolean {
  return candidate === root || candidate.startsWith(root + path.sep);
}

export const WORKSPACE_CONTEXT_VERSION = 4;
export const WORKSPACE_EXCLUDED_PATHS = [".repos/**", "**/.repos/**"];
let reservedWorkspaceBytes = 0;

function totalWorkspaceLimit(): number {
  return Number(process.env.MAX_TOTAL_WORKSPACE_BYTES || 2_684_354_560);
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

export function archiveAndExtract(mirrorDir: string, revision: string, sourceDir: string) {
  return new Promise<void>((resolve, reject) => {
    const git = spawn("git", [
      "archive", "--format=tar", revision, "--", ".",
      ":(exclude).repos/**",
      ":(glob,exclude)**/.repos/**",
    ], {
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

export async function directorySize(dir: string): Promise<number> {
  const pending = [dir];
  let cursor = 0;
  let total = 0;
  const concurrency = 16;

  async function worker(): Promise<void> {
    while (cursor < pending.length) {
      const current = pending[cursor++];
      let info;
      try {
        info = await lstat(current);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      total += info.size;
      if (!info.isDirectory()) continue;

      let entries;
      try {
        entries = await readdir(current, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      for (const entry of entries) pending.push(path.join(current, entry.name));
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return total;
}

async function totalWorkspaceSize(): Promise<number> {
  const root = workspacesDir();
  if (!existsSync(/* turbopackIgnore: true */ root)) return 0;
  try {
    return await directorySize(/* turbopackIgnore: true */ root);
  } catch {
    throw new WorkspaceError("Could not measure repository workspace storage; refusing to bypass the storage limit", "quota");
  }
}

export async function pruneWorkspaceVolume(now = Date.now()): Promise<number> {
  const root = workspacesDir();
  if (!existsSync(/* turbopackIgnore: true */ root)) return 0;
  const rows = await query<{ project_id: string; path: string | null; status: string }>(
    "SELECT project_id::text, path, status FROM project_workspaces",
  );
  const stateById = new Map(rows.rows.map((row) => [row.project_id, row]));
  const projectDirs = await readdir(/* turbopackIgnore: true */ root, { withFileTypes: true });
  let removed = 0;

  for (const projectDir of projectDirs) {
    if (!projectDir.isDirectory()) continue;
    const base = path.join(/* turbopackIgnore: true */ root, projectDir.name);
    const state = stateById.get(projectDir.name);
    const current = state?.path ? path.resolve(state.path) : null;
    const ttlHours = !state || state.status === "failed"
      ? Number(process.env.WORKSPACE_FAILED_SNAPSHOT_TTL_HOURS || 6)
      : Number(process.env.WORKSPACE_STALE_SNAPSHOT_TTL_HOURS || 24);
    const maxAge = ttlHours * 3_600_000;
    let entries;
    try {
      entries = await readdir(/* turbopackIgnore: true */ base, { withFileTypes: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw error;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const isTemp = entry.name.startsWith(".source-");
      const isSnapshot = entry.name === "source" || entry.name.startsWith("source-");
      if (!isTemp && !isSnapshot) continue;
      const candidate = path.resolve(base, entry.name);
      if (candidate === current) continue;
      try {
        const info = await lstat(/* turbopackIgnore: true */ candidate);
        if (!info.isDirectory()) continue;
        const ageLimit = isTemp ? 2 * 3_600_000 : maxAge;
        if (now - info.mtimeMs < ageLimit) continue;
        rmSync(/* turbopackIgnore: true */ candidate, { recursive: true, force: true });
        removed += 1;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    }
  }
  return removed;
}

export async function pruneStaleWorkspaceSnapshots(
  base: string,
  currentPath: string | null,
  previousStatus: string,
  now = Date.now(),
): Promise<number> {
  if (!existsSync(/* turbopackIgnore: true */ base)) return 0;
  const current = currentPath ? path.resolve(currentPath) : null;
  const failedWithoutCurrent = previousStatus === "failed" && !current;
  const maxAge = failedWithoutCurrent
    ? Number(process.env.WORKSPACE_FAILED_SNAPSHOT_TTL_HOURS || 6) * 3_600_000
    : Number(process.env.WORKSPACE_STALE_SNAPSHOT_TTL_HOURS || 24) * 3_600_000;
  const entries = await readdir(/* turbopackIgnore: true */ base, { withFileTypes: true });
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("source-")) continue;
    const candidate = path.resolve(base, entry.name);
    if (candidate === current) continue;
    try {
      const info = await lstat(/* turbopackIgnore: true */ candidate);
      if (!info.isDirectory() || now - info.mtimeMs < maxAge) continue;
      rmSync(/* turbopackIgnore: true */ candidate, { recursive: true, force: true });
      removed += 1;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return removed;
}

export async function getWorkspace(projectId: string) {
  const result = await query<{
    project_id: string;
    status: string;
    path: string | null;
    revision: string | null;
    size_bytes: string | null;
    context_version: number | null;
    excluded_paths: string[] | null;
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

async function pathEntryExists(candidate: string): Promise<boolean> {
  try {
    await lstat(/* turbopackIgnore: true */ candidate);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function prepareWorkspace(project: Project, options: { force?: boolean } = {}): Promise<{ path: string; revision: string; size: number }> {
  const started = Date.now();
  const base = path.join(/* turbopackIgnore: true */ workspacesDir(), project.id);
  const mirrorDir = path.join(base, "mirror.git");
  let previous = await getWorkspace(project.id);
  const previousPath = previous?.path ?? null;
  const hasPreviousPath = Boolean(previousPath && existsSync(/* turbopackIgnore: true */ previousPath));

  if (previous?.status === "ready" && hasPreviousPath && (previous.context_version ?? 0) >= WORKSPACE_CONTEXT_VERSION && !options.force) {
    return { path: previousPath!, revision: previous.revision!, size: Number(previous.size_bytes ?? 0) };
  }

  if (previous?.status === "ready" && hasPreviousPath && (previous.context_version ?? 0) >= 3) {
    const nestedRepositoryCache = await pathEntryExists(path.join(previousPath!, ".repos"));
    if (!nestedRepositoryCache) {
      await query(
        `UPDATE project_workspaces SET context_version = $2, excluded_paths = $3::text[], updated_at = now()
         WHERE project_id = $1`,
        [project.id, WORKSPACE_CONTEXT_VERSION, WORKSPACE_EXCLUDED_PATHS],
      );
      previous = { ...previous, context_version: WORKSPACE_CONTEXT_VERSION, excluded_paths: [] };
      if (!options.force) {
        return { path: previousPath!, revision: previous.revision!, size: Number(previous.size_bytes ?? 0) };
      }
    }
  }

  const canRecoverSnapshot = Boolean(
    previous?.revision && hasPreviousPath && (previous.context_version ?? 0) >= WORKSPACE_CONTEXT_VERSION,
  );
  if (canRecoverSnapshot && !options.force) {
    await query(
      `UPDATE project_workspaces
       SET status = 'ready', last_checked_at = now(), prepare_duration_ms = $2, error = NULL, updated_at = now()
       WHERE project_id = $1`,
      [project.id, Date.now() - started],
    );
    await queueActivity(project, previous!.revision!);
    return { path: previousPath!, revision: previous!.revision!, size: Number(previous!.size_bytes ?? 0) };
  }
  if (canRecoverSnapshot) {
    try {
      const remoteHead = await fetchRepoHead(project.fullName, project.defaultBranch);
      if (remoteHead && remoteHead === previous!.revision) {
        await query(
          `UPDATE project_workspaces
           SET status = 'ready', last_checked_at = now(), prepare_duration_ms = $2, error = NULL, updated_at = now()
           WHERE project_id = $1`,
          [project.id, Date.now() - started],
        );
        await queueActivity(project, remoteHead);
        return { path: previousPath!, revision: previous!.revision!, size: Number(previous!.size_bytes ?? 0) };
      }
    } catch {
      // Fall through to the local mirror when GitHub HEAD is unavailable.
    }
  }

  let tempDir: string | null = null;
  let reserved = 0;
  let reservationHeld = false;
  try {
    const pruned = await pruneWorkspaceVolume();
    if (pruned) console.log(JSON.stringify({ ts: new Date().toISOString(), service: "worker", event: "workspace.snapshots_pruned", projectId: project.id, count: pruned }));

    let sizeKb = project.githubSizeKb ?? null;
    if (!sizeKb) {
      try {
        sizeKb = (await fetchRepoMetadata(project.fullName)).sizeKb;
        await query("UPDATE projects SET github_size_kb = $2, metadata_checked_at = COALESCE(metadata_checked_at, now()) WHERE id = $1", [project.id, sizeKb]);
      } catch {
        sizeKb = null;
      }
    }
    const sourceEstimate = sizeKb && sizeKb > 0
      ? Math.min(maxWorkspaceBytes(), sizeKb * 1024)
      : maxWorkspaceBytes();
    const mirrorExists = existsSync(/* turbopackIgnore: true */ path.join(mirrorDir, "HEAD"));
    const mirrorEstimate = mirrorExists ? Math.min(64 * 1024 * 1024, sourceEstimate * 0.25) : sourceEstimate;
    reserved = Math.ceil(sourceEstimate + mirrorEstimate);
    const total = await totalWorkspaceSize();
    if (total + reservedWorkspaceBytes + reserved > totalWorkspaceLimit()) {
      throw new WorkspaceError("Workspace storage quota would be exceeded by this preparation", "quota");
    }
    reservedWorkspaceBytes += reserved;
    reservationHeld = true;

    await query(
      `INSERT INTO project_workspaces (project_id, status, last_checked_at, error, updated_at)
       VALUES ($1, 'preparing', now(), NULL, now())
       ON CONFLICT (project_id) DO UPDATE SET status = 'preparing', error = NULL, last_checked_at = now(), updated_at = now()`,
      [project.id],
    );
    mkdirSync(base, { recursive: true });

    const { revision } = await ensureMirror(project, mirrorDir);
    const shortRevision = revision.slice(0, 12);
    const sourceDir = path.join(base, `source-${shortRevision}-ctx${WORKSPACE_CONTEXT_VERSION}`);
    const existingSource = existsSync(/* turbopackIgnore: true */ sourceDir);

    if (!existingSource) {
      tempDir = path.join(base, `.source-${shortRevision}-${process.pid}-${Date.now()}`);
      mkdirSync(tempDir, { recursive: true });
      await archiveAndExtract(mirrorDir, revision, tempDir);
      renameSync(tempDir, sourceDir);
      tempDir = null;
    }

    const size = await directorySize(sourceDir);
    if (size > maxWorkspaceBytes()) {
      rmSync(/* turbopackIgnore: true */ sourceDir, { recursive: true, force: true });
      throw new WorkspaceError(`Repository export is too large (${Math.round(size / 1024 / 1024)} MB after excluding nested repository caches)`, "too_large");
    }

    const duration = Date.now() - started;
    await query(
      `UPDATE project_workspaces
       SET status = 'ready', path = $2, revision = $3, size_bytes = $4, context_version = $5,
           excluded_paths = $6::text[], prepare_duration_ms = $7, last_checked_at = now(),
           error = NULL, updated_at = now()
       WHERE project_id = $1`,
      [project.id, sourceDir, revision, size, WORKSPACE_CONTEXT_VERSION, WORKSPACE_EXCLUDED_PATHS, duration],
    );
    if (previousPath && path.resolve(/* turbopackIgnore: true */ previousPath) !== path.resolve(/* turbopackIgnore: true */ sourceDir) && inside(base, path.resolve(/* turbopackIgnore: true */ previousPath))) {
      try {
        rmSync(/* turbopackIgnore: true */ previousPath, { recursive: true, force: true });
      } catch (error) {
        console.log(JSON.stringify({ ts: new Date().toISOString(), service: "worker", event: "workspace.previous_cleanup_failed", projectId: project.id, error: error instanceof Error ? error.message : String(error) }));
      }
    }
    await queueActivity(project, revision);
    return { path: sourceDir, revision, size };
  } catch (error) {
    if (tempDir) rmSync(/* turbopackIgnore: true */ tempDir, { recursive: true, force: true });
    const message = error instanceof Error ? error.message : "Workspace preparation failed";
    await query(
      `INSERT INTO project_workspaces (project_id, status, error, last_checked_at, updated_at)
       VALUES ($1, 'failed', $2, now(), now())
       ON CONFLICT (project_id) DO UPDATE SET status = 'failed', error = EXCLUDED.error,
         last_checked_at = now(), updated_at = now()`,
      [project.id, message.slice(0, 1000)],
    );
    throw error;
  } finally {
    if (reservationHeld) reservedWorkspaceBytes = Math.max(0, reservedWorkspaceBytes - reserved);
  }
}

export async function enqueueWorkspace(projectId: string, pushedAt: string | null, options: { refresh?: boolean } = {}): Promise<void> {
  const suffix = options.refresh ? ":refresh" : "";
  const key = `workspace:v4:${projectId}:${pushedAt ?? "unknown"}${suffix}`;
  const [existing, current] = await Promise.all([
    query<{ status: string }>("SELECT status FROM processing_tasks WHERE dedup_key = $1", [key]),
    getWorkspace(projectId),
  ]);
  if (!options.refresh && existing.rows[0]?.status === "succeeded" && (current?.context_version ?? 0) >= WORKSPACE_CONTEXT_VERSION) {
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
