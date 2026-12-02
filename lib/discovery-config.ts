export type DiscoveryConfig = {
  candidateLimit: number;
  metadataConcurrency: number;
  summaryBudget: number;
  maxPendingSummaries: number;
  metadataRefreshLimit: number;
  searchTopics: number;
  searchPerPage: number;
  searchPages: number;
  topics: string[];
  minIntervalSeconds: number;
};

export const DEFAULT_DISCOVERY_TOPICS = [
  "artificial-intelligence",
  "developer-tools",
  "cli",
  "typescript",
  "python",
  "rust",
  "golang",
  "security",
  "data-engineering",
  "machine-learning",
  "web-development",
  "devops",
  "mobile",
  "open-source",
  "automation",
  "database",
];

function integer(value: string | undefined, fallback: number, min: number, max: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function topicList(value: string | undefined): string[] {
  const custom = value?.split(",").map((topic) => topic.trim()).filter(Boolean) ?? [];
  return custom.length ? custom : DEFAULT_DISCOVERY_TOPICS;
}

export function discoveryConfig(env: Record<string, string | undefined> = process.env): DiscoveryConfig {
  return {
    candidateLimit: integer(env.DISCOVERY_CANDIDATE_LIMIT, 120, 12, 400),
    metadataConcurrency: integer(env.DISCOVERY_METADATA_CONCURRENCY, 4, 1, 8),
    summaryBudget: integer(env.DISCOVERY_SUMMARY_BUDGET, 20, 0, 100),
    maxPendingSummaries: integer(env.DISCOVERY_MAX_PENDING_SUMMARIES, 120, 10, 500),
    metadataRefreshLimit: integer(env.DISCOVERY_METADATA_REFRESH_LIMIT, 40, 0, 200),
    searchTopics: integer(env.DISCOVERY_SEARCH_TOPICS, 4, 0, 10),
    searchPerPage: integer(env.DISCOVERY_SEARCH_PER_PAGE, 50, 10, 100),
    searchPages: integer(env.DISCOVERY_SEARCH_PAGES, 1, 1, 3),
    topics: topicList(env.DISCOVERY_TOPICS),
    minIntervalSeconds: integer(env.DISCOVERY_MIN_INTERVAL_SECONDS, 20, 0, 3600),
  };
}

export function pickDiscoveryTopics(pool: string[], count: number, seed: number): string[] {
  if (!pool.length || count <= 0) return [];
  const start = ((Math.max(seed, 1) - 1) * count) % pool.length;
  return Array.from({ length: Math.min(count, pool.length) }, (_, index) => pool[(start + index) % pool.length]);
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  async function run() {
    while (true) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(concurrency, 1), items.length) }, () => run()));
  return results;
}
