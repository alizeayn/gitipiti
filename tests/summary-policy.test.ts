import { describe, expect, it } from "vitest";
import { currentSummaryPeriodStart, normalizeSummaryGenerationPolicy } from "../lib/summary-policy";

describe("summary generation policy", () => {
  it("defaults to manual generation with a bounded monthly task cap", () => {
    expect(normalizeSummaryGenerationPolicy(null)).toEqual({ mode: "manual", monthlySummaryLimit: 50 });
  });

  it("normalizes unknown modes and clamps the task limit", () => {
    expect(normalizeSummaryGenerationPolicy({ mode: "unexpected", monthlySummaryLimit: -5 })).toEqual({
      mode: "manual",
      monthlySummaryLimit: 0,
    });
    expect(normalizeSummaryGenerationPolicy({ mode: "automatic", monthlySummaryLimit: 9000 })).toEqual({
      mode: "automatic",
      monthlySummaryLimit: 5000,
    });
  });

  it("uses a UTC month boundary for usage accounting", () => {
    expect(currentSummaryPeriodStart(new Date("2026-12-03T23:59:00Z"))).toBe("2026-12-01");
    expect(currentSummaryPeriodStart(new Date("2027-01-01T00:01:00Z"))).toBe("2027-01-01");
  });
});
