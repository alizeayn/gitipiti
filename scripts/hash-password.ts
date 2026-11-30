import { randomBytes, scryptSync } from "node:crypto";

const password = process.argv[2];
if (!password || password.length < 12) {
  console.error("Usage: pnpm tsx scripts/hash-password.ts 'a-long-password'");
  process.exit(1);
}
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
console.log(`scrypt:16384:8:1:${salt.toString("base64")}:${hash.toString("base64")}`);
