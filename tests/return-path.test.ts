import { describe, expect, it } from "vitest";
import { safeReturnPath } from "../lib/return-path";

describe("safe post-login return path", () => {
  it("keeps same-origin project paths and their query strings", () => {
    expect(safeReturnPath("/project/abc?tab=summary")).toBe("/project/abc?tab=summary");
  });

  it("rejects external, scheme-relative, and backslash redirects", () => {
    expect(safeReturnPath("https://evil.example")).toBe("/");
    expect(safeReturnPath("//evil.example/project")).toBe("/");
    expect(safeReturnPath("/\\evil.example")).toBe("/");
    expect(safeReturnPath("/\r\nLocation: https://evil.example")).toBe("/");
  });

  it("avoids a login redirect loop and handles missing values", () => {
    expect(safeReturnPath("/login?next=/project/x")).toBe("/");
    expect(safeReturnPath(undefined)).toBe("/");
    expect(safeReturnPath(["/project/first", "/project/second"])).toBe("/project/first");
  });
});
