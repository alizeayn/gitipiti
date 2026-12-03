import { createHash } from "node:crypto";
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

export const SUMMARY_PROMPT_VERSION = "summary-prompt-v1";
export const SUMMARY_SCHEMA_VERSION = "summary-schema-v1";

const SYSTEM_PROMPT = `You are a careful open-source repository analyst.
You produce concise, evidence-based project profiles for a personal GitHub discovery tool.
Use only the supplied repository metadata, README, and top-level file list.
Do not invent maintainers, funding, roadmap, architecture, or private information.
If the README does not support a claim, say that the evidence is limited.
Keep code identifiers, library names, commands, URLs, and versions in English.
Write natural English and natural Persian. Do not use bidi control characters.
Return only a JSON object containing the keys requested in the user message.
Each key must be an object with "en" and "fa" string values.
Each value should be 1-3 concise sentences grounded in the supplied evidence.`;

export function parseSummaryContent(text: string): SummarySections {
  return summarySchema.parse(parseJson(text));
}

const groupOneSchema = z.object({
  overview: localizedSchema,
  problem: localizedSchema,
});

const groupTwoSchema = z.object({
  status: localizedSchema,
  traction: localizedSchema,
  stack: localizedSchema,
});

const groupThreeSchema = z.object({
  architecture: localizedSchema,
  contribution: localizedSchema,
});

const SUMMARY_GROUPS = [
  {
    keys: ["overview", "problem"] as const,
    instruction: "overview (what it is), problem (why it exists)",
    schema: groupOneSchema,
  },
  {
    keys: ["status", "traction", "stack"] as const,
    instruction: "status (maturity/activity), traction (community signal), stack (technologies)",
    schema: groupTwoSchema,
  },
  {
    keys: ["architecture", "contribution"] as const,
    instruction: "architecture (how the code is organized), contribution (realistic ways to help)",
    schema: groupThreeSchema,
  },
];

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

function summaryMetadata(project: Project) {
  return {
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
}

function summaryCacheMetadata(project: Project) {
  // Popularity and trending counters change constantly. They belong in the
  // prompt, but must not invalidate an otherwise reusable repository profile.
  return {
    fullName: project.fullName,
    description: project.description,
    language: project.language,
    topics: project.topics,
  };
}

export function summaryInputHash(project: Project, readme: string | null, paths: string[]): string {
  const canonicalInput = {
    promptVersion: SUMMARY_PROMPT_VERSION,
    schemaVersion: SUMMARY_SCHEMA_VERSION,
    metadata: summaryCacheMetadata(project),
    paths,
    readme: readme ? readme.slice(0, 11_000) : null,
  };
  return createHash("sha256").update(JSON.stringify(canonicalInput)).digest("hex");
}

function buildPrompt(project: Project, readme: string | null, paths: string[], keys: readonly string[], instruction: string) {
  return `Repository metadata:
${JSON.stringify(summaryMetadata(project), null, 2)}

Top-level files/directories:
${paths.length ? paths.join(", ") : "(not available)"}

README excerpt:
${readme ? readme.slice(0, 11_000) : "(README unavailable)"}

Produce only these JSON keys: ${keys.join(", ")}.
Focus: ${instruction}.
Use 1-3 concise sentences per key per locale.
The Persian text must be fluent Persian, not a word-for-word translation.`;
}

export async function generateSummary(options: {
  project: Project;
  readme: string | null;
  paths: string[];
  model: string;
  ownerKey?: string;
  taskId?: string;
  onPartial?: (sections: Partial<SummarySections>) => Promise<void> | void;
}): Promise<SummarySections> {
  const parts = await Promise.all(SUMMARY_GROUPS.map(async (group) => {
    const messages = [
      { role: "system" as const, content: SYSTEM_PROMPT },
      { role: "user" as const, content: buildPrompt(options.project, options.readme, options.paths, group.keys, group.instruction) },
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
                  content: `Your previous response was invalid: ${String(lastError)}. Return only the requested JSON keys.`,
                },
              ],
        maxTokens: 1800,
        temperature: 0.2,
        json: true,
        purpose: "summary",
        projectId: options.project.id,
        ownerKey: options.ownerKey,
        taskId: options.taskId,
      });
      try {
        const parsed = group.schema.parse(parseJson(content)) as Partial<SummarySections>;
        await options.onPartial?.(parsed);
        return parsed;
      } catch (error) {
        lastError = error;
      }
    }
    throw new LlmError("invalid_response", "The model did not produce a valid bilingual summary group");
  }));

  return summarySchema.parse(Object.assign({}, ...parts));
}
