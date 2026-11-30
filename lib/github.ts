import * as cheerio from "cheerio";

const GITHUB_API = "https://api.github.com";
const USER_AGENT = "gitipiti/0.1 (+https://github.com/alizeayn/gitipiti)";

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
  source: "trending" | "search";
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
  topics: string[];
  defaultBranch: string | null;
  pushedAt: string | null;
  createdAt: string | null;
  openIssues: number;
  license: string | null;
  archived: boolean;
  homepage: string | null;
};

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
    const starsTodayMatch = text.match(/Built by\s+([\d,]+)\s+stars today/i);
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

export async function fetchTrendingCandidates(): Promise<TrendingCandidate[]> {
  const response = await fetch("https://github.com/trending?since=daily", {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`GitHub Trending returned HTTP ${response.status}`);
  return parseTrendingHtml(await response.text());
}

export async function fetchSearchFallback(): Promise<TrendingCandidate[]> {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const url = `${GITHUB_API}/search/repositories?q=created:>=${since}+stars:>=50&sort=stars&order=desc&per_page=12`;
  const response = await fetch(url, { headers: githubHeaders(), cache: "no-store" });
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
    source: "search" as const,
  }));
}

export async function fetchRepoMetadata(fullName: string): Promise<RepoMetadata> {
  const response = await fetch(`${GITHUB_API}/repos/${fullName}`, {
    headers: githubHeaders(),
    cache: "no-store",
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
    topics?: string[];
    default_branch?: string;
    pushed_at?: string | null;
    created_at?: string | null;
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
    topics: repo.topics ?? [],
    defaultBranch: repo.default_branch ?? null,
    pushedAt: repo.pushed_at ?? null,
    createdAt: repo.created_at ?? null,
    openIssues: repo.open_issues_count ?? 0,
    license: repo.license?.spdx_id ?? null,
    archived: repo.archived ?? false,
    homepage: repo.homepage ?? null,
  };
}

export async function fetchReadme(fullName: string): Promise<string | null> {
  const response = await fetch(`${GITHUB_API}/repos/${fullName}/readme`, {
    headers: {
      ...githubHeaders(),
      Accept: "application/vnd.github.raw+json",
    },
    cache: "no-store",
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
  });
  if (!response.ok) return [];
  const data = (await response.json()) as Array<{ name?: string; type?: string }>;
  if (!Array.isArray(data)) return [];
  return data
    .slice(0, 80)
    .map((item) => (item.type === "dir" ? `${item.name}/` : item.name))
    .filter((value): value is string => Boolean(value));
}
