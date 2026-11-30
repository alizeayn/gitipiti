import { describe, expect, it } from "vitest";
import { hashPasswordForTest, verifyPassword } from "../lib/password";

describe("owner password verification", () => {
  it("accepts the correct password and rejects others", () => {
    const hash = hashPasswordForTest("correct horse battery staple");
    expect(verifyPassword("correct horse battery staple", hash)).toBe(true);
    expect(verifyPassword("wrong password", hash)).toBe(false);
  });

  it("fails closed when no hash is configured", () => {
    expect(verifyPassword("anything", undefined)).toBe(false);
  });
});
