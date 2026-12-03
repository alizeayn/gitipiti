import { describe, expect, it } from "vitest";
import { isSummaryOutdated, isSummaryReusable, needsInitialSummary } from "../lib/summary-meta";

describe("summary staleness", () => {
  it("marks a summary outdated only when a newer GitHub push exists", () => {
    expect(isSummaryOutdated({
      hasSummary: true,
      generatedAt: "2026-01-01T00:00:00Z",
      pushedAt: "2026-01-02T00:00:00Z",
    })).toBe(true);
  });

  it("uses the repository push captured at generation for version freshness", () => {
    expect(isSummaryOutdated({
      hasSummary: true,
      generatedAt: "2026-01-05T00:00:00Z",
      pushedAt: "2026-01-04T00:00:00Z",
      sourcePushedAt: "2026-01-03T00:00:00Z",
    })).toBe(true);
    expect(isSummaryOutdated({
      hasSummary: true,
      generatedAt: "2026-01-02T00:00:00Z",
      pushedAt: "2026-01-03T00:00:00Z",
      sourcePushedAt: "2026-01-03T00:00:00Z",
    })).toBe(false);
  });

  it("keeps a current summary fresh without automatically regenerating it", () => {
    expect(isSummaryOutdated({
      hasSummary: true,
      generatedAt: "2026-01-02T00:00:00Z",
      pushedAt: "2026-01-01T00:00:00Z",
    })).toBe(false);
  });

  it("only requests automatic generation for repositories without a summary", () => {
    expect(needsInitialSummary({ hasSummary: false, generatedAt: null })).toBe(true);
    expect(needsInitialSummary({ hasSummary: true, generatedAt: null })).toBe(true);
    expect(needsInitialSummary({ hasSummary: true, generatedAt: "2020-01-01T00:00:00Z" })).toBe(false);
  });

  it("reuses only current summaries from a compatible prompt/schema version", () => {
    const base = {
      hasSummary: true,
      generatedAt: "2026-01-03T00:00:00Z",
      pushedAt: "2026-01-02T00:00:00Z",
      sourcePushedAt: "2026-01-02T00:00:00Z",
      expectedPromptVersion: "prompt-v2",
      expectedSchemaVersion: "schema-v1",
    };
    expect(isSummaryReusable(base)).toBe(true);
    expect(isSummaryReusable({ ...base, promptVersion: "prompt-v1" })).toBe(false);
    expect(isSummaryReusable({ ...base, schemaVersion: "schema-v2" })).toBe(false);
    expect(isSummaryReusable({ ...base, pushedAt: "2026-01-04T00:00:00Z" })).toBe(false);
  });

  it("handles missing summaries and timestamps safely", () => {
    expect(isSummaryOutdated({ hasSummary: false, generatedAt: null, pushedAt: null })).toBe(false);
    expect(isSummaryOutdated({ hasSummary: true, generatedAt: null, pushedAt: "2026-01-01T00:00:00Z" })).toBe(false);
  });
});
