import { existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) {
    try { process.loadEnvFile(file); } catch { /* ignore */ }
  }
}

const base = (process.env.SMOKE_BASE_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const password = process.env.DEMO_OWNER_PASSWORD;
if (!password) throw new Error("DEMO_OWNER_PASSWORD is required");

let cookie = "";
function request(path: string, init: RequestInit = {}) {
  return fetch(`${base}${path}`, { ...init, headers: { ...(init.headers ?? {}), ...(cookie ? { cookie } : {}) } });
}
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  const login = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  assert(login.ok, `login returned ${login.status}`);
  cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
  assert(cookie, "login did not set a cookie");

  const invalid = await request("/api/projects/manual", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://example.com/not-a-repository" }),
  });
  assert(invalid.status === 400, `invalid manual URL should be rejected, got ${invalid.status}`);
  console.log("manual validation: rejected");

  const before = ((await request("/api/projects").then((r) => r.json())) as { projects: unknown[] }).projects.length;
  const start = await request("/api/discovery", { method: "POST" });
  assert(start.status === 202, `discovery returned ${start.status}`);
  const queued = (await start.json()) as { runId: string; status: string; candidateLimit: number; retryAfter?: number };
  if (queued.status === "cooldown") {
    const waitMs = Math.min(Math.max((queued.retryAfter ?? 20) * 1000, 1_000), 25_000);
    console.log(`discovery: cooldown, retrying in ${Math.ceil(waitMs / 1000)}s`);
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    const retry = await request("/api/discovery", { method: "POST" });
    assert(retry.status === 202, `discovery retry returned ${retry.status}`);
    const retryData = (await retry.json()) as { runId: string; status: string; candidateLimit: number };
    assert(retryData.status !== "cooldown", "discovery still in cooldown");
    console.log(`discovery: queued (${retryData.candidateLimit} candidates)`);
  } else {
    assert(queued.runId, "no discovery run id");
    console.log(`discovery: queued (${queued.candidateLimit} candidates)`);
  }

  const deadline = Date.now() + 6 * 60_000;
  type DiscoveryRun = { status: string; fetched: number; added: number; upserted: number; queued: number; sources: unknown[] };
  let run: DiscoveryRun | null = null;
  while (Date.now() < deadline) {
    const response = await request("/api/discovery");
    assert(response.ok, `discovery status returned ${response.status}`);
    run = ((await response.json()) as { run: DiscoveryRun | null }).run;
    if (run && !["queued", "running"].includes(run.status)) break;
    await new Promise((resolve) => setTimeout(resolve, 4_000));
  }
  assert(run && !["queued", "running"].includes(run.status), "discovery did not finish");
  assert(run.status === "succeeded" || run.status === "partial", `discovery ended as ${run.status}`);
  assert(run.fetched > 0 && run.upserted > 0, "discovery returned no repositories");
  assert(run.sources.length > 0, "discovery recorded no sources");
  const after = ((await request("/api/projects").then((r) => r.json())) as { projects: unknown[] }).projects.length;
  assert(after >= before, "project count decreased after discovery");
  console.log(`discovery: ${run.fetched} candidates, ${run.added} new, ${run.queued} queued; collection ${before} → ${after}`);
  console.log(`SMOKE DISCOVERY OK ${base}`);
}

main().catch((error) => {
  console.error("SMOKE DISCOVERY FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
