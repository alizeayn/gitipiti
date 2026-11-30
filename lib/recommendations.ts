import type { Project, RecommendationInsight } from "./types";

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "you", "are",
  "was", "were", "have", "has", "had", "into", "using", "used", "use", "its",
  "their", "they", "will", "can", "not", "but", "all", "any", "one", "also",
  "more", "than", "when", "what", "how", "why", "who", "which", "while", "via",
  "over", "under", "about", "after", "before", "between", "through", "out",
]);

export type RecommendationProject = Pick<
  Project,
  | "id"
  | "language"
  | "topics"
  | "description"
  | "summarySections"
  | "stars"
  | "forks"
  | "starsGained"
  | "source"
  | "sources"
  | "discoveredAt"
  | "pushedAt"
  | "feedback"
>;

export type InterestSignal = {
  key: string;
  label: string;
  weight: number;
};

export type InterestProfile = {
  feedbackCount: number;
  likedCount: number;
  dislikedCount: number;
  weights: Map<string, number>;
  positive: Map<string, number>;
  negative: Map<string, number>;
  likedLanguages: Set<string>;
  likedTopics: Set<string>;
  dislikedLanguages: Set<string>;
  topSignals: InterestSignal[];
};

export type ScoredProject = {
  project: RecommendationProject;
  insight: RecommendationInsight;
};

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#._/-]+/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[._/-]+|[._/-]+$/g, ""))
    .filter((word) => word.length >= 3 && word.length <= 32 && !STOPWORDS.has(word));
}

function summaryText(project: RecommendationProject): string {
  const summary = project.summarySections;
  if (!summary) return "";
  return [summary.overview?.en, summary.problem?.en, summary.stack?.en, summary.architecture?.en, summary.contribution?.en]
    .filter(Boolean)
    .join(" ");
}

export function projectFeatures(project: RecommendationProject): Map<string, number> {
  const features = new Map<string, number>();
  const add = (key: string, weight: number) => {
    features.set(key, Math.max(features.get(key) ?? 0, weight));
  };
  if (project.language) add(`language:${project.language.toLowerCase()}`, 2.4);
  for (const topic of project.topics.slice(0, 12)) add(`topic:${topic.toLowerCase()}`, 1.8);
  for (const word of words(project.description ?? "").slice(0, 32)) add(`word:${word}`, 1);
  for (const word of words(summaryText(project)).slice(0, 80)) add(`word:${word}`, 0.75);
  for (const source of project.sources?.length ? project.sources : [project.source]) add(`source:${source}`, 0.35);
  return features;
}

const LANGUAGE_LABELS: Record<string, string> = {
  typescript: "TypeScript",
  javascript: "JavaScript",
  python: "Python",
  golang: "Go",
  go: "Go",
  csharp: "C#",
  cpp: "C++",
  postgresql: "PostgreSQL",
};

function featureLabel(key: string): string {
  const [kind, ...rest] = key.split(":");
  const value = rest.join(":");
  if (kind === "language") return LANGUAGE_LABELS[value] ?? value.replace(/\b\w/g, (letter) => letter.toUpperCase());
  if (kind === "topic") return value.replace(/[-_]/g, " ");
  if (kind === "source") return value === "manual" ? "manually added" : `${value} discovery`;
  return value;
}

function ageWeight(date: string | null | undefined): number {
  if (!date) return 0.65;
  const days = Math.max(0, (Date.now() - new Date(date).getTime()) / 86_400_000);
  return clamp(0.5 + 0.5 * Math.exp(-days / 90), 0.5, 1);
}

export function buildInterestProfile(projects: RecommendationProject[]): InterestProfile {
  const weights = new Map<string, number>();
  const positive = new Map<string, number>();
  const negative = new Map<string, number>();
  const likedLanguages = new Set<string>();
  const likedTopics = new Set<string>();
  const dislikedLanguages = new Set<string>();
  let likedCount = 0;
  let dislikedCount = 0;

  for (const project of projects) {
    if (!project.feedback) continue;
    const sign = project.feedback === "like" ? 1 : -1;
    if (sign > 0) likedCount += 1;
    else dislikedCount += 1;
    if (project.language) {
      if (sign > 0) likedLanguages.add(project.language.toLowerCase());
      else dislikedLanguages.add(project.language.toLowerCase());
    }
    if (sign > 0) for (const topic of project.topics.slice(0, 12)) likedTopics.add(topic.toLowerCase());
    const recency = ageWeight(project.discoveredAt);
    for (const [key, value] of projectFeatures(project)) {
      const contribution = sign * recency * value;
      weights.set(key, (weights.get(key) ?? 0) + contribution);
      const target = sign > 0 ? positive : negative;
      target.set(key, (target.get(key) ?? 0) + Math.abs(contribution));
    }
  }

  const topSignals = [...weights.entries()]
    .filter(([, weight]) => weight > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([key, weight]) => ({ key, label: featureLabel(key), weight }));

  return {
    feedbackCount: likedCount + dislikedCount,
    likedCount,
    dislikedCount,
    weights,
    positive,
    negative,
    likedLanguages,
    likedTopics,
    dislikedLanguages,
    topSignals,
  };
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [key, value] of a) {
    normA += value * value;
    const other = b.get(key);
    if (other) dot += value * other;
  }
  for (const value of b.values()) normB += value * value;
  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function familiarity(project: Map<string, number>, profile: InterestProfile): number {
  let total = 0;
  let familiar = 0;
  for (const [key, value] of project) {
    total += value;
    if ((profile.positive.get(key) ?? 0) > 0) familiar += value;
  }
  return total ? familiar / total : 0;
}

function dayAge(date: string | null | undefined): number {
  if (!date) return 180;
  return Math.max(0, (Date.now() - new Date(date).getTime()) / 86_400_000);
}

export function scoreProject(project: RecommendationProject, profile: InterestProfile): RecommendationInsight {
  const features = projectFeatures(project);
  const similarity = cosine(features, profile.weights);
  const affinity = clamp(similarity);
  const negative = clamp(-similarity);
  const featureNovelty = profile.feedbackCount ? 1 - familiarity(features, profile) : 0.5;
  const languageKnown = project.language ? profile.likedLanguages.has(project.language.toLowerCase()) : true;
  const topicKnown = project.topics.some((topic) => profile.likedTopics.has(topic.toLowerCase()));
  const languageNovelty = profile.likedCount && project.language && !languageKnown ? 1 : 0;
  const topicNovelty = profile.likedTopics.size && project.topics.length && !topicKnown ? 1 : 0;
  const exploration = clamp(0.6 * featureNovelty + 0.25 * languageNovelty + 0.15 * topicNovelty);
  const quality = clamp(Math.log10(Math.max(project.stars, 0) + 1) / 5.5);
  const freshness = clamp(1 - dayAge(project.pushedAt ?? project.discoveredAt) / 180);
  const trending = clamp((project.starsGained ?? 0) / 300) * 0.7 + (project.source === "trending" ? 0.3 : 0);

  const components = { affinity, exploration, quality, freshness, trending };
  const score = clamp(
    0.46 * affinity +
      0.24 * exploration +
      0.12 * quality +
      0.10 * freshness +
      0.08 * trending -
      0.22 * negative,
  ) * 100;

  const matches = profile.topSignals
    .filter((signal) => (features.get(signal.key) ?? 0) > 0)
    .slice(0, 3)
    .map((signal) => signal.label);
  const reasons: string[] = [];
  if (matches.length) reasons.push(`Matches your interest in ${matches.slice(0, 2).join(" and ")}`);
  if (profile.feedbackCount && languageNovelty) {
    reasons.push(project.language ? `A step outside your usual ${project.language} picks` : "A step outside your usual stack");
  } else if (profile.feedbackCount && topicNovelty) {
    reasons.push("A new topic you have not explored yet");
  }
  if (trending > 0.45) reasons.push("Gaining attention on GitHub now");
  else if (freshness > 0.75) reasons.push("Recently active");
  if (quality > 0.75) reasons.push("Established repository with strong traction");
  if (!profile.feedbackCount) reasons.push("A fresh discovery to start learning your taste");
  if (!reasons.length) reasons.push("Recommended to broaden your discovery feed");

  return {
    score: Math.round(score * 10) / 10,
    components,
    reasons: reasons.slice(0, 3),
    matches,
    explorationSlot: Boolean(profile.feedbackCount && (languageNovelty || topicNovelty || featureNovelty > 0.8)),
  };
}

export function balancedRank<T extends ScoredProject>(scored: T[], explorationShare = 0.25): T[] {
  const familiar = scored.filter((item) => !item.insight.explorationSlot);
  const exploratory = scored.filter((item) => item.insight.explorationSlot);
  if (!familiar.length || !exploratory.length) return scored;
  const interval = Math.max(2, Math.round(1 / Math.max(explorationShare, 0.01)));
  const result: T[] = [];
  let familiarIndex = 0;
  let exploratoryIndex = 0;
  while (result.length < scored.length) {
    const useExploratory = (result.length + 1) % interval === 0 || familiarIndex >= familiar.length;
    const next = useExploratory
      ? exploratory[exploratoryIndex++] ?? familiar[familiarIndex++]
      : familiar[familiarIndex++] ?? exploratory[exploratoryIndex++];
    if (next) result.push(next);
  }
  return result;
}

export function rankProjects(projects: RecommendationProject[]): ScoredProject[] {
  const profile = buildInterestProfile(projects);
  const scored = projects
    .map((project) => ({ project, insight: scoreProject(project, profile) }))
    .sort((a, b) => b.insight.score - a.insight.score || b.project.stars - a.project.stars);
  return balancedRank(scored);
}

export function applyRecommendation(
  project: Project,
  profile: InterestProfile,
): Project {
  const insight = scoreProject(project, profile);
  return {
    ...project,
    recommendationScore: insight.score,
    recommendationReason: insight,
    recommendationUpdatedAt: new Date().toISOString(),
  };
}
