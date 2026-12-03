import { describe, expect, it } from "vitest";
import { parseSummaryContent, summaryInputHash } from "../lib/summary";
import type { Project } from "../lib/types";

const section = { en: "English text", fa: "متن فارسی" };
const valid = {
  overview: section,
  problem: section,
  status: section,
  traction: section,
  stack: section,
  architecture: section,
  contribution: section,
};

const hashProject = {
  id: "00000000-0000-4000-8000-000000000001",
  fullName: "acme/preview",
  htmlUrl: "https://github.com/acme/preview",
  description: "A sample project",
  language: "TypeScript",
  stars: 42,
  forks: 3,
  topics: ["developer-tools"],
  pushedAt: "2026-12-01T10:00:00.000Z",
  source: "trending",
  trendRank: 1,
  starsGained: 4,
} as Project;

describe("summary parsing", () => {
  it("parses fenced JSON and validates every bilingual section", () => {
    const result = parseSummaryContent("```json\n" + JSON.stringify(valid) + "\n```");
    expect(result.overview.fa).toBe("متن فارسی");
    expect(Object.keys(result)).toHaveLength(7);
  });

  it("rejects a summary missing a required section", () => {
    const invalid = { ...valid } as Record<string, unknown>;
    delete invalid.architecture;
    expect(() => parseSummaryContent(JSON.stringify(invalid))).toThrow();
  });

  it("hashes the exact reusable summary inputs deterministically", () => {
    const first = summaryInputHash(hashProject, "# README", ["src/", "package.json"]);
    expect(summaryInputHash(hashProject, "# README", ["src/", "package.json"])).toBe(first);
    expect(summaryInputHash(hashProject, "# Changed README", ["src/", "package.json"])).not.toBe(first);
    expect(summaryInputHash({ ...hashProject, stars: 43, forks: 10, starsGained: 100 }, "# README", ["src/", "package.json"])).toBe(first);
    expect(summaryInputHash({ ...hashProject, description: "A changed description" }, "# README", ["src/", "package.json"])).not.toBe(first);
  });

  it("rejects a section without Persian text", () => {
    const invalid = { ...valid, stack: { en: "Only English" } };
    expect(() => parseSummaryContent(JSON.stringify(invalid))).toThrow();
  });
});
