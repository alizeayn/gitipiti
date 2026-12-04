export type Citation = { path: string; line: number };

/**
 * Extract path:line references from model prose. This is intentionally a
 * conservative display aid; the agent prompt still requires real evidence.
 */
export function extractCitations(text: string): Citation[] {
  const found = new Map<string, Citation>();
  const regex = /(?:^|[\s(`"'])([\w./-]+\.[A-Za-z0-9]{1,10}):(\d{1,6})(?=$|[\s)`"',.;:])/g;
  for (const match of text.matchAll(regex)) {
    const key = `${match[1]}:${match[2]}`;
    if (!found.has(key)) found.set(key, { path: match[1], line: Number(match[2]) });
  }
  return Array.from(found.values()).slice(0, 40);
}
