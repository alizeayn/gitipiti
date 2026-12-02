import { describe, expect, it } from "vitest";
import { isSummaryOutdated, needsInitialSummary } from "../lib/summary-meta";

describe("summary staleness", () => {
  it("marks a summary outdated only when a newer GitHub push exists", () => {
    expect(isSummaryOutdated({
      hasSummary: true,
      generatedAt: "2026-01-01T00:00:00Z",
      pushedAt: "2026-01-02T00:00:00Z",
    })).toBe(true);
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

  it("handles missing summaries and timestamps safely", () => {
    expect(isSummaryOutdated({ hasSummary: false, generatedAt: null, pushedAt: null })).toBe(false);
    expect(isSummaryOutdated({ hasSummary: true, generatedAt: null, pushedAt: "2026-01-01T00:00:00Z" })).toBe(false);
  });
});
