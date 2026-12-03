import { query } from "./db";
import { getActiveApiKey, setProviderStatus } from "./settings";

export type LlmErrorCategory =
  | "auth_invalid"
  | "quota_exhausted"
  | "rate_limited"
  | "transient"
  | "invalid_response"
  | "missing_key"
  | "unknown";

export class LlmError extends Error {
  constructor(
    public category: LlmErrorCategory,
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

function baseUrl(): string {
  return (
    process.env.OPENCODE_BASE_URL?.replace(/\/$/, "") ||
    "https://opencode.ai/inference/go/openai/v1"
  );
}

function classify(status: number, body: string): LlmErrorCategory {
  if (status === 401 || status === 403) return "auth_invalid";
  if (status === 402) return "quota_exhausted";
  if (status === 429) {
    const lower = body.toLowerCase();
    return lower.includes("credit") || lower.includes("quota") || lower.includes("allowance")
      ? "quota_exhausted"
      : "rate_limited";
  }
  if (status >= 500) return "transient";
  return "invalid_response";
}

export async function openCodeChat(options: {
  model: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
  purpose: string;
  projectId?: string;
  ownerKey?: string;
  taskId?: string;
}): Promise<string> {
  const apiKey = await getActiveApiKey(options.ownerKey);
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);

  try {
    const response = await fetch(`${baseUrl()}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "gitipiti/0.1",
        "x-opencode-session": crypto.randomUUID(),
      },
      body: JSON.stringify({
        model: options.model,
        messages: options.messages,
        temperature: options.temperature ?? 0.2,
        max_tokens: options.maxTokens ?? 4096,
        ...(options.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    });

    const bodyText = await response.text();
    if (!response.ok) {
      const category = classify(response.status, bodyText);
      if (category === "auth_invalid" || category === "quota_exhausted") {
        await setProviderStatus("blocked", `${category} (HTTP ${response.status})`, options.ownerKey);
      } else if (category === "rate_limited" || category === "transient") {
        await setProviderStatus("degraded", `${category} (HTTP ${response.status})`, options.ownerKey);
      }
      await logCall(options, "failed", undefined, Date.now() - started, category);
      throw new LlmError(category, `Provider error HTTP ${response.status}`, response.status);
    }

    const data = JSON.parse(bodyText) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      await logCall(options, "failed", data.usage, Date.now() - started, "invalid_response");
      throw new LlmError("invalid_response", "Provider returned an empty response");
    }
    await logCall(options, "succeeded", data.usage, Date.now() - started);
    return content;
  } catch (error) {
    if (error instanceof LlmError) throw error;
    await logCall(options, "failed", undefined, Date.now() - started, "transient");
    if (error instanceof Error && error.name === "AbortError") {
      throw new LlmError("transient", "The provider request timed out");
    }
    throw new LlmError("transient", "Could not reach the LLM provider");
  } finally {
    clearTimeout(timeout);
  }
}

async function logCall(
  options: { purpose: string; model: string; projectId?: string; ownerKey?: string; taskId?: string },
  status: "succeeded" | "failed",
  usage: { prompt_tokens?: number; completion_tokens?: number } | undefined,
  latencyMs: number,
  errorCategory?: string,
) {
  try {
    await query(
      `INSERT INTO llm_calls
        (project_id, owner_key, task_id, purpose, model, status, input_tokens, output_tokens, latency_ms, error_category)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        options.projectId ?? null,
        options.ownerKey ?? null,
        options.taskId ?? null,
        options.purpose,
        options.model,
        status,
        usage?.prompt_tokens ?? null,
        usage?.completion_tokens ?? null,
        latencyMs,
        errorCategory ?? null,
      ],
    );
  } catch {
    // Telemetry must never break the user-facing operation.
  }
}
