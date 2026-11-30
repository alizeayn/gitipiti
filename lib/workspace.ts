import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { query } from "./db";
import type { Project } from "./types";
import { fetchRepoCommits, fetchRepoIssues, fetchRepoPullRequests, fetchRepoReleases } from "./github";
import { syncRepositoryActivity } from "./repo-data";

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

function archiveAndExtract(repoDir: string, sourceDir: string) {
  return new Promise<void>((resolve, reject) => {
    const git = spawn("git", ["archive", "--format=tar", "HEAD"], {
      cwd: repoDir,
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
    error: string | null;
    updated_at: string;
  }>("SELECT * FROM project_workspaces WHERE project_id = $1", [projectId]);
  return result.rows[0] ?? null;
}

export async function prepareWorkspace(project: Project): Promise<{ path: string; revision: string; size: number }> {
  const base = path.join(/* turbopackIgnore: true */ workspacesDir(), project.id);
  const repoDir = path.join(base, "repo");
  const sourceDir = path.join(base, "source");
  const previous = await getWorkspace(project.id);

  if (previous?.status === "ready" && (previous.context_version ?? 0) >= 3 && existsSync(/* turbopackIgnore: true */ previous.path ?? "") && hasWorkspaceContext(previous.path!)) {
    return { path: previous.path!, revision: previous.revision!, size: Number(previous.size_bytes ?? 0) };
  }

  const total = await totalWorkspaceSize();
  if (total > totalWorkspaceLimit()) {
    throw new WorkspaceError("Workspace storage quota exceeded", "quota");
  }

  await query(
    `INSERT INTO project_workspaces (project_id, status, updated_at)
     VALUES ($1, 'preparing', now())
     ON CONFLICT (project_id) DO UPDATE SET status = 'preparing', error = NULL, updated_at = now()`,
    [project.id],
  );

  rmSync(repoDir, { recursive: true, force: true });
  rmSync(sourceDir, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });

  try {
    await run("git", [
      "clone",
      "--depth=1",
      "--single-branch",
      "--no-tags",
      `https://github.com/${project.fullName}.git`,
      repoDir,
    ], { timeoutMs: 180_000 });

    const { stdout: revisionOutput } = await run("git", ["rev-parse", "HEAD"], { cwd: repoDir, timeoutMs: 15_000 });
    const revision = revisionOutput.trim();
    mkdirSync(sourceDir, { recursive: true });
    await archiveAndExtract(repoDir, sourceDir);
    rmSync(repoDir, { recursive: true, force: true });

    const contextDir = path.join(sourceDir, ".gitipiti-context");
    mkdirSync(contextDir, { recursive: true });
    const contextErrors: string[] = [];
    const [issues, pulls, releases, commits] = await Promise.all([
      fetchRepoIssues(project.fullName).catch((error) => { contextErrors.push(`issues: ${String(error)}`); return []; }),
      fetchRepoPullRequests(project.fullName).catch((error) => { contextErrors.push(`pulls: ${String(error)}`); return []; }),
      fetchRepoReleases(project.fullName).catch((error) => { contextErrors.push(`releases: ${String(error)}`); return []; }),
      fetchRepoCommits(project.fullName).catch((error) => { contextErrors.push(`commits: ${String(error)}`); return []; }),
    ]);
    await Promise.all([
      writeFile(path.join(contextDir, "issues.json"), JSON.stringify(issues, null, 2)),
      writeFile(path.join(contextDir, "pull_requests.json"), JSON.stringify(pulls, null, 2)),
      writeFile(path.join(contextDir, "releases.json"), JSON.stringify(releases, null, 2)),
      writeFile(path.join(contextDir, "commits.json"), JSON.stringify(commits, null, 2)),
      writeFile(path.join(contextDir, "meta.json"), JSON.stringify({
        fullName: project.fullName,
        revision,
        fetchedAt: new Date().toISOString(),
        counts: { issues: issues.length, pullRequests: pulls.length, releases: releases.length, commits: commits.length },
        errors: contextErrors,
      }, null, 2)),
    ]);

    await syncRepositoryActivity(project);

    const size = await directorySize(sourceDir);
    if (size > maxWorkspaceBytes()) {
      rmSync(base, { recursive: true, force: true });
      throw new WorkspaceError(`Repository export is too large (${Math.round(size / 1024 / 1024)} MB)`, "too_large");
    }

    await query(
      `UPDATE project_workspaces
       SET status = 'ready', path = $2, revision = $3, size_bytes = $4, context_version = 3, error = NULL, updated_at = now()
       WHERE project_id = $1`,
      [project.id, sourceDir, revision, size],
    );
    return { path: sourceDir, revision, size };
  } catch (error) {
    rmSync(base, { recursive: true, force: true });
    const message = error instanceof Error ? error.message : "Workspace preparation failed";
    await query(
      `UPDATE project_workspaces SET status = 'failed', error = $2, updated_at = now() WHERE project_id = $1`,
      [project.id, message.slice(0, 1000)],
    );
    throw error;
  }
}

export async function enqueueWorkspace(projectId: string, pushedAt: string | null): Promise<void> {
  const key = `workspace:v3:${projectId}:${pushedAt ?? "unknown"}`;
  const [existing, current] = await Promise.all([
    query<{ status: string }>("SELECT status FROM processing_tasks WHERE dedup_key = $1", [key]),
    getWorkspace(projectId),
  ]);
  if (existing.rows[0]?.status === "succeeded") {
    if ((current?.context_version ?? 0) >= 3) {
      await query(
        "UPDATE project_workspaces SET status = 'ready', error = NULL, updated_at = now() WHERE project_id = $1 AND status <> 'ready'",
        [projectId],
      );
      return;
    }
    await query(
      "UPDATE processing_tasks SET status = 'pending', attempts = 0, lease_until = NULL, last_error = NULL WHERE dedup_key = $1",
      [key],
    );
  }
  await query(
    `INSERT INTO processing_tasks (project_id, task_type, dedup_key)
     VALUES ($1, 'workspace', $2)
     ON CONFLICT (dedup_key) DO NOTHING`,
    [projectId, key],
  );
  await query(
    `UPDATE processing_tasks
     SET status = 'pending', attempts = 0, lease_until = NULL, last_error = NULL
     WHERE dedup_key = $1 AND status = 'failed'`,
    [key],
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
