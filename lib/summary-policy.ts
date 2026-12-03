import { getPool, ensureSchema } from "./db";
import { currentOwnerKey } from "./owner";

export type SummaryGenerationMode = "manual" | "automatic";
export type SummaryGenerationPolicy = {
  mode: SummaryGenerationMode;
  monthlySummaryLimit: number;
};

export type SummaryGenerationUsage = {
  periodStart: string;
  usedTasks: number;
  reservedTasks: number;
  inputTokens: number;
  outputTokens: number;
  limit: number;
};

const DEFAULT_POLICY: SummaryGenerationPolicy = {
  mode: "manual",
  monthlySummaryLimit: 50,
};
const MAX_MONTHLY_SUMMARY_LIMIT = 5000;

export function normalizeSummaryGenerationPolicy(value: unknown): SummaryGenerationPolicy {
  if (!value || typeof value !== "object") return { ...DEFAULT_POLICY };
  const row = value as Record<string, unknown>;
  const mode: SummaryGenerationMode = row.mode === "automatic" ? "automatic" : "manual";
  const rawLimit = Number(row.monthlySummaryLimit);
  const monthlySummaryLimit = Number.isFinite(rawLimit)
    ? Math.max(0, Math.min(MAX_MONTHLY_SUMMARY_LIMIT, Math.floor(rawLimit)))
    : DEFAULT_POLICY.monthlySummaryLimit;
  return { mode, monthlySummaryLimit };
}

export function currentSummaryPeriodStart(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
}

export async function getSummaryGenerationPolicy(ownerKey = currentOwnerKey()): Promise<SummaryGenerationPolicy> {
  await ensureSchema();
  const result = await getPool().query<{ value: unknown }>(
    "SELECT value FROM owner_settings WHERE owner_key = $1 AND key = 'summary_policy'",
    [ownerKey],
  );
  return normalizeSummaryGenerationPolicy(result.rows[0]?.value);
}

export async function saveSummaryGenerationPolicy(
  input: Partial<SummaryGenerationPolicy>,
  ownerKey = currentOwnerKey(),
): Promise<SummaryGenerationPolicy> {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO owner_settings (owner_key, key, value)
       VALUES ($1, 'summary_policy', $2::jsonb)
       ON CONFLICT (owner_key, key) DO NOTHING`,
      [ownerKey, JSON.stringify(DEFAULT_POLICY)],
    );
    const stored = await client.query<{ value: unknown }>(
      "SELECT value FROM owner_settings WHERE owner_key = $1 AND key = 'summary_policy' FOR UPDATE",
      [ownerKey],
    );
    const previous = normalizeSummaryGenerationPolicy(stored.rows[0]?.value);
    const next = normalizeSummaryGenerationPolicy({ ...previous, ...input });
    await client.query(
      `UPDATE owner_settings
       SET value = $2::jsonb, updated_at = now()
       WHERE owner_key = $1 AND key = 'summary_policy'`,
      [ownerKey, JSON.stringify(next)],
    );

    if (previous.mode === "automatic" && next.mode === "manual") {
      await client.query(
        `WITH cancelled AS (
           UPDATE processing_tasks
           SET status = 'cancelled', finished_at = now(), lease_until = NULL,
               last_error = 'automatic summary mode disabled by owner'
           WHERE task_type = 'summary' AND status = 'pending'
             AND payload->>'ownerKey' = $1
             AND payload->>'source' IN ('discovery', 'backfill')
           RETURNING project_id
         )
         UPDATE projects SET summary_status = CASE WHEN summary_sections IS NOT NULL THEN 'ready' ELSE 'pending' END
         WHERE id IN (SELECT project_id FROM cancelled)
           AND summary_status = 'queued'`,
        [ownerKey],
      );
    }
    if (next.monthlySummaryLimit > previous.monthlySummaryLimit || (previous.mode === "manual" && next.mode === "automatic")) {
      await client.query(
        `WITH resumed AS (
           UPDATE processing_tasks
           SET status = 'pending', attempts = 0, finished_at = NULL, lease_until = NULL, last_error = NULL
           WHERE task_type = 'summary' AND status = 'blocked'
             AND last_error LIKE 'summary_budget:%'
             AND payload->>'ownerKey' = $1
             AND ($2 = 'automatic' OR payload->>'source' = 'manual')
           RETURNING project_id
         )
         UPDATE projects SET summary_status = 'queued', summary_error = NULL
         WHERE id IN (SELECT project_id FROM resumed)`,
        [ownerKey, next.mode],
      );
    }
    await client.query("COMMIT");
    return next;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getSummaryGenerationUsage(
  ownerKey = currentOwnerKey(),
  periodStart = currentSummaryPeriodStart(),
): Promise<SummaryGenerationUsage> {
  await ensureSchema();
  const [policy, result] = await Promise.all([
    getSummaryGenerationPolicy(ownerKey),
    getPool().query<{
      used_tasks: string;
      reserved_tasks: string;
      input_tokens: string;
      output_tokens: string;
    }>(
      `SELECT count(*)::text AS used_tasks,
              count(*) FILTER (WHERE status = 'reserved')::text AS reserved_tasks,
              COALESCE(sum(input_tokens), 0)::text AS input_tokens,
              COALESCE(sum(output_tokens), 0)::text AS output_tokens
       FROM summary_generation_usage
       WHERE owner_key = $1 AND period_start = $2::date`,
      [ownerKey, periodStart],
    ),
  ]);
  const row = result.rows[0];
  return {
    periodStart,
    usedTasks: Number(row?.used_tasks ?? 0),
    reservedTasks: Number(row?.reserved_tasks ?? 0),
    inputTokens: Number(row?.input_tokens ?? 0),
    outputTokens: Number(row?.output_tokens ?? 0),
    limit: policy.monthlySummaryLimit,
  };
}

export class SummaryBudgetError extends Error {
  constructor(message = "Monthly summary generation limit reached") {
    super(message);
    this.name = "SummaryBudgetError";
  }
}

export async function reserveSummaryGeneration(
  taskId: string,
  projectId: string,
  ownerKey = currentOwnerKey(),
  now = new Date(),
): Promise<boolean> {
  await ensureSchema();
  const periodStart = currentSummaryPeriodStart(now);
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO owner_settings (owner_key, key, value)
       VALUES ($1, 'summary_policy', $2::jsonb)
       ON CONFLICT (owner_key, key) DO NOTHING`,
      [ownerKey, JSON.stringify(DEFAULT_POLICY)],
    );
    const policyResult = await client.query<{ value: unknown }>(
      "SELECT value FROM owner_settings WHERE owner_key = $1 AND key = 'summary_policy' FOR UPDATE",
      [ownerKey],
    );
    const policy = normalizeSummaryGenerationPolicy(policyResult.rows[0]?.value);
    const existing = await client.query(
      "SELECT task_id FROM summary_generation_usage WHERE task_id = $1",
      [taskId],
    );
    if (existing.rows[0]) {
      await client.query("COMMIT");
      return true;
    }
    const usage = await client.query<{ used: string }>(
      `SELECT count(*)::text AS used FROM summary_generation_usage
       WHERE owner_key = $1 AND period_start = $2::date`,
      [ownerKey, periodStart],
    );
    if (Number(usage.rows[0]?.used ?? 0) >= policy.monthlySummaryLimit) {
      await client.query("COMMIT");
      return false;
    }
    await client.query(
      `INSERT INTO summary_generation_usage (task_id, owner_key, project_id, period_start, status)
       VALUES ($1, $2, $3, $4::date, 'reserved')`,
      [taskId, ownerKey, projectId, periodStart],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function finishSummaryGeneration(
  taskId: string,
  status: "completed" | "failed",
): Promise<void> {
  await ensureSchema();
  await getPool().query(
    `UPDATE summary_generation_usage u
     SET status = $2,
         input_tokens = COALESCE((SELECT sum(c.input_tokens)::int FROM llm_calls c WHERE c.task_id = u.task_id), 0),
         output_tokens = COALESCE((SELECT sum(c.output_tokens)::int FROM llm_calls c WHERE c.task_id = u.task_id), 0),
         updated_at = now()
     WHERE task_id = $1`,
    [taskId, status],
  );
}
