import { NextResponse, type NextRequest } from "next/server";
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  createSessionToken,
  sessionCookieOptions,
  verifyPassword,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  const limit = checkLoginRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: { code: "rate_limited", message: "Too many attempts" } },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  let password = "";
  try {
    const body = (await request.json()) as { password?: string };
    password = body.password ?? "";
  } catch {
    return NextResponse.json({ error: { code: "bad_request" } }, { status: 400 });
  }

  if (!password || !verifyPassword(password)) {
    return NextResponse.json(
      { error: { code: "invalid_credentials", message: "Invalid password" } },
      { status: 401 },
    );
  }

  clearLoginRateLimit(ip);
  const token = await createSessionToken();
  const response = NextResponse.json({ ok: true });
  response.cookies.set({ ...sessionCookieOptions(), value: token });
  return response;
}
