export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  github_id bigint UNIQUE NOT NULL,
  full_name text NOT NULL,
  owner text NOT NULL,
  name text NOT NULL,
  html_url text NOT NULL,
  description text,
  language text,
  stars integer NOT NULL DEFAULT 0,
  forks integer NOT NULL DEFAULT 0,
  github_size_kb integer,
  topics text[] NOT NULL DEFAULT '{}',
  default_branch text,
  pushed_at timestamptz,
  github_created_at timestamptz,
  github_updated_at timestamptz,
  metadata_checked_at timestamptz,
  trend_rank integer,
  stars_gained integer,
  source text NOT NULL DEFAULT 'trending',
  sources text[] NOT NULL DEFAULT '{}',
  is_manual boolean NOT NULL DEFAULT false,
  discovered_at timestamptz NOT NULL DEFAULT now(),
  last_discovered_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  recommendation_score numeric(6,2) NOT NULL DEFAULT 0,
  recommendation_reason jsonb,
  recommendation_updated_at timestamptz,
  summary_status text NOT NULL DEFAULT 'pending',
  summary_model text,
  summary_revision text,
  summary_revision_kind text NOT NULL DEFAULT 'legacy',
  summary_source_pushed_at timestamptz,
  summary_input_hash text,
  summary_prompt_version text,
  summary_schema_version text,
  summary_generated_by text,
  summary_sections jsonb,
  summary_generated_at timestamptz,
  summary_error text
);

CREATE INDEX IF NOT EXISTS projects_discovered_idx
  ON projects (discovered_at DESC, trend_rank ASC NULLS LAST);
CREATE INDEX IF NOT EXISTS projects_status_idx ON projects (summary_status);
CREATE INDEX IF NOT EXISTS projects_language_idx ON projects (language);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS sources text[] NOT NULL DEFAULT '{}';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS is_manual boolean NOT NULL DEFAULT false;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS last_discovered_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS recommendation_score numeric(6,2) NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS recommendation_reason jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS recommendation_updated_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS github_created_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS github_updated_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS metadata_checked_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS github_size_kb integer;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS summary_revision text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS summary_revision_kind text NOT NULL DEFAULT 'legacy';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS summary_source_pushed_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS summary_input_hash text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS summary_prompt_version text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS summary_schema_version text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS summary_generated_by text;
UPDATE projects SET sources = ARRAY[source] WHERE cardinality(sources) = 0;
CREATE INDEX IF NOT EXISTS projects_recommendation_idx
  ON projects (recommendation_score DESC, discovered_at DESC);
CREATE INDEX IF NOT EXISTS projects_pushed_idx ON projects (pushed_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS projects_created_idx ON projects (github_created_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS projects_recent_cursor_idx
  ON projects ((COALESCE(pushed_at, github_updated_at, discovered_at)) DESC, id DESC);
CREATE INDEX IF NOT EXISTS projects_new_cursor_idx
  ON projects ((COALESCE(github_created_at, 'epoch'::timestamptz)) DESC, discovered_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS projects_discovered_cursor_idx
  ON projects (discovered_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS projects_recommended_cursor_idx
  ON projects (recommendation_score DESC, discovered_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS projects_metadata_checked_idx ON projects (metadata_checked_at ASC NULLS FIRST);

CREATE TABLE IF NOT EXISTS discovery_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  trigger text NOT NULL DEFAULT 'manual',
  status text NOT NULL DEFAULT 'queued',
  fetched integer NOT NULL DEFAULT 0,
  upserted integer NOT NULL DEFAULT 0,
  added integer NOT NULL DEFAULT 0,
  refreshed integer NOT NULL DEFAULT 0,
  queued integer NOT NULL DEFAULT 0,
  deferred integer NOT NULL DEFAULT 0,
  limit_count integer NOT NULL DEFAULT 0,
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
ALTER TABLE discovery_runs ADD COLUMN IF NOT EXISTS trigger text NOT NULL DEFAULT 'manual';
ALTER TABLE discovery_runs ADD COLUMN IF NOT EXISTS added integer NOT NULL DEFAULT 0;
ALTER TABLE discovery_runs ADD COLUMN IF NOT EXISTS refreshed integer NOT NULL DEFAULT 0;
ALTER TABLE discovery_runs ADD COLUMN IF NOT EXISTS deferred integer NOT NULL DEFAULT 0;
ALTER TABLE discovery_runs ADD COLUMN IF NOT EXISTS limit_count integer NOT NULL DEFAULT 0;
ALTER TABLE discovery_runs ADD COLUMN IF NOT EXISTS sources jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS discovery_runs_status_idx ON discovery_runs (status, started_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS discovery_runs_active_auto_idx
  ON discovery_runs ((trigger))
  WHERE trigger = 'auto' AND status IN ('queued', 'running');

CREATE TABLE IF NOT EXISTS discovery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES discovery_runs(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source text NOT NULL,
  rank integer,
  stars_gained integer,
  is_new boolean NOT NULL DEFAULT false,
  captured_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_id, project_id, source)
);
CREATE INDEX IF NOT EXISTS discovery_events_run_idx ON discovery_events (run_id, source, rank);
CREATE INDEX IF NOT EXISTS discovery_events_project_idx ON discovery_events (project_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS processing_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) ON DELETE CASCADE,
  task_type text NOT NULL,
  dedup_key text UNIQUE NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  priority integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  last_error text,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);
ALTER TABLE processing_tasks ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE processing_tasks ADD COLUMN IF NOT EXISTS payload jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE processing_tasks ADD COLUMN IF NOT EXISTS priority integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS processing_tasks_pick_idx
  ON processing_tasks (status, priority DESC, created_at)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS processing_tasks_pick_priority_idx
  ON processing_tasks (status, priority DESC, created_at)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS processing_tasks_project_idx
  ON processing_tasks (project_id, task_type);

CREATE TABLE IF NOT EXISTS feedback (
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  value text NOT NULL CHECK (value IN ('like', 'dislike')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS owner_feedback (
  owner_key text NOT NULL,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  value text NOT NULL CHECK (value IN ('like', 'dislike')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_key, project_id)
);
INSERT INTO owner_feedback (owner_key, project_id, value, updated_at)
SELECT 'owner', project_id, value, updated_at FROM feedback
ON CONFLICT (owner_key, project_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS saved_projects (
  owner_key text NOT NULL DEFAULT 'owner',
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_key, project_id)
);
CREATE INDEX IF NOT EXISTS saved_projects_owner_idx ON saved_projects (owner_key, created_at DESC);

CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS owner_settings (
  owner_key text NOT NULL,
  key text NOT NULL,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_key, key)
);
INSERT INTO owner_settings (owner_key, key, value, updated_at)
SELECT 'owner', key, value, updated_at FROM app_settings
ON CONFLICT (owner_key, key) DO NOTHING;

CREATE TABLE IF NOT EXISTS llm_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  task_id uuid REFERENCES processing_tasks(id) ON DELETE SET NULL,
  owner_key text,
  purpose text NOT NULL,
  model text NOT NULL,
  status text NOT NULL,
  input_tokens integer,
  output_tokens integer,
  latency_ms integer,
  error_category text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE llm_calls ADD COLUMN IF NOT EXISTS owner_key text;
ALTER TABLE llm_calls ADD COLUMN IF NOT EXISTS task_id uuid REFERENCES processing_tasks(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS llm_calls_created_idx ON llm_calls (created_at DESC);
CREATE INDEX IF NOT EXISTS llm_calls_task_idx ON llm_calls (task_id) WHERE task_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS summary_generation_usage (
  task_id uuid PRIMARY KEY REFERENCES processing_tasks(id) ON DELETE CASCADE,
  owner_key text NOT NULL,
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'completed', 'failed')),
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  reserved_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS summary_usage_owner_period_idx
  ON summary_generation_usage (owner_key, period_start, status);

CREATE TABLE IF NOT EXISTS issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  number integer NOT NULL,
  title text NOT NULL,
  state text NOT NULL,
  author text,
  labels jsonb NOT NULL DEFAULT '[]'::jsonb,
  body text NOT NULL DEFAULT '',
  comments_count integer NOT NULL DEFAULT 0,
  created_at_gh timestamptz,
  updated_at_gh timestamptz,
  closed_at_gh timestamptz,
  html_url text NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, number)
);
CREATE INDEX IF NOT EXISTS issues_project_state_idx ON issues (project_id, state, updated_at_gh DESC);

CREATE TABLE IF NOT EXISTS pull_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  number integer NOT NULL,
  title text NOT NULL,
  state text NOT NULL,
  draft boolean NOT NULL DEFAULT false,
  merged boolean NOT NULL DEFAULT false,
  author text,
  labels jsonb NOT NULL DEFAULT '[]'::jsonb,
  body text NOT NULL DEFAULT '',
  additions integer NOT NULL DEFAULT 0,
  deletions integer NOT NULL DEFAULT 0,
  changed_files integer NOT NULL DEFAULT 0,
  review_decision text,
  created_at_gh timestamptz,
  updated_at_gh timestamptz,
  merged_at_gh timestamptz,
  closed_at_gh timestamptz,
  html_url text NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, number)
);
CREATE INDEX IF NOT EXISTS pulls_project_state_idx ON pull_requests (project_id, state, merged, updated_at_gh DESC);

CREATE TABLE IF NOT EXISTS repository_sync (
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  issues_synced_at timestamptz,
  pulls_synced_at timestamptz,
  error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_workspaces (
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'missing',
  path text,
  revision text,
  size_bytes bigint,
  context_version integer NOT NULL DEFAULT 0,
  excluded_paths text[] NOT NULL DEFAULT '{}',
  last_checked_at timestamptz,
  prepare_duration_ms integer,
  activity_status text NOT NULL DEFAULT 'missing',
  activity_error text,
  error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE project_workspaces ADD COLUMN IF NOT EXISTS context_version integer NOT NULL DEFAULT 0;
ALTER TABLE project_workspaces ADD COLUMN IF NOT EXISTS excluded_paths text[] NOT NULL DEFAULT '{}';
ALTER TABLE project_workspaces ADD COLUMN IF NOT EXISTS last_checked_at timestamptz;
ALTER TABLE project_workspaces ADD COLUMN IF NOT EXISTS prepare_duration_ms integer;
ALTER TABLE project_workspaces ADD COLUMN IF NOT EXISTS activity_status text NOT NULL DEFAULT 'missing';
ALTER TABLE project_workspaces ADD COLUMN IF NOT EXISTS activity_error text;

CREATE TABLE IF NOT EXISTS chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid UNIQUE NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  pi_session_file text,
  workspace_revision text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
  sequence bigserial NOT NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  content text NOT NULL,
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  language text,
  model text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS language text;
ALTER TABLE chat_threads ADD COLUMN IF NOT EXISTS workspace_revision text;

CREATE TABLE IF NOT EXISTS summary_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  revision text NOT NULL,
  revision_kind text NOT NULL DEFAULT 'legacy',
  input_hash text,
  prompt_version text,
  schema_version text,
  model text NOT NULL,
  generated_by text,
  source text NOT NULL DEFAULT 'discovery',
  sections jsonb NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE summary_versions ADD COLUMN IF NOT EXISTS revision_kind text NOT NULL DEFAULT 'legacy';
ALTER TABLE summary_versions ADD COLUMN IF NOT EXISTS input_hash text;
ALTER TABLE summary_versions ADD COLUMN IF NOT EXISTS prompt_version text;
ALTER TABLE summary_versions ADD COLUMN IF NOT EXISTS schema_version text;
CREATE INDEX IF NOT EXISTS summary_versions_project_idx ON summary_versions (project_id, generated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS summary_versions_cache_key_idx
  ON summary_versions (project_id, revision, prompt_version, schema_version, input_hash)
  WHERE input_hash IS NOT NULL AND prompt_version IS NOT NULL AND schema_version IS NOT NULL;
DELETE FROM summary_versions a
USING summary_versions b
WHERE a.id > b.id
  AND a.project_id = b.project_id
  AND a.revision = b.revision
  AND a.model = b.model
  AND a.generated_at = b.generated_at;
CREATE UNIQUE INDEX IF NOT EXISTS summary_versions_unique_idx
  ON summary_versions (project_id, revision, model, generated_at);
INSERT INTO summary_versions (project_id, revision, model, generated_by, source, sections, generated_at)
SELECT p.id, COALESCE(p.pushed_at::text, 'legacy'), COALESCE(p.summary_model, 'unknown'), NULL, 'legacy', p.summary_sections, p.summary_generated_at
FROM projects p
WHERE p.summary_sections IS NOT NULL AND p.summary_generated_at IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM summary_versions v WHERE v.project_id = p.id)
ON CONFLICT DO NOTHING;

CREATE UNIQUE INDEX IF NOT EXISTS processing_tasks_active_summary_idx
  ON processing_tasks (project_id)
  WHERE task_type = 'summary' AND status IN ('pending', 'running');

CREATE INDEX IF NOT EXISTS chat_messages_thread_idx
  ON chat_messages (thread_id, sequence);
`;
