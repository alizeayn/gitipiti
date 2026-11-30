import { query, getPool } from "./db";
import { fetchRepoIssues, fetchRepoPullRequests } from "./github";
import type { Project } from "./types";

export type IssueView = {
  number: number;
  title: string;
  state: string;
  author: string | null;
  labels: string[];
  body: string;
  commentsCount: number;
  htmlUrl: string;
  createdAt: string | null;
  updatedAt: string | null;
};

export type PullView = {
  number: number;
  title: string;
  state: string;
  draft: boolean;
  merged: boolean;
  author: string | null;
  labels: string[];
  body: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  htmlUrl: string;
  createdAt: string | null;
  updatedAt: string | null;
  mergedAt: string | null;
  closedAt: string | null;
};

export type ActivitySyncState = {
  issuesSyncedAt: string | null;
  pullsSyncedAt: string | null;
  error: string | null;
};

export async function syncRepositoryActivity(project: Project): Promise<ActivitySyncState> {
  const [issuesResult, pullsResult] = await Promise.allSettled([
    fetchRepoIssues(project.fullName),
    fetchRepoPullRequests(project.fullName),
  ]);
  const issues = issuesResult.status === "fulfilled" ? issuesResult.value : [];
  const pulls = pullsResult.status === "fulfilled" ? pullsResult.value : [];
  const errors = [
    issuesResult.status === "rejected" ? `issues: ${String(issuesResult.reason)}` : null,
    pullsResult.status === "rejected" ? `pulls: ${String(pullsResult.reason)}` : null,
  ].filter(Boolean);

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    for (const issue of issues) {
      await client.query(
        `INSERT INTO issues
          (project_id, number, title, state, author, labels, body, comments_count,
           created_at_gh, updated_at_gh, html_url, synced_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,now())
         ON CONFLICT (project_id, number) DO UPDATE SET
           title = EXCLUDED.title, state = EXCLUDED.state, author = EXCLUDED.author,
           labels = EXCLUDED.labels, body = EXCLUDED.body, comments_count = EXCLUDED.comments_count,
           created_at_gh = EXCLUDED.created_at_gh, updated_at_gh = EXCLUDED.updated_at_gh,
           html_url = EXCLUDED.html_url, synced_at = now()`,
        [project.id, issue.number, issue.title, issue.state, issue.author, JSON.stringify(issue.labels), issue.body, issue.comments, issue.createdAt, issue.updatedAt, issue.htmlUrl],
      );
    }
    for (const pull of pulls) {
      await client.query(
        `INSERT INTO pull_requests
          (project_id, number, title, state, draft, merged, author, labels, body,
           additions, deletions, changed_files, created_at_gh, updated_at_gh,
           merged_at_gh, closed_at_gh, html_url, synced_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,now())
         ON CONFLICT (project_id, number) DO UPDATE SET
           title = EXCLUDED.title, state = EXCLUDED.state, draft = EXCLUDED.draft,
           merged = EXCLUDED.merged, author = EXCLUDED.author, labels = EXCLUDED.labels,
           body = EXCLUDED.body, additions = EXCLUDED.additions, deletions = EXCLUDED.deletions,
           changed_files = EXCLUDED.changed_files, created_at_gh = EXCLUDED.created_at_gh,
           updated_at_gh = EXCLUDED.updated_at_gh, merged_at_gh = EXCLUDED.merged_at_gh,
           closed_at_gh = EXCLUDED.closed_at_gh, html_url = EXCLUDED.html_url, synced_at = now()`,
        [project.id, pull.number, pull.title, pull.state, pull.draft, pull.merged, pull.author, JSON.stringify(pull.labels), pull.body, pull.additions, pull.deletions, pull.changedFiles, pull.createdAt, pull.updatedAt, pull.mergedAt ?? null, pull.closedAt, pull.htmlUrl],
      );
    }
    await client.query(
      `INSERT INTO repository_sync (project_id, issues_synced_at, pulls_synced_at, error, updated_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (project_id) DO UPDATE SET
         issues_synced_at = COALESCE(EXCLUDED.issues_synced_at, repository_sync.issues_synced_at),
         pulls_synced_at = COALESCE(EXCLUDED.pulls_synced_at, repository_sync.pulls_synced_at),
         error = EXCLUDED.error, updated_at = now()`,
      [
        project.id,
        issuesResult.status === "fulfilled" ? new Date().toISOString() : null,
        pullsResult.status === "fulfilled" ? new Date().toISOString() : null,
        errors.length ? errors.join("; ").slice(0, 1000) : null,
      ],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return {
    issuesSyncedAt: issuesResult.status === "fulfilled" ? new Date().toISOString() : null,
    pullsSyncedAt: pullsResult.status === "fulfilled" ? new Date().toISOString() : null,
    error: errors.length ? errors.join("; ") : null,
  };
}

export async function getIssues(projectId: string, state = "all", limit = 50) {
  const result = await query(
    `SELECT number, title, state, author, labels, body, comments_count, html_url,
            created_at_gh, updated_at_gh
     FROM issues WHERE project_id = $1 AND ($2 = 'all' OR state = $2)
     ORDER BY updated_at_gh DESC NULLS LAST LIMIT $3`,
    [projectId, state, Math.min(Math.max(limit, 1), 50)],
  );
  return result.rows.map((row) => ({
    number: row.number,
    title: row.title,
    state: row.state,
    author: row.author,
    labels: row.labels ?? [],
    body: row.body,
    commentsCount: row.comments_count,
    htmlUrl: row.html_url,
    createdAt: row.created_at_gh,
    updatedAt: row.updated_at_gh,
  })) as IssueView[];
}

export async function getIssue(projectId: string, number: number): Promise<IssueView | null> {
  const result = await query("SELECT * FROM issues WHERE project_id = $1 AND number = $2", [projectId, number]);
  const row = result.rows[0];
  if (!row) return null;
  return {
    number: row.number,
    title: row.title,
    state: row.state,
    author: row.author,
    labels: row.labels ?? [],
    body: row.body,
    commentsCount: row.comments_count,
    htmlUrl: row.html_url,
    createdAt: row.created_at_gh,
    updatedAt: row.updated_at_gh,
  };
}

export async function getPulls(projectId: string, state = "all", limit = 30) {
  const filter = state === "merged" ? "merged = true" : state === "closed" ? "state = 'closed' AND merged = false" : state === "open" ? "state = 'open'" : "true";
  const result = await query(
    `SELECT number, title, state, draft, merged, author, labels, body, additions, deletions,
            changed_files, html_url, created_at_gh, updated_at_gh, merged_at_gh, closed_at_gh
     FROM pull_requests WHERE project_id = $1 AND ${filter}
     ORDER BY updated_at_gh DESC NULLS LAST LIMIT $2`,
    [projectId, Math.min(Math.max(limit, 1), 50)],
  );
  return result.rows.map((row) => ({
    number: row.number,
    title: row.title,
    state: row.state,
    draft: row.draft,
    merged: row.merged,
    author: row.author,
    labels: row.labels ?? [],
    body: row.body,
    additions: row.additions,
    deletions: row.deletions,
    changedFiles: row.changed_files,
    htmlUrl: row.html_url,
    createdAt: row.created_at_gh,
    updatedAt: row.updated_at_gh,
    mergedAt: row.merged_at_gh,
    closedAt: row.closed_at_gh,
  })) as PullView[];
}

export async function getPull(projectId: string, number: number): Promise<PullView | null> {
  const result = await query("SELECT * FROM pull_requests WHERE project_id = $1 AND number = $2", [projectId, number]);
  const row = result.rows[0];
  if (!row) return null;
  return {
    number: row.number,
    title: row.title,
    state: row.state,
    draft: row.draft,
    merged: row.merged,
    author: row.author,
    labels: row.labels ?? [],
    body: row.body,
    additions: row.additions,
    deletions: row.deletions,
    changedFiles: row.changed_files,
    htmlUrl: row.html_url,
    createdAt: row.created_at_gh,
    updatedAt: row.updated_at_gh,
    mergedAt: row.merged_at_gh,
    closedAt: row.closed_at_gh,
  };
}

export async function getActivitySync(projectId: string): Promise<ActivitySyncState> {
  const result = await query<{ issues_synced_at: Date | string | null; pulls_synced_at: Date | string | null; error: string | null }>(
    "SELECT issues_synced_at, pulls_synced_at, error FROM repository_sync WHERE project_id = $1",
    [projectId],
  );
  const row = result.rows[0];
  const iso = (value: Date | string | null | undefined) => value ? (value instanceof Date ? value.toISOString() : value) : null;
  return { issuesSyncedAt: iso(row?.issues_synced_at), pullsSyncedAt: iso(row?.pulls_synced_at), error: row?.error ?? null };
}

export async function getIssueCounts(projectId: string) {
  const result = await query<{ state: string; count: string }>(
    "SELECT state, count(*)::text AS count FROM issues WHERE project_id = $1 GROUP BY state",
    [projectId],
  );
  const counts: Record<string, number> = { open: 0, closed: 0 };
  for (const row of result.rows) counts[row.state] = Number(row.count);
  return { ...counts, total: Object.values(counts).reduce((sum, value) => sum + value, 0) };
}

export async function getPullCounts(projectId: string) {
  const result = await query<{ state: string; merged: boolean; count: string }>(
    "SELECT state, merged, count(*)::text AS count FROM pull_requests WHERE project_id = $1 GROUP BY state, merged",
    [projectId],
  );
  const counts = { open: 0, merged: 0, closedUnmerged: 0, total: 0 };
  for (const row of result.rows) {
    const count = Number(row.count);
    counts.total += count;
    if (row.state === "open") counts.open += count;
    else if (row.merged) counts.merged += count;
    else counts.closedUnmerged += count;
  }
  return counts;
}
