import * as cheerio from "cheerio";

const GITHUB_API = "https://api.github.com";
const USER_AGENT = "gitipiti/0.1 (+https://github.com/alizeayn/gitipiti)";

export type DiscoverySource = "trending" | "explore" | "search" | "manual";

export type TrendingCandidate = {
  fullName: string;
  owner: string;
  name: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  starsGained: number | null;
  rank: number;
  source: DiscoverySource;
  period?: "daily" | "weekly" | "monthly";
  githubCreatedAt?: string | null;
  githubUpdatedAt?: string | null;
  pushedAt?: string | null;
};

export type RepoMetadata = {
  githubId: number;
  fullName: string;
  owner: string;
  name: string;
  htmlUrl: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  sizeKb: number;
  topics: string[];
  defaultBranch: string | null;
  pushedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  openIssues: number;
  license: string | null;
  archived: boolean;
  homepage: string | null;
};

function requestSignal(timeoutMs = 25_000): AbortSignal {
  return AbortSignal.timeout(timeoutMs);
}

function numberFrom(text: string): number {
  const cleaned = text.replace(/[^0-9]/g, "");
  return cleaned ? Number(cleaned) : 0;
}

function githubHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": USER_AGENT,
    "X-GitHub-Api-Version": process.env.GITHUB_API_VERSION || "2022-11-28",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return headers;
}

export function parseTrendingHtml(html: string): TrendingCandidate[] {
  const $ = cheerio.load(html);
  const candidates: TrendingCandidate[] = [];

  $("article.Box-row").each((index, element) => {
    const row = $(element);
    const href = row.find("h2 a").attr("href")?.trim();
    if (!href || !href.startsWith("/")) return;
    const fullName = href.replace(/^\//, "");
    const [owner, name] = fullName.split("/");
    if (!owner || !name) return;

    const text = row.text().replace(/\s+/g, " ").trim();
    const starsTodayMatch = text.match(/Built by\s+([\d,]+)\s+stars\s+(?:today|this week|this month)/i);
    const stars = numberFrom(row.find('a[href$="/stargazers"]').first().text());
    const forks = numberFrom(row.find('a[href$="/forks"]').first().text());
    const language = row.find('[itemprop="programmingLanguage"]').first().text().trim() || null;
    const description = row.find("p").first().text().trim() || null;

    candidates.push({
      fullName,
      owner,
      name,
      description,
      language,
      stars,
      forks,
      starsGained: starsTodayMatch ? numberFrom(starsTodayMatch[1]) : null,
      rank: index + 1,
      source: "trending",
    });
  });

  return candidates;
}

export async function fetchTrendingCandidates(period: "daily" | "weekly" | "monthly" = "daily"): Promise<TrendingCandidate[]> {
  const response = await fetch(`https://github.com/trending?since=${period}`, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    cache: "no-store",
    signal: requestSignal(20_000),
  });
  if (!response.ok) throw new Error(`GitHub Trending returned HTTP ${response.status}`);
  return parseTrendingHtml(await response.text()).map((candidate) => ({ ...candidate, period }));
}

export function parseExploreHtml(html: string): TrendingCandidate[] {
  const $ = cheerio.load(html);
  const candidates: TrendingCandidate[] = [];
  const seen = new Set<string>();

  $("nav[aria-label^='Repository menu:']").each((_index, element) => {
    const nav = $(element);
    const label = nav.attr("aria-label") ?? "";
    const fullName = label.replace(/^Repository menu:\s*/i, "").trim();
    const [owner, name] = fullName.split("/");
    if (!owner || !name || seen.has(fullName)) return;
    const article = nav.closest("article");
    const row = article.length ? article : nav.parent();
    const stars = numberFrom(row.find(`a[href="/${owner}/${name}/stargazers"]`).first().text());
    const forks = numberFrom(row.find(`a[href="/${owner}/${name}/forks"]`).first().text());
    seen.add(fullName);
    candidates.push({
      fullName,
      owner,
      name,
      description: row.find("p").first().text().trim() || null,
      language: row.find('[itemprop="programmingLanguage"]').first().text().trim() || null,
      stars,
      forks,
      starsGained: null,
      rank: candidates.length + 1,
      source: "explore",
      period: "daily",
    });
  });

  return candidates;
}

export async function fetchExploreCandidates(): Promise<TrendingCandidate[]> {
  const response = await fetch("https://github.com/explore", {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    cache: "no-store",
    signal: requestSignal(20_000),
  });
  if (!response.ok) throw new Error(`GitHub Explore returned HTTP ${response.status}`);
  return parseExploreHtml(await response.text());
}

export async function fetchSearchCandidates(query: string, options: {
  perPage?: number;
  page?: number;
  source?: DiscoverySource;
  sort?: "stars" | "updated" | "forks";
} = {}): Promise<TrendingCandidate[]> {
  const perPage = Math.min(Math.max(options.perPage ?? 50, 1), 100);
  const page = Math.max(options.page ?? 1, 1);
  const sort = options.sort ?? "stars";
  const url = `${GITHUB_API}/search/repositories?q=${encodeURIComponent(query)}&sort=${sort}&order=desc&per_page=${perPage}&page=${page}`;
  const response = await fetch(url, { headers: githubHeaders(), cache: "no-store", signal: requestSignal() });
  if (!response.ok) throw new Error(`GitHub Search returned HTTP ${response.status}`);
  const data = (await response.json()) as {
    items?: Array<{
      full_name: string;
      owner: { login: string };
      name: string;
      description: string | null;
      language: string | null;
      stargazers_count: number;
      forks_count: number;
      html_url?: string;
      created_at?: string | null;
      updated_at?: string | null;
      pushed_at?: string | null;
    }>;
  };
  return (data.items ?? []).map((item, index) => ({
    fullName: item.full_name,
    owner: item.owner.login,
    name: item.name,
    description: item.description,
    language: item.language,
    stars: item.stargazers_count,
    forks: item.forks_count,
    starsGained: null,
    rank: index + 1,
    source: options.source ?? "search",
    period: "daily",
    githubCreatedAt: item.created_at ?? null,
    githubUpdatedAt: item.updated_at ?? null,
    pushedAt: item.pushed_at ?? null,
  }));
}

export async function fetchSearchFallback(perPage = 50): Promise<TrendingCandidate[]> {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  return fetchSearchCandidates(`created:>=${since} stars:>=50 fork:false archived:false`, { perPage, sort: "updated" });
}

export async function fetchSearchFreshCandidates(perPage = 50): Promise<TrendingCandidate[]> {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  return fetchSearchCandidates(`pushed:>=${since} stars:>=100 fork:false archived:false`, { perPage, sort: "updated" });
}

export async function fetchSearchNewCandidates(perPage = 30): Promise<TrendingCandidate[]> {
  const since = new Date(Date.now() - 21 * 86_400_000).toISOString().slice(0, 10);
  return fetchSearchCandidates(`created:>=${since} fork:false archived:false stars:>=10`, { perPage, sort: "updated" });
}

export async function fetchRepoMetadata(fullName: string): Promise<RepoMetadata> {
  const response = await fetch(`${GITHUB_API}/repos/${fullName}`, {
    headers: githubHeaders(),
    cache: "no-store",
    signal: requestSignal(),
  });
  if (!response.ok) throw new Error(`GitHub metadata for ${fullName} returned HTTP ${response.status}`);
  const repo = (await response.json()) as {
    id: number;
    full_name: string;
    name: string;
    owner: { login: string };
    html_url: string;
    description: string | null;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    size?: number;
    topics?: string[];
    default_branch?: string;
    pushed_at?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
    open_issues_count?: number;
    license?: { spdx_id?: string | null } | null;
    archived?: boolean;
    homepage?: string | null;
  };
  return {
    githubId: repo.id,
    fullName: repo.full_name,
    owner: repo.owner.login,
    name: repo.name,
    htmlUrl: repo.html_url,
    description: repo.description,
    language: repo.language,
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    sizeKb: repo.size ?? 0,
    topics: repo.topics ?? [],
    defaultBranch: repo.default_branch ?? null,
    pushedAt: repo.pushed_at ?? null,
    createdAt: repo.created_at ?? null,
    updatedAt: repo.updated_at ?? null,
    openIssues: repo.open_issues_count ?? 0,
    license: repo.license?.spdx_id ?? null,
    archived: repo.archived ?? false,
    homepage: repo.homepage ?? null,
  };
}

export async function fetchGitHubRateLimit(): Promise<{ remaining: number; resetAt: number }> {
  const response = await fetch(`${GITHUB_API}/rate_limit`, {
    headers: githubHeaders(),
    cache: "no-store",
    signal: requestSignal(10_000),
  });
  if (!response.ok) throw new Error(`GitHub rate limit returned HTTP ${response.status}`);
  const data = (await response.json()) as { resources?: { core?: { remaining?: number; reset?: number } } };
  return {
    remaining: data.resources?.core?.remaining ?? 0,
    resetAt: (data.resources?.core?.reset ?? 0) * 1000,
  };
}

export async function fetchRepoHead(fullName: string, branch: string | null): Promise<string | null> {
  const ref = branch || "HEAD";
  const response = await fetch(`${GITHUB_API}/repos/${fullName}/commits/${encodeURIComponent(ref)}`, {
    headers: githubHeaders(),
    cache: "no-store",
    signal: requestSignal(15_000),
  });
  if (!response.ok) throw new Error(`GitHub head for ${fullName} returned HTTP ${response.status}`);
  const data = (await response.json()) as { sha?: string };
  return data.sha ?? null;
}

export async function fetchReadme(fullName: string): Promise<string | null> {
  const response = await fetch(`${GITHUB_API}/repos/${fullName}/readme`, {
    headers: {
      ...githubHeaders(),
      Accept: "application/vnd.github.raw+json",
    },
    cache: "no-store",
    signal: requestSignal(),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`GitHub README for ${fullName} returned HTTP ${response.status}`);
  const text = await response.text();
  return text.slice(0, 14_000);
}

export async function fetchTopLevelPaths(fullName: string): Promise<string[]> {
  const response = await fetch(`${GITHUB_API}/repos/${fullName}/contents`, {
    headers: githubHeaders(),
    cache: "no-store",
    signal: requestSignal(),
  });
  if (!response.ok) return [];
  const data = (await response.json()) as Array<{ name?: string; type?: string }>;
  if (!Array.isArray(data)) return [];
  return data
    .slice(0, 80)
    .map((item) => (item.type === "dir" ? `${item.name}/` : item.name))
    .filter((value): value is string => Boolean(value));
}

export type IssueContext = {
  number: number;
  title: string;
  state: string;
  author: string | null;
  labels: string[];
  body: string;
  comments: number;
  htmlUrl: string;
  createdAt: string | null;
  updatedAt: string | null;
};

export type PullRequestContext = {
  number: number;
  title: string;
  state: string;
  draft: boolean;
  merged: boolean;
  author: string | null;
  labels: string[];
  body: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  htmlUrl: string;
  createdAt: string | null;
  updatedAt: string | null;
  mergedAt: string | null;
  closedAt: string | null;
};

export async function fetchRepoIssues(fullName: string): Promise<IssueContext[]> {
  const collected: IssueContext[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const url = `${GITHUB_API}/repos/${fullName}/issues?state=all&per_page=100&sort=updated&page=${page}`;
    const response = await fetch(url, { headers: githubHeaders(), cache: "no-store", signal: requestSignal(30_000) });
    if (!response.ok) throw new Error(`GitHub issues returned HTTP ${response.status}`);
    const data = (await response.json()) as Array<{
      number: number;
      title: string;
      state: string;
      user?: { login?: string } | null;
      labels?: Array<{ name?: string }>;
      body?: string | null;
      comments?: number;
      html_url: string;
      created_at?: string | null;
      updated_at?: string | null;
      closed_at?: string | null;
      pull_request?: unknown;
    }>;
    for (const item of data) {
      if (item.pull_request) continue;
      collected.push({
        number: item.number,
        title: item.title,
        state: item.state,
        author: item.user?.login ?? null,
        labels: (item.labels ?? []).map((label) => label.name ?? "").filter(Boolean),
        body: (item.body ?? "").slice(0, 6000),
        comments: item.comments ?? 0,
        htmlUrl: item.html_url,
        createdAt: item.created_at ?? null,
        updatedAt: item.updated_at ?? null,
      });
    }
    if (data.length < 100) break;
  }
  return collected;
}

export async function fetchRepoPullRequests(fullName: string): Promise<PullRequestContext[]> {
  const collected: PullRequestContext[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const url = `${GITHUB_API}/repos/${fullName}/pulls?state=all&per_page=100&sort=updated&page=${page}`;
    const response = await fetch(url, { headers: githubHeaders(), cache: "no-store", signal: requestSignal(30_000) });
    if (!response.ok) throw new Error(`GitHub pull requests returned HTTP ${response.status}`);
    const data = (await response.json()) as Array<{
      number: number;
      title: string;
      state: string;
      draft?: boolean;
      merged_at?: string | null;
      closed_at?: string | null;
      user?: { login?: string } | null;
      labels?: Array<{ name?: string }>;
      body?: string | null;
      additions?: number;
      deletions?: number;
      changed_files?: number;
      html_url: string;
      created_at?: string | null;
      updated_at?: string | null;
    }>;
    collected.push(...data.map((item) => ({
      number: item.number,
      title: item.title,
      state: item.state,
      draft: item.draft ?? false,
      merged: Boolean(item.merged_at),
      author: item.user?.login ?? null,
      labels: (item.labels ?? []).map((label) => label.name ?? "").filter(Boolean),
      body: (item.body ?? "").slice(0, 6000),
      additions: item.additions ?? 0,
      deletions: item.deletions ?? 0,
      changedFiles: item.changed_files ?? 0,
      htmlUrl: item.html_url,
      createdAt: item.created_at ?? null,
      updatedAt: item.updated_at ?? null,
      mergedAt: item.merged_at ?? null,
      closedAt: item.closed_at ?? null,
    })));
    if (data.length < 100) break;
  }
  return collected;
}

export async function fetchRepoReleases(fullName: string): Promise<Array<{
  tag: string;
  name: string;
  prerelease: boolean;
  publishedAt: string | null;
  body: string;
  htmlUrl: string;
}>> {
  const response = await fetch(`${GITHUB_API}/repos/${fullName}/releases?per_page=10`, {
    headers: githubHeaders(),
    cache: "no-store",
    signal: requestSignal(),
  });
  if (!response.ok) throw new Error(`GitHub releases returned HTTP ${response.status}`);
  const data = (await response.json()) as Array<{
    tag_name?: string;
    name?: string | null;
    prerelease?: boolean;
    published_at?: string | null;
    body?: string | null;
    html_url?: string;
  }>;
  return data.map((item) => ({
    tag: item.tag_name ?? "",
    name: item.name ?? item.tag_name ?? "",
    prerelease: item.prerelease ?? false,
    publishedAt: item.published_at ?? null,
    body: (item.body ?? "").slice(0, 3000),
    htmlUrl: item.html_url ?? "",
  }));
}

export async function fetchRepoCommits(fullName: string): Promise<Array<{
  sha: string;
  message: string;
  author: string | null;
  date: string | null;
  htmlUrl: string;
}>> {
  const response = await fetch(`${GITHUB_API}/repos/${fullName}/commits?per_page=20`, {
    headers: githubHeaders(),
    cache: "no-store",
    signal: requestSignal(),
  });
  if (!response.ok) throw new Error(`GitHub commits returned HTTP ${response.status}`);
  const data = (await response.json()) as Array<{
    sha?: string;
    commit?: { message?: string; author?: { name?: string; date?: string } | null };
    author?: { login?: string } | null;
    html_url?: string;
  }>;
  return data.map((item) => ({
    sha: (item.sha ?? "").slice(0, 12),
    message: (item.commit?.message ?? "").split("\n")[0].slice(0, 300),
    author: item.author?.login ?? item.commit?.author?.name ?? null,
    date: item.commit?.author?.date ?? null,
    htmlUrl: item.html_url ?? "",
  }));
}
