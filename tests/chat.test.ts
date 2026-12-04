import { describe, expect, it } from "vitest";
import { buildSystemPrompt, extractCitations } from "../lib/chat";
import { detectChatIntent } from "../lib/chat-intent";
import type { Project } from "../lib/types";

const project: Project = {
  id: "00000000-0000-0000-0000-000000000001",
  githubId: 1,
  fullName: "acme/rocket",
  owner: "acme",
  name: "rocket",
  htmlUrl: "https://github.com/acme/rocket",
  description: "A rocket",
  language: "TypeScript",
  stars: 10,
  forks: 2,
  topics: [],
  defaultBranch: "main",
  pushedAt: null,
  githubCreatedAt: null,
  githubUpdatedAt: null,
  metadataCheckedAt: null,
  trendRank: 1,
  starsGained: 5,
  source: "trending",
  sources: ["trending"],
  isManual: false,
  discoveredAt: new Date().toISOString(),
  lastDiscoveredAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  recommendationScore: 0,
  recommendationReason: null,
  recommendationUpdatedAt: null,
  summaryStatus: "ready",
  summaryModel: "mimo-v2.6-flash",
  summarySections: null,
  summaryGeneratedAt: null,
  summaryOutdated: false,
  summaryError: null,
  feedback: null,
  saved: false,
};

describe("chat helpers", () => {
  it("extracts unique path:line citations", () => {
    const result = extractCitations(
      "See `README.md:7` and src/core.ts:42, then README.md:7 again. Also https://example.com/x.ts:99. From CHANGELOG.md:411: fixed.",
    );
    expect(result).toEqual([
      { path: "README.md", line: 7 },
      { path: "src/core.ts", line: 42 },
      { path: "CHANGELOG.md", line: 411 },
    ]);
  });

  it("does not treat arbitrary URLs as code citations", () => {
    expect(extractCitations("Visit https://github.com/acme/rocket for details.")).toEqual([]);
  });

  it("includes project identity, evidence rules, and locale in the prompt", () => {
    const prompt = buildSystemPrompt(project, "fa");
    expect(prompt).toContain("acme/rocket");
    expect(prompt).toContain("path:line");
    expect(prompt).toContain("Persian");
    expect(prompt).toContain("read-only");
    expect(prompt).toContain("Do not write");
    expect(prompt).toContain("technical mentor");
    expect(prompt).toContain("Question profile: general / intermediate");
    expect(prompt).toContain("Do not write a sequence of disconnected");
    expect(prompt).not.toContain("list_releases");
    expect(prompt).not.toContain("list_commits");
  });

  it("injects depth and intent guidance into the system prompt", () => {
    const intent = detectChatIntent("Trace how `prepareWorkspace` preserves quota under concurrency.");
    const prompt = buildSystemPrompt(project, "en", [], intent);
    expect(prompt).toContain("implementation / advanced");
    expect(prompt).toContain("Trace the actual control/data flow");
    expect(prompt).toContain("Locate the behavior");
  });
});
