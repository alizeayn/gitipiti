import { query } from "./db";
import type { SummarySections } from "./types";
import { parseSummaryContent, SUMMARY_PROMPT_VERSION, SUMMARY_SCHEMA_VERSION } from "./summary";

export type CachedSummaryVersion = {
  revision: string;
  revisionKind: "commit" | "pushed_at" | "legacy";
  inputHash: string;
  model: string;
  generatedBy: string | null;
  sections: SummarySections;
  generatedAt: string;
};

export async function findReusableSummaryVersion(options: {
  projectId: string;
  revision: string;
  inputHash: string;
}): Promise<CachedSummaryVersion | null> {
  const result = await query<{
    revision: string;
    revision_kind: string;
    input_hash: string;
    model: string;
    generated_by: string | null;
    sections: unknown;
    generated_at: Date | string;
  }>(
    `SELECT revision, revision_kind, input_hash, model, generated_by, sections, generated_at
     FROM summary_versions
     WHERE project_id = $1 AND revision = $2 AND input_hash = $3
       AND prompt_version = $4 AND schema_version = $5
     ORDER BY generated_at DESC
     LIMIT 1`,
    [options.projectId, options.revision, options.inputHash, SUMMARY_PROMPT_VERSION, SUMMARY_SCHEMA_VERSION],
  );
  const row = result.rows[0];
  if (!row) return null;
  const sections = parseSummaryContent(JSON.stringify(row.sections));
  return {
    revision: row.revision,
    revisionKind: row.revision_kind === "commit" || row.revision_kind === "pushed_at" ? row.revision_kind : "legacy",
    inputHash: row.input_hash,
    model: row.model,
    generatedBy: row.generated_by,
    sections,
    generatedAt: row.generated_at instanceof Date ? row.generated_at.toISOString() : row.generated_at,
  };
}

export async function reuseCachedSummary(options: {
  projectId: string;
  cached: CachedSummaryVersion;
}): Promise<void> {
  await query(
    `UPDATE projects
     SET summary_status = 'ready', summary_model = $2, summary_revision = $3,
         summary_revision_kind = $4, summary_input_hash = $5,
         summary_prompt_version = $6, summary_schema_version = $7,
         summary_source_pushed_at = pushed_at,
         summary_generated_by = $8, summary_sections = $9::jsonb,
         summary_generated_at = $10, summary_error = NULL
     WHERE id = $1`,
    [
      options.projectId,
      options.cached.model,
      options.cached.revision,
      options.cached.revisionKind,
      options.cached.inputHash,
      SUMMARY_PROMPT_VERSION,
      SUMMARY_SCHEMA_VERSION,
      options.cached.generatedBy,
      JSON.stringify(options.cached.sections),
      options.cached.generatedAt,
    ],
  );
}
