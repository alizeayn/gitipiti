import { describe, expect, it } from "vitest";
import {
  encodeProjectCursor,
  isProjectCursorValid,
  toPublicProjectPreview,
  type PublicProjectPreviewRow,
} from "../lib/projects";

const id = "d9428888-122b-4c79-8f66-324e9f4f3cb3";

const row: PublicProjectPreviewRow = {
  id,
  full_name: "acme/preview",
  owner: "acme",
  name: "preview",
  html_url: "https://github.com/acme/preview",
  description: "A public repository preview",
  language: "TypeScript",
  stars: 420,
  forks: 31,
  topics: ["developer-tools", "github"],
  pushed_at: "2026-12-01T10:00:00.000Z",
  github_created_at: "2025-01-01T00:00:00.000Z",
  github_updated_at: "2026-12-01T10:05:00.000Z",
  discovered_at: "2026-12-02T00:00:00.000Z",
  trend_rank: 4,
  stars_gained: 12,
  source: "trending",
  sources: ["trending", "explore"],
};

describe("public repository previews", () => {
  it("returns only repository preview fields, never summary or owner state", () => {
    const sourceRow = {
      ...row,
      summary_sections: { overview: "private summary text" },
      summary_model: "private-model-field",
      feedback: "like",
      saved: true,
      summary_error: "private error",
    } as PublicProjectPreviewRow & Record<string, unknown>;

    const preview = toPublicProjectPreview(sourceRow);
    expect(preview).toEqual({
      id,
      fullName: "acme/preview",
      owner: "acme",
      name: "preview",
      htmlUrl: "https://github.com/acme/preview",
      description: "A public repository preview",
      language: "TypeScript",
      stars: 420,
      forks: 31,
      topics: ["developer-tools", "github"],
      pushedAt: "2026-12-01T10:00:00.000Z",
      githubCreatedAt: "2025-01-01T00:00:00.000Z",
      discoveredAt: "2026-12-02T00:00:00.000Z",
      trendRank: 4,
      starsGained: 12,
      source: "trending",
      sources: ["trending", "explore"],
    });
    expect(preview).not.toHaveProperty("summarySections");
    expect(preview).not.toHaveProperty("feedback");
    expect(preview).not.toHaveProperty("saved");
  });

  it("accepts only well-formed cursors bound to their sort order", () => {
    const cursor = encodeProjectCursor({
      sort: "recent",
      primary: "2026-12-01T10:00:00.000Z",
      id,
    });
    expect(isProjectCursorValid(cursor, "recent")).toBe(true);
    expect(isProjectCursorValid(cursor, "new")).toBe(false);
    expect(isProjectCursorValid("not-a-cursor", "recent")).toBe(false);
  });
});
