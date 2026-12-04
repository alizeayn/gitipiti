import { describe, expect, it } from "vitest";
import { summarySetupReason } from "../lib/summary-readiness";

describe("summary setup preflight", () => {
  it("requires an API key first", () => {
    expect(summarySetupReason({ keySource: "missing", providerStatus: "blocked", summaryModel: "unknown" })).toBe("missing_key");
  });

  it("rejects a blocked provider and unsupported model", () => {
    expect(summarySetupReason({ keySource: "database", providerStatus: "blocked", summaryModel: "mimo-v2.6-flash" })).toBe("provider");
    expect(summarySetupReason({ keySource: "database", providerStatus: "healthy", summaryModel: "unknown-model" })).toBe("model");
  });

  it("accepts healthy or degraded providers with a supported model", () => {
    expect(summarySetupReason({ keySource: "environment", providerStatus: "healthy", summaryModel: "mimo-v2.6-flash" })).toBeNull();
    expect(summarySetupReason({ keySource: "database", providerStatus: "degraded", summaryModel: "mimo-v2.6-flash" })).toBeNull();
  });
});
