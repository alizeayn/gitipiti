import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { SignJWT, jwtVerify } from "jose";

const COOKIE_NAME = "gitipiti_session";
const SESSION_DAYS = 7;

function getSecret(): Uint8Array {
  const secret = process.env.AUTH_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SESSION_SECRET must be set to a long random value");
  }
  return new TextEncoder().encode(secret);
}

export { verifyPassword } from "./password";

export async function createSessionToken(): Promise<string> {
  return new SignJWT({ sub: "owner", role: "owner" })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(getSecret());
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      algorithms: ["HS256"],
    });
    return payload.sub === "owner";
  } catch {
    return false;
  }
}

export function sessionCookieOptions() {
  const secure = process.env.APP_ENV === "production" || process.env.NODE_ENV === "production";
  return {
    name: COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}

export async function getSessionFromCookies(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(COOKIE_NAME)?.value);
}

export async function isAuthenticated(request: NextRequest): Promise<boolean> {
  return verifySessionToken(request.cookies.get(COOKIE_NAME)?.value);
}

export async function requirePageAuth(): Promise<void> {
  if (!(await getSessionFromCookies())) redirect("/login");
}

export async function requireApiAuth(request: NextRequest): Promise<NextResponse | null> {
  if (await isAuthenticated(request)) return null;
  return NextResponse.json(
    { error: { code: "unauthorized", message: "Authentication required" } },
    { status: 401 },
  );
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  const current = loginAttempts.get(key);
  if (!current || current.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 15 * 60_000 });
    return { allowed: true, retryAfter: 0 };
  }
  current.count += 1;
  if (current.count > 8) {
    return { allowed: false, retryAfter: Math.ceil((current.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfter: 0 };
}

export function clearLoginRateLimit(key: string) {
  loginAttempts.delete(key);
}

export { COOKIE_NAME };
