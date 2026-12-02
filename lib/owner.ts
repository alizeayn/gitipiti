/**
 * The demo is single-owner. This is the one place that maps the current
 * authenticated owner to the owner-scoped preference namespace. When
 * multi-user auth lands, only this function needs to read the session user.
 */
export function currentOwnerKey(): string {
  return process.env.OWNER_KEY || "owner";
}
