const FALLBACK = "/";

/**
 * Only same-origin, absolute-path redirects are accepted. This prevents
 * `next=//evil.example` and scheme-relative/protocol redirects from turning the
 * login form into an open redirect.
 */
export function safeReturnPath(value: string | string[] | undefined | null): string {
  const candidate = Array.isArray(value) ? value[0] : value;
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\") || /[\r\n]/.test(candidate)) {
    return FALLBACK;
  }
  try {
    const url = new URL(candidate, "https://gitipiti.invalid");
    if (url.origin !== "https://gitipiti.invalid") return FALLBACK;
    if (url.pathname === "/login") return FALLBACK;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return FALLBACK;
  }
}
