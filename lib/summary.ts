import { z } from "zod";
import type { Project, SummarySections } from "./types";
import { openCodeChat, LlmError } from "./llm";

const localizedSchema = z.object({
  en: z.string().min(1).max(4000),
  fa: z.string().min(1).max(4000),
});

const summarySchema = z.object({
  overview: localizedSchema,
  problem: localizedSchema,
  status: localizedSchema,
  traction: localizedSchema,
  stack: localizedSchema,
  architecture: localizedSchema,
  contribution: localizedSchema,
});

const SYSTEM_PROMPT = `You are a careful open-source repository analyst.
You produce concise, evidence-based project profiles for a personal GitHub discovery tool.
Use only the supplied repository metadata, README, and top-level file list.
Do not invent maintainers, funding, roadmap, architecture, or private information.
If the README does not support a claim, say that the evidence is limited.
Keep code identifiers, library names, commands, URLs, and versions in English.
Write natural English and natural Persian. Do not use bidi control characters.
Return only a JSON object with exactly these keys:
overview, problem, status, traction, stack, architecture, contribution.
Each key must be an object with "en" and "fa" string values.
Each value should be 2-5 sentences.`;

export function parseSummaryContent(text: string): SummarySections {
  return summarySchema.parse(parseJson(text));
}

function parseJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new LlmError("invalid_response", "The model did not return valid JSON");
  }
}

function buildPrompt(project: Project, readme: string | null, paths: string[]) {
  const metadata = {
    full_name: project.fullName,
    url: project.htmlUrl,
    description: project.description,
    language: project.language,
    stars: project.stars,
    forks: project.forks,
    topics: project.topics,
    pushed_at: project.pushedAt,
    source: project.source,
    trend_rank: project.trendRank,
    stars_gained_today: project.starsGained,
  };
  return `Repository metadata:
${JSON.stringify(metadata, null, 2)}

Top-level files/directories:
${paths.length ? paths.join(", ") : "(not available)"}

README excerpt:
${readme ? readme.slice(0, 11_000) : "(README unavailable)"}

Produce the JSON profile now. The Persian text must be fluent Persian, not a word-for-word translation.`;
}

export async function generateSummary(options: {
  project: Project;
  readme: string | null;
  paths: string[];
  model: string;
}): Promise<SummarySections> {
  const messages = [
    { role: "system" as const, content: SYSTEM_PROMPT },
    { role: "user" as const, content: buildPrompt(options.project, options.readme, options.paths) },
  ];

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const content = await openCodeChat({
      model: options.model,
      messages:
        attempt === 0
          ? messages
          : [
              ...messages,
              {
                role: "user" as const,
                content: `Your previous response was invalid: ${String(lastError)}. Return only the required JSON object.`,
              },
            ],
      maxTokens: 4200,
      temperature: 0.2,
      json: true,
      purpose: "summary",
      projectId: options.project.id,
    });
    try {
      return parseSummaryContent(content);
    } catch (error) {
      lastError = error;
    }
  }
  throw new LlmError("invalid_response", "The model did not produce a valid bilingual summary");
}
