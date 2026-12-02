import { describe, expect, it } from "vitest";
import { sortProjects } from "../lib/projects";
import type { Project } from "../lib/types";

function project(id: string, overrides: Partial<Project> = {}): Project {
  return {
    id,
    githubId: Number(id),
    fullName: `acme/${id}`,
    owner: "acme",
    name: id,
    htmlUrl: `https://github.com/acme/${id}`,
    description: null,
    language: "TypeScript",
    stars: 1,
    forks: 1,
    topics: [],
    defaultBranch: "main",
    pushedAt: "2026-01-01T00:00:00Z",
    githubCreatedAt: "2025-01-01T00:00:00Z",
    githubUpdatedAt: "2026-01-01T00:00:00Z",
    metadataCheckedAt: null,
    trendRank: null,
    starsGained: null,
    source: "trending",
    sources: ["trending"],
    isManual: false,
    discoveredAt: "2026-01-01T00:00:00Z",
    lastDiscoveredAt: null,
    updatedAt: "2026-01-01T00:00:00Z",
    recommendationScore: 50,
    recommendationReason: null,
    recommendationUpdatedAt: null,
    summaryStatus: "ready",
    summaryModel: null,
    summarySections: null,
    summaryGeneratedAt: null,
    summaryOutdated: false,
    summaryError: null,
    feedback: null,
    saved: false,
    ...overrides,
  };
}

describe("sortProjects", () => {
  it("sorts by GitHub pushed time for recent", () => {
    const projects = [
      project("old", { pushedAt: "2026-01-01T00:00:00Z" }),
      project("new", { pushedAt: "2026-02-01T00:00:00Z" }),
      project("middle", { pushedAt: "2026-01-15T00:00:00Z" }),
    ];
    expect(sortProjects(projects, "recent").map((item) => item.id)).toEqual(["new", "middle", "old"]);
  });

  it("sorts newly created projects separately", () => {
    const projects = [
      project("old", { githubCreatedAt: "2025-01-01T00:00:00Z" }),
      project("new", { githubCreatedAt: "2026-02-01T00:00:00Z" }),
    ];
    expect(sortProjects(projects, "new").map((item) => item.id)).toEqual(["new", "old"]);
  });

  it("preserves the balanced recommended order", () => {
    const projects = [project("a"), project("b")];
    expect(sortProjects(projects, "recommended").map((item) => item.id)).toEqual(["a", "b"]);
  });
});
