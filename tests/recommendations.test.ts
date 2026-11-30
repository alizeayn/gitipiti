import { describe, expect, it } from "vitest";
import { buildInterestProfile, rankProjects, scoreProject, type RecommendationProject } from "../lib/recommendations";

function project(overrides: Partial<RecommendationProject> & Pick<RecommendationProject, "id">): RecommendationProject {
  const { id, ...rest } = overrides;
  return {
    id,
    language: "Python",
    topics: ["machine-learning"],
    description: "A machine learning framework for teams",
    summarySections: null,
    stars: 500,
    forks: 30,
    starsGained: 20,
    source: "search",
    sources: ["search"],
    discoveredAt: new Date("2026-11-29T00:00:00Z").toISOString(),
    pushedAt: new Date("2026-11-29T00:00:00Z").toISOString(),
    feedback: null,
    ...rest,
  };
}

describe("recommendations", () => {
  it("builds an explainable profile from likes and dislikes", () => {
    const projects = [
      project({ id: "1", feedback: "like" }),
      project({ id: "2", feedback: "like", topics: ["data-engineering"] }),
      project({ id: "3", language: "TypeScript", topics: ["developer-tools"], feedback: "dislike" }),
    ];
    const profile = buildInterestProfile(projects);
    expect(profile.likedCount).toBe(2);
    expect(profile.dislikedCount).toBe(1);
    expect(profile.likedLanguages.has("python")).toBe(true);
    expect(profile.topSignals.some((signal) => signal.label === "Python")).toBe(true);
  });

  it("prioritizes similar projects without hiding an unfamiliar stack", () => {
    const liked = project({ id: "liked", feedback: "like" });
    const python = project({ id: "python", description: "A Python machine learning library" });
    const typescript = project({
      id: "typescript",
      language: "TypeScript",
      topics: ["developer-tools", "cli"],
      description: "A command line developer tool",
    });
    const profile = buildInterestProfile([liked]);
    const pythonInsight = scoreProject(python, profile);
    const typescriptInsight = scoreProject(typescript, profile);
    expect(pythonInsight.score).toBeGreaterThan(typescriptInsight.score);
    expect(typescriptInsight.score).toBeGreaterThan(0);
    expect(typescriptInsight.explorationSlot).toBe(true);
    expect(typescriptInsight.reasons.join(" ")).toMatch(/outside|new topic|explore/i);
    const ranked = rankProjects([liked, python, typescript]);
    expect(ranked.map((item) => item.project.id)).toContain("typescript");
  });

  it("uses dislikes as a negative signal rather than a global language filter", () => {
    const disliked = project({ id: "disliked", feedback: "dislike" });
    const anotherPython = project({ id: "python" });
    const typescript = project({ id: "ts", language: "TypeScript", topics: ["web"], description: "A web app" });
    const profile = buildInterestProfile([disliked]);
    expect(scoreProject(anotherPython, profile).score).toBeLessThan(scoreProject(typescript, profile).score);
  });

  it("reserves visible room for unfamiliar projects in the ranked feed", () => {
    const liked = Array.from({ length: 6 }, (_, index) => project({ id: `liked-${index}`, feedback: "like" }));
    const unfamiliar = Array.from({ length: 3 }, (_, index) => project({
      id: `unfamiliar-${index}`,
      language: "TypeScript",
      topics: ["web"],
      description: "A web application",
    }));
    const ranked = rankProjects([...liked, ...unfamiliar]);
    const firstFour = ranked.slice(0, 4);
    expect(firstFour.some((item) => item.project.language === "TypeScript")).toBe(true);
  });

  it("keeps a deterministic ranking with bounded scores", () => {
    const projects = Array.from({ length: 12 }, (_, index) =>
      project({ id: String(index), language: index % 2 ? "Rust" : "Go", stars: index * 100 }),
    );
    const ranked = rankProjects(projects);
    expect(ranked).toHaveLength(12);
    expect(ranked[0].insight.score).toBeGreaterThanOrEqual(ranked.at(-1)!.insight.score);
    expect(ranked.every((item) => item.insight.score >= 0 && item.insight.score <= 100)).toBe(true);
  });
});
