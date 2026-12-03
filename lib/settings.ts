import { query } from "./db";
import { decryptSecret, encryptSecret, maskSecret, type EncryptedSecret } from "./crypto";
import type { LlmSettingsView } from "./types";
import { DEFAULT_MODEL, SUMMARY_MODELS } from "./models";
import { currentOwnerKey } from "./owner";
import { getSummaryGenerationPolicy, getSummaryGenerationUsage, saveSummaryGenerationPolicy } from "./summary-policy";


type StoredLlmConfig = {
  apiKey?: EncryptedSecret;
  last4?: string;
  model: string;
  discoveryModel: string;
  agentModel: string;
  providerStatus: "healthy" | "degraded" | "blocked";
  providerMessage?: string | null;
  lastValidatedAt?: string | null;
  updatedAt?: string;
};

export class LlmSettingsError extends Error {
  constructor(
    public code: "invalid_key" | "invalid_model" | "missing_key" | "provider_error",
    message: string,
  ) {
    super(message);
    this.name = "LlmSettingsError";
  }
}

async function getRawConfig(ownerKey = currentOwnerKey()): Promise<StoredLlmConfig | null> {
  const result = await query<{ value: StoredLlmConfig }>(
    "SELECT value FROM owner_settings WHERE owner_key = $1 AND key = 'llm_config'",
    [ownerKey],
  );
  if (result.rows[0]) return result.rows[0].value;
  // One-time compatibility fallback for installations that predate owner_settings.
  if (ownerKey === "owner") {
    const legacy = await query<{ value: StoredLlmConfig }>("SELECT value FROM app_settings WHERE key = 'llm_config'");
    return legacy.rows[0]?.value ?? null;
  }
  return null;
}

async function saveRawConfig(config: StoredLlmConfig, ownerKey = currentOwnerKey()): Promise<void> {
  await query(
    `INSERT INTO owner_settings (owner_key, key, value, updated_at)
     VALUES ($1, 'llm_config', $2::jsonb, now())
     ON CONFLICT (owner_key, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [ownerKey, JSON.stringify(config)],
  );
}

function effectiveConfig(config: StoredLlmConfig | null, allowEnvironmentKey = true): StoredLlmConfig {
  return {
    model: config?.model || process.env.LLM_DEFAULT_MODEL || DEFAULT_MODEL,
    discoveryModel:
      config?.discoveryModel ||
      process.env.LLM_DISCOVERY_MODEL ||
      config?.model ||
      DEFAULT_MODEL,
    agentModel: config?.agentModel || process.env.LLM_AGENT_MODEL || config?.model || DEFAULT_MODEL,
    providerStatus: config?.providerStatus || (allowEnvironmentKey && process.env.OPENCODE_API_KEY ? "healthy" : "blocked"),
    providerMessage: config?.providerMessage ?? null,
    lastValidatedAt: config?.lastValidatedAt ?? null,
    apiKey: config?.apiKey,
    last4: config?.last4,
    updatedAt: config?.updatedAt,
  };
}

export async function getLlmSettingsView(ownerKey = currentOwnerKey()): Promise<LlmSettingsView> {
  const [raw, summaryPolicy, summaryUsage] = await Promise.all([
    getRawConfig(ownerKey),
    getSummaryGenerationPolicy(ownerKey),
    getSummaryGenerationUsage(ownerKey),
  ]);
  const allowEnvironmentKey = ownerKey === currentOwnerKey();
  const config = effectiveConfig(raw, allowEnvironmentKey);
  const envKey = allowEnvironmentKey ? process.env.OPENCODE_API_KEY || "" : "";
  const keySource = config.apiKey ? "database" : envKey ? "environment" : "missing";
  return {
    maskedKey: config.apiKey ? `••••••••${config.last4 ?? "????"}` : envKey ? maskSecret(envKey) : "—",
    keySource,
    model: config.model,
    discoveryModel: config.discoveryModel,
    agentModel: config.agentModel,
    providerStatus: config.providerStatus,
    providerMessage: config.providerMessage ?? null,
    lastValidatedAt: config.lastValidatedAt ?? null,
    summaryMode: summaryPolicy.mode,
    monthlySummaryLimit: summaryPolicy.monthlySummaryLimit,
    monthlySummaryUsed: summaryUsage.usedTasks,
    monthlySummaryReserved: summaryUsage.reservedTasks,
    monthlySummaryTokens: summaryUsage.inputTokens + summaryUsage.outputTokens,
  };
}

export async function getActiveApiKey(ownerKey = currentOwnerKey()): Promise<string> {
  const config = await getRawConfig(ownerKey);
  if (config?.apiKey) return decryptSecret(config.apiKey);
  const envKey = ownerKey === currentOwnerKey() ? process.env.OPENCODE_API_KEY : undefined;
  if (!envKey) throw new LlmSettingsError("missing_key", "No OpenCode Go API key is configured for this account");
  return envKey;
}

export async function getModelForPurpose(
  purpose: "discovery" | "summary" | "agent",
  ownerKey = currentOwnerKey(),
): Promise<string> {
  const config = effectiveConfig(await getRawConfig(ownerKey));
  if (purpose === "discovery") return config.discoveryModel;
  if (purpose === "agent") return config.agentModel;
  return config.model;
}

export async function validateOpenCodeKey(key: string): Promise<void> {
  const base =
    process.env.OPENCODE_BASE_URL?.replace(/\/$/, "") ||
    "https://opencode.ai/inference/go/openai/v1";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(`${base}/models`, {
      headers: {
        Authorization: `Bearer ${key}`,
        "User-Agent": "gitipiti/0.1",
        "x-opencode-session": crypto.randomUUID(),
      },
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      throw new LlmSettingsError("invalid_key", "The provider rejected this API key");
    }
    if (!response.ok) {
      throw new LlmSettingsError("provider_error", `Provider returned HTTP ${response.status}`);
    }
  } catch (error) {
    if (error instanceof LlmSettingsError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new LlmSettingsError("provider_error", "The provider did not respond in time");
    }
    throw new LlmSettingsError("provider_error", "Could not reach the provider");
  } finally {
    clearTimeout(timeout);
  }
}

export async function setProviderStatus(
  status: "healthy" | "degraded" | "blocked",
  message: string | null,
  ownerKey = currentOwnerKey(),
): Promise<void> {
  const raw = await getRawConfig(ownerKey);
  const config = effectiveConfig(raw, ownerKey === currentOwnerKey());
  config.providerStatus = status;
  config.providerMessage = message;
  config.updatedAt = new Date().toISOString();
  if (status === "healthy") config.lastValidatedAt = config.updatedAt;
  await saveRawConfig(config, ownerKey);
}

export async function resetBlockedWork(): Promise<void> {
  await query(
    `UPDATE processing_tasks
     SET status = 'pending', attempts = 0, last_error = NULL, lease_until = NULL
     WHERE status = 'blocked'
       AND NOT (task_type = 'summary' AND last_error LIKE 'summary_budget:%')`,
  );
  await query(
    `UPDATE projects
     SET summary_status = 'queued'
     WHERE summary_status = 'blocked'
       AND id IN (
         SELECT project_id FROM processing_tasks
         WHERE task_type = 'summary' AND status = 'pending'
       )`,
  );
}

export async function saveLlmSettings(input: {
  apiKey?: string;
  model?: string;
  discoveryModel?: string;
  agentModel?: string;
  summaryMode?: "manual" | "automatic";
  monthlySummaryLimit?: number;
}, ownerKey = currentOwnerKey()): Promise<LlmSettingsView> {
  const raw = await getRawConfig(ownerKey);
  const config = effectiveConfig(raw, ownerKey === currentOwnerKey());

  if (input.apiKey !== undefined && input.apiKey.trim()) {
    const key = input.apiKey.trim();
    await validateOpenCodeKey(key);
    config.apiKey = encryptSecret(key);
    config.last4 = key.slice(-4);
    config.providerStatus = "healthy";
    config.providerMessage = null;
    config.lastValidatedAt = new Date().toISOString();
    await resetBlockedWork();
  }

  for (const field of ["model", "discoveryModel", "agentModel"] as const) {
    const value = input[field];
    if (value !== undefined) {
      if (!(SUMMARY_MODELS as readonly string[]).includes(value)) {
        throw new LlmSettingsError("invalid_model", `Unsupported model: ${value}`);
      }
      config[field] = value;
    }
  }

  if (!config.model) config.model = DEFAULT_MODEL;
  if (!config.discoveryModel) config.discoveryModel = config.model;
  if (!config.agentModel) config.agentModel = config.model;
  config.updatedAt = new Date().toISOString();
  await saveRawConfig(config, ownerKey);
  if (input.summaryMode !== undefined || input.monthlySummaryLimit !== undefined) {
    await saveSummaryGenerationPolicy({
      ...(input.summaryMode !== undefined ? { mode: input.summaryMode } : {}),
      ...(input.monthlySummaryLimit !== undefined ? { monthlySummaryLimit: input.monthlySummaryLimit } : {}),
    }, ownerKey);
  }
  return getLlmSettingsView(ownerKey);
}

export async function testActiveKey(ownerKey = currentOwnerKey()): Promise<LlmSettingsView> {
  const key = await getActiveApiKey(ownerKey);
  await validateOpenCodeKey(key);
  await setProviderStatus("healthy", null, ownerKey);
  await resetBlockedWork();
  return getLlmSettingsView(ownerKey);
}
