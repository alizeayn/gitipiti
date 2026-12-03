import { existsSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) {
    try { process.loadEnvFile(file); } catch { /* ignore */ }
  }
}

const base = (process.env.SMOKE_BASE_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
const password = process.env.DEMO_OWNER_PASSWORD;
const projectName = process.env.SMOKE_PROJECT_NAME || "mjmirza/app-store-compliance";
if (!password) throw new Error("DEMO_OWNER_PASSWORD is required");

let cookie = "";
function request(path: string, init: RequestInit = {}) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), ...(cookie ? { cookie } : {}) },
  });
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
  const setCookie = login.headers.get("set-cookie");
  assert(setCookie, "login did not set a cookie");
  cookie = setCookie.split(";")[0];

  const projectsResponse = await request(`/api/projects?limit=1&q=${encodeURIComponent(projectName)}`);
  assert(projectsResponse.ok, `projects returned ${projectsResponse.status}`);
  const { projects } = (await projectsResponse.json()) as {
    projects: Array<{ id: string; fullName: string; summaryStatus: string }>;
  };
  const project = projects.find((item) => item.fullName === projectName);
  assert(project, `project not found: ${projectName}`);
  console.log(`project: ${project.fullName} (summary ${project.summaryStatus})`);

  let workspace = await request(`/api/projects/${project.id}/workspace`).then((r) => r.json()) as { status: string; error?: string; prepareDurationMs?: number | null };
  const workspaceStarted = Date.now();
  if (workspace.status !== "ready") {
    const prepare = await request(`/api/projects/${project.id}/workspace`, { method: "POST" });
    assert(prepare.status === 202 || prepare.ok, `workspace prepare returned ${prepare.status}`);
    const deadline = Date.now() + 6 * 60_000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 2_500));
      workspace = await request(`/api/projects/${project.id}/workspace`).then((r) => r.json());
      if (workspace.status === "ready" || workspace.status === "failed") break;
    }
  }
  assert(workspace.status === "ready", `workspace ${workspace.status}: ${workspace.error ?? ""}`);
  const workspaceElapsed = workspace.prepareDurationMs ?? Date.now() - workspaceStarted;
  console.log(`workspace: ready (${workspaceElapsed} ms)`);

  const chatStarted = Date.now();
  const response = await request(`/api/projects/${project.id}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({
      message: "What does this repository do? Read one file and cite path:line.",
      locale: "en",
    }),
  });
  assert(response.ok && response.body, `chat returned ${response.status}`);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done: { text?: string } | null = null;
  let tools = 0;
  let firstTokenMs: number | null = null;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      const line = frame.split("\n").find((part) => part.startsWith("data: "));
      if (!line) continue;
      const event = JSON.parse(line.slice(6)) as { type: string; text?: string };
      if (event.type === "tool") tools += 1;
      if (event.type === "token" && firstTokenMs === null) firstTokenMs = Date.now() - chatStarted;
      if (event.type === "done") done = event;
    }
  }
  assert(done?.text, "agent did not return a final answer");
  assert(/[\w./-]+\.[A-Za-z0-9]{1,10}:\d+/.test(done.text), "agent answer has no path:line citation");
  console.log(`chat: ok (${tools} tool call(s), ${done.text.length} chars, first token ${firstTokenMs ?? "n/a"} ms, total ${Date.now() - chatStarted} ms)`);

  const history = await request(`/api/projects/${project.id}/chat`).then((r) => r.json()) as {
    messages: Array<{ role: string; content: string; citations: unknown[] }>;
  };
  const assistant = history.messages.filter((message) => message.role === "assistant").at(-1);
  assert(assistant, "assistant message was not persisted");
  assert(assistant.content.length > 20, "assistant message is too short");
  console.log(`persistence: ok (${history.messages.length} messages, ${assistant.citations.length} citations)`);
  console.log(`SMOKE CHAT OK ${base}`);
}

main().catch((error) => {
  console.error("SMOKE CHAT FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
