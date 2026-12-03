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
  | "partial"
  | "ready"
  | "blocked"
  | "failed";

export type RecommendationComponentScores = {
  affinity: number;
  exploration: number;
  quality: number;
  freshness: number;
  trending: number;
};

export type RecommendationInsight = {
  score: number;
  components: RecommendationComponentScores;
  reasons: string[];
  matches: string[];
  explorationSlot: boolean;
};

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
  githubSizeKb?: number | null;
  topics: string[];
  defaultBranch: string | null;
  pushedAt: string | null;
  githubCreatedAt: string | null;
  githubUpdatedAt: string | null;
  metadataCheckedAt: string | null;
  trendRank: number | null;
  starsGained: number | null;
  source: string;
  sources: string[];
  isManual: boolean;
  discoveredAt: string;
  lastDiscoveredAt: string | null;
  updatedAt: string;
  recommendationScore: number;
  recommendationReason: RecommendationInsight | null;
  recommendationUpdatedAt: string | null;
  summaryStatus: SummaryStatus;
  summaryModel: string | null;
  summarySections: SummarySections | null;
  summaryGeneratedAt: string | null;
  summaryRevision?: string | null;
  summarySourcePushedAt?: string | null;
  summaryInputHash?: string | null;
  summaryPromptVersion?: string | null;
  summarySchemaVersion?: string | null;
  summaryOutdated: boolean;
  summaryError: string | null;
  feedback: "like" | "dislike" | null;
  saved: boolean;
};

export type DiscoveryResult = {
  source: string;
  fetched: number;
  upserted: number;
  queued: number;
  errors: string[];
  durationMs: number;
};

export type DiscoveryRunView = {
  id: string;
  source: string;
  trigger: string;
  status: "queued" | "running" | "succeeded" | "partial" | "failed";
  fetched: number;
  upserted: number;
  added: number;
  refreshed: number;
  queued: number;
  deferred: number;
  limitCount: number;
  sources: Array<{ name: string; fetched: number; error?: string }>;
  errors: string[];
  startedAt: string;
  finishedAt: string | null;
};

export type SummaryGenerationMode = "manual" | "automatic";

export type LlmSettingsView = {
  maskedKey: string;
  keySource: "database" | "environment" | "missing";
  model: string;
  discoveryModel: string;
  agentModel: string;
  providerStatus: "healthy" | "degraded" | "blocked";
  providerMessage: string | null;
  lastValidatedAt: string | null;
  summaryMode: SummaryGenerationMode;
  monthlySummaryLimit: number;
  monthlySummaryUsed: number;
  monthlySummaryReserved: number;
  monthlySummaryTokens: number;
};
