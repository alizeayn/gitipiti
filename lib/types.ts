export type Locale = "en" | "fa";

export type LocalizedText = {
  en: string;
  fa: string;
};

export type SummarySections = {
  overview: LocalizedText;
  problem: LocalizedText;
  status: LocalizedText;
  traction: LocalizedText;
  stack: LocalizedText;
  architecture: LocalizedText;
  contribution: LocalizedText;
};

export type SummaryStatus =
  | "pending"
  | "queued"
  | "processing"
  | "ready"
  | "blocked"
  | "failed";

export type Project = {
  id: string;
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
  trendRank: number | null;
  starsGained: number | null;
  source: string;
  discoveredAt: string;
  updatedAt: string;
  summaryStatus: SummaryStatus;
  summaryModel: string | null;
  summarySections: SummarySections | null;
  summaryGeneratedAt: string | null;
  summaryError: string | null;
  feedback: "like" | "dislike" | null;
};

export type DiscoveryResult = {
  source: string;
  fetched: number;
  upserted: number;
  queued: number;
  errors: string[];
  durationMs: number;
};

export type LlmSettingsView = {
  maskedKey: string;
  keySource: "database" | "environment" | "missing";
  model: string;
  discoveryModel: string;
  agentModel: string;
  providerStatus: "healthy" | "degraded" | "blocked";
  providerMessage: string | null;
  lastValidatedAt: string | null;
};
