import { describe, expect, it } from "vitest";
import { parseSummaryContent } from "../lib/summary";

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

  it("rejects a section without Persian text", () => {
    const invalid = { ...valid, stack: { en: "Only English" } };
    expect(() => parseSummaryContent(JSON.stringify(invalid))).toThrow();
  });
});
