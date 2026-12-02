import { describe, expect, it } from "vitest";
import { discoveryConfig, mapWithConcurrency, pickDiscoveryTopics } from "../lib/discovery-config";

describe("discovery config", () => {
  it("defaults to a bounded, scale-ready pipeline", () => {
    const config = discoveryConfig({});
    expect(config.candidateLimit).toBeGreaterThanOrEqual(100);
    expect(config.candidateLimit).toBeLessThanOrEqual(400);
    expect(config.metadataConcurrency).toBeGreaterThan(1);
    expect(config.summaryBudget).toBeGreaterThan(0);
  });

  it("clamps unsafe environment values", () => {
    const config = discoveryConfig({
      DISCOVERY_CANDIDATE_LIMIT: "9999",
      DISCOVERY_METADATA_CONCURRENCY: "0",
      DISCOVERY_SUMMARY_BUDGET: "999",
      DISCOVERY_MAX_PENDING_SUMMARIES: "1",
      DISCOVERY_METADATA_REFRESH_LIMIT: "999",
    });
    expect(config.candidateLimit).toBe(400);
    expect(config.metadataConcurrency).toBe(1);
    expect(config.summaryBudget).toBe(100);
    expect(config.maxPendingSummaries).toBe(10);
    expect(config.metadataRefreshLimit).toBe(200);
  });

  it("rotates topics so repeated runs see new sources", () => {
    const pool = ["a", "b", "c", "d", "e"];
    expect(pickDiscoveryTopics(pool, 2, 1)).toEqual(["a", "b"]);
    expect(pickDiscoveryTopics(pool, 2, 2)).toEqual(["c", "d"]);
    expect(pickDiscoveryTopics(pool, 2, 3)).toEqual(["e", "a"]);
  });

  it("runs metadata work with bounded concurrency and preserves order", async () => {
    let active = 0;
    let peak = 0;
    const result = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, value === 1 ? 15 : 5));
      active -= 1;
      return value * 2;
    });
    expect(peak).toBeLessThanOrEqual(2);
    expect(result).toEqual([2, 4, 6, 8, 10]);
  });
});
