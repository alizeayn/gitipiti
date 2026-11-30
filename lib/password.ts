import { scryptSync, timingSafeEqual } from "node:crypto";

function parsePasswordHash(value: string) {
  const [scheme, n, r, p, salt, hash] = value.split(":");
  if (scheme !== "scrypt" || !n || !r || !p || !salt || !hash) return null;
  return {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    salt: Buffer.from(salt, "base64"),
    hash: Buffer.from(hash, "base64"),
  };
}

export function verifyPassword(password: string, configured = process.env.AUTH_PASSWORD_HASH): boolean {
  if (!configured) return false;
  const parsed = parsePasswordHash(configured);
  if (!parsed) return false;
  const candidate = scryptSync(password, parsed.salt, parsed.hash.length, {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
  });
  return candidate.length === parsed.hash.length && timingSafeEqual(candidate, parsed.hash);
}

export function hashPasswordForTest(password: string): string {
  const salt = Buffer.from("test-salt-16-byte", "utf8");
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt:16384:8:1:${salt.toString("base64")}:${hash.toString("base64")}`;
}
