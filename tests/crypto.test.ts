import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { decryptSecret, encryptSecret, maskSecret } from "../lib/crypto";

const original = process.env.LLM_CREDENTIAL_ENCRYPTION_KEY;

beforeEach(() => {
  process.env.LLM_CREDENTIAL_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

afterEach(() => {
  process.env.LLM_CREDENTIAL_ENCRYPTION_KEY = original;
});

describe("credential encryption", () => {
  it("round-trips a secret and masks it", () => {
    const secret = "oc_sk_test_1234567890";
    const encrypted = encryptSecret(secret);
    expect(encrypted.ciphertext).not.toContain(secret);
    expect(decryptSecret(encrypted)).toBe(secret);
    expect(maskSecret(secret)).toBe("••••••••7890");
  });

  it("rejects tampered ciphertext", () => {
    const encrypted = encryptSecret("top-secret");
    const tampered = { ...encrypted, ciphertext: Buffer.from("tampered").toString("base64") };
    expect(() => decryptSecret(tampered)).toThrow();
  });

  it("rejects a wrong-sized master key", () => {
    process.env.LLM_CREDENTIAL_ENCRYPTION_KEY = Buffer.from("short").toString("base64");
    expect(() => encryptSecret("x")).toThrow(/32 bytes/);
  });
});
