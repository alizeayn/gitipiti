import { existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const mode = process.argv[2] || "report";

async function report() {
  const { query } = await import("../lib/db");
  const summary = await query(
    `SELECT count(*)::int AS calls,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY latency_ms)::int AS p50_ms,
            avg(latency_ms)::int AS avg_ms,
            max(latency_ms)::int AS max_ms,
            sum(input_tokens)::int AS input_tokens,
            sum(output_tokens)::int AS output_tokens
     FROM llm_calls WHERE purpose = 'summary' AND status = 'succeeded'`,
  );
  const workspaces = await query(
    `SELECT p.full_name, w.prepare_duration_ms, w.activity_status,
            round(w.size_bytes / 1048576.0, 1) AS size_mb, w.updated_at
     FROM project_workspaces w JOIN projects p ON p.id = w.project_id
     WHERE w.prepare_duration_ms IS NOT NULL
     ORDER BY w.updated_at DESC LIMIT 30`,
  );
  const discovery = await query(
    `SELECT trigger, status, fetched, added, refreshed, queued, deferred, limit_count,
            extract(epoch FROM (finished_at - started_at))::int AS duration_s
     FROM discovery_runs WHERE finished_at IS NOT NULL ORDER BY started_at DESC LIMIT 10`,
  );
  console.log(JSON.stringify({ summary: summary.rows, workspaces: workspaces.rows, discovery: discovery.rows }, null, 2));
}

async function summaryBench() {
  const { query } = await import("../lib/db");
  const { fetchReadme, fetchTopLevelPaths } = await import("../lib/github");
  const { generateSummary } = await import("../lib/summary");
  const { getModelForPurpose } = await import("../lib/settings");
  const projectName = process.env.BENCH_PROJECT || "alizeayn/gitipiti";
  const row = await query("SELECT * FROM projects WHERE full_name = $1 LIMIT 1", [projectName]);
  const p = row.rows[0];
  if (!p) throw new Error(`Project not found: ${projectName}`);
  const project = {
    id: p.id, githubId: Number(p.github_id), fullName: p.full_name, owner: p.owner, name: p.name,
    htmlUrl: p.html_url, description: p.description, language: p.language, stars: p.stars,
    forks: p.forks, topics: p.topics ?? [], defaultBranch: p.default_branch,
    pushedAt: p.pushed_at?.toISOString?.() ?? p.pushed_at, githubCreatedAt: p.github_created_at?.toISOString?.() ?? p.github_created_at,
    githubUpdatedAt: p.github_updated_at?.toISOString?.() ?? p.github_updated_at,
    metadataCheckedAt: p.metadata_checked_at?.toISOString?.() ?? p.metadata_checked_at,
    trendRank: p.trend_rank, starsGained: p.stars_gained, source: p.source, sources: p.sources ?? [p.source],
    isManual: p.is_manual, discoveredAt: p.discovered_at?.toISOString?.() ?? p.discovered_at,
    lastDiscoveredAt: p.last_discovered_at?.toISOString?.() ?? p.last_discovered_at,
    updatedAt: p.updated_at?.toISOString?.() ?? p.updated_at, recommendationScore: Number(p.recommendation_score ?? 0),
    recommendationReason: p.recommendation_reason, recommendationUpdatedAt: p.recommendation_updated_at,
    summaryStatus: p.summary_status, summaryModel: p.summary_model, summarySections: p.summary_sections,
    summaryGeneratedAt: p.summary_generated_at, summaryError: p.summary_error, feedback: null,
  } as const;
  const model = await getModelForPurpose("summary");
  const started = Date.now();
  const [readme, paths] = await Promise.all([fetchReadme(project.fullName), fetchTopLevelPaths(project.fullName)]);
  const fetched = Date.now();
  let partialMs: number | null = null;
  const summary = await generateSummary({
    project: project as never,
    readme,
    paths,
    model,
    onPartial: () => { if (partialMs === null) partialMs = Date.now() - started; },
  });
  console.log(JSON.stringify({
    project: project.fullName,
    fetchMs: fetched - started,
    firstPartialMs: partialMs,
    fullMs: Date.now() - started,
    sections: Object.keys(summary).length,
    model,
  }, null, 2));
}

async function workspaceBench() {
  const { query } = await import("../lib/db");
  const { prepareWorkspace } = await import("../lib/workspace");
  const projectName = process.env.BENCH_PROJECT || "alizeayn/gitipiti";
  const row = await query("SELECT * FROM projects WHERE full_name = $1 LIMIT 1", [projectName]);
  const p = row.rows[0];
  if (!p) throw new Error(`Project not found: ${projectName}`);
  const project = {
    id: p.id, githubId: Number(p.github_id), fullName: p.full_name, owner: p.owner, name: p.name,
    htmlUrl: p.html_url, description: p.description, language: p.language, stars: p.stars,
    forks: p.forks, topics: p.topics ?? [], defaultBranch: p.default_branch,
    pushedAt: p.pushed_at?.toISOString?.() ?? p.pushed_at, githubCreatedAt: null, githubUpdatedAt: null,
    metadataCheckedAt: null, trendRank: null, starsGained: null, source: p.source, sources: p.sources ?? [p.source],
    isManual: p.is_manual, discoveredAt: new Date().toISOString(), lastDiscoveredAt: null,
    updatedAt: new Date().toISOString(), recommendationScore: 0, recommendationReason: null, recommendationUpdatedAt: null,
    summaryStatus: "pending", summaryModel: null, summarySections: null, summaryGeneratedAt: null, summaryError: null, feedback: null,
  };
  const started = Date.now();
  const result = await prepareWorkspace(project as never, { force: true });
  console.log(JSON.stringify({ project: project.fullName, elapsedMs: Date.now() - started, revision: result.revision, size: result.size }, null, 2));
}

if (mode === "summary") await summaryBench();
else if (mode === "workspace") await workspaceBench();
else await report();
process.exit(0);
