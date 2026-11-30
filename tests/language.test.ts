import { describe, expect, it } from "vitest";
import { detectLanguage } from "../lib/language";

describe("message language detection", () => {
  it("detects Persian and English content", () => {
    expect(detectLanguage("این یک پیام فارسی است")).toBe("fa");
    expect(detectLanguage("This is an English message")).toBe("en");
  });

  it("uses the fallback for empty or numeric-only content", () => {
    expect(detectLanguage("12345", "fa")).toBe("fa");
    expect(detectLanguage("", "en")).toBe("en");
  });

  it("handles mixed technical Persian text", () => {
    expect(detectLanguage("این پروژه از React و TypeScript استفاده می‌کند")).toBe("fa");
  });
});
