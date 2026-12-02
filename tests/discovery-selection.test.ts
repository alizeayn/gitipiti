import { describe, expect, it } from "vitest";
import { selectCandidates } from "../lib/discovery";
import type { TrendingCandidate } from "../lib/github";

function candidate(fullName: string, source: TrendingCandidate["source"], rank: number, pushedAt: string | null = null): TrendingCandidate {
  const [owner, name] = fullName.split("/");
  return { fullName, owner, name, description: null, language: null, stars: 0, forks: 0, starsGained: null, rank, source, pushedAt };
}

describe("selectCandidates", () => {
  it("refreshes current Trending/Explore before filling with unseen Search", () => {
    const candidates = [
      candidate("acme/old-trending", "trending", 1),
      candidate("acme/new-search", "search", 1, "2026-02-01T00:00:00Z"),
      candidate("acme/new-explore", "explore", 1),
      candidate("acme/old-search", "search", 2),
    ];
    const selected = selectCandidates(candidates, new Set(["acme/old-trending"]), 3);
    expect(selected.map((item) => item.fullName)).toEqual([
      "acme/old-trending",
      "acme/new-explore",
      "acme/new-search",
    ]);
  });

  it("does not duplicate a repository seen in two sources", () => {
    const candidates = [candidate("acme/rocket", "trending", 1), candidate("acme/rocket", "explore", 1)];
    expect(selectCandidates(candidates, new Set(), 5).map((item) => item.fullName)).toEqual(["acme/rocket"]);
  });
});
