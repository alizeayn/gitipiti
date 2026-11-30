import { existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) {
    try { process.loadEnvFile(file); } catch { /* ignore */ }
  }
}

const base = (process.env.SMOKE_BASE_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const password = process.env.DEMO_OWNER_PASSWORD;
if (!password) throw new Error("DEMO_OWNER_PASSWORD is required for the smoke test");

let cookie = "";
function request(path: string, init: RequestInit = {}) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      ...(cookie ? { cookie } : {}),
    },
  });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  const health = await request("/api/health");
  assert(health.ok, `health returned ${health.status}`);
  console.log("health: ok");

  const unauthorized = await request("/api/projects");
  assert(unauthorized.status === 401, "projects endpoint should require auth");
  console.log("auth guard: ok");

  const badLogin = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: "definitely-wrong" }),
  });
  assert(badLogin.status === 401, "wrong password should be rejected");
  console.log("bad password: rejected");

  const login = await request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  assert(login.ok, `login returned ${login.status}`);
  const setCookie = login.headers.get("set-cookie");
  assert(setCookie, "login did not set a session cookie");
  cookie = setCookie.split(";")[0];
  console.log("login: ok");

  const projectsResponse = await request("/api/projects");
  assert(projectsResponse.ok, `projects returned ${projectsResponse.status}`);
  let { projects } = (await projectsResponse.json()) as { projects: Array<{ id: string; summaryStatus: string; summarySections: unknown }> };

  if (projects.length === 0) {
    const discovery = await request("/api/discovery", { method: "POST" });
    assert(discovery.status === 202, `discovery returned ${discovery.status}`);
    const started = (await discovery.json()) as { runId: string; status: string };
    assert(started.runId, "discovery did not return a run id");
    console.log(`discovery: queued (${started.runId})`);
    const discoveryDeadline = Date.now() + 4 * 60_000;
    type DiscoveryRun = { status: string; added: number; upserted: number };
    let run: DiscoveryRun | null = null;
    while (Date.now() < discoveryDeadline) {
      const response = await request("/api/discovery");
      assert(response.ok, `discovery status returned ${response.status}`);
      run = ((await response.json()) as { run: DiscoveryRun | null }).run;
      if (run && !["queued", "running"].includes(run.status)) break;
      await new Promise((resolve) => setTimeout(resolve, 3_000));
    }
    assert(run && !["queued", "running"].includes(run.status), "discovery did not finish within the timeout");
    assert(run.status === "succeeded" || run.status === "partial", `discovery ended as ${run.status}`);
    assert(run.upserted > 0, "discovery did not upsert any repositories");
    console.log(`discovery: ${run.upserted} repositories, ${run.added} new`);
    const refreshed = await request("/api/projects");
    assert(refreshed.ok, "could not fetch projects after discovery");
    projects = ((await refreshed.json()) as { projects: typeof projects }).projects;
  }

  const deadline = Date.now() + 8 * 60_000;
  while (Date.now() < deadline) {
    const response = await request("/api/projects");
    assert(response.ok, `projects returned ${response.status}`);
    projects = ((await response.json()) as { projects: typeof projects }).projects;
    if (projects.some((project) => project.summaryStatus === "ready")) break;
    await new Promise((resolve) => setTimeout(resolve, 4_000));
  }

  const ready = projects.find((project) => project.summaryStatus === "ready");
  assert(ready, "no summary became ready within the timeout");
  const detail = await request(`/api/projects/${ready.id}`);
  assert(detail.ok, `project detail returned ${detail.status}`);
  const detailData = (await detail.json()) as { project: { summarySections: Record<string, { en: string; fa: string }> | null } };
  assert(detailData.project.summarySections, "ready project has no summary sections");
  assert(detailData.project.summarySections.overview.en.length > 20, "English overview is empty");
  assert(detailData.project.summarySections.overview.fa.length > 20, "Persian overview is empty");
  console.log(`summary: ok (${ready.id})`);

  const feedback = await request(`/api/projects/${ready.id}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: "like" }),
  });
  assert(feedback.ok, `feedback returned ${feedback.status}`);
  console.log("feedback: ok");

  const settings = await request("/api/settings/llm");
  assert(settings.ok, `settings returned ${settings.status}`);
  const settingsData = (await settings.json()) as { maskedKey: string; model: string };
  assert(settingsData.maskedKey.includes("••"), "settings did not mask the API key");
  assert(settingsData.model.length > 0, "settings has no model");
  console.log(`settings: ok (${settingsData.model})`);

  console.log(`SMOKE OK ${base}`);
}

main().catch((error) => {
  console.error("SMOKE FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
