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
  topics text[] NOT NULL DEFAULT '{}',
  default_branch text,
  pushed_at timestamptz,
  trend_rank integer,
  stars_gained integer,
  source text NOT NULL DEFAULT 'trending',
  discovered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  summary_status text NOT NULL DEFAULT 'pending',
  summary_model text,
  summary_sections jsonb,
  summary_generated_at timestamptz,
  summary_error text
);

CREATE INDEX IF NOT EXISTS projects_discovered_idx
  ON projects (discovered_at DESC, trend_rank ASC NULLS LAST);
CREATE INDEX IF NOT EXISTS projects_status_idx ON projects (summary_status);
CREATE INDEX IF NOT EXISTS projects_language_idx ON projects (language);

CREATE TABLE IF NOT EXISTS discovery_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  fetched integer NOT NULL DEFAULT 0,
  upserted integer NOT NULL DEFAULT 0,
  queued integer NOT NULL DEFAULT 0,
  errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS processing_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_type text NOT NULL,
  dedup_key text UNIQUE NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  last_error text,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS processing_tasks_pick_idx
  ON processing_tasks (status, created_at)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS processing_tasks_project_idx
  ON processing_tasks (project_id, task_type);

CREATE TABLE IF NOT EXISTS feedback (
  project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  value text NOT NULL CHECK (value IN ('like', 'dislike')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS llm_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
  purpose text NOT NULL,
  model text NOT NULL,
  status text NOT NULL,
  input_tokens integer,
  output_tokens integer,
  latency_ms integer,
  error_category text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS llm_calls_created_idx ON llm_calls (created_at DESC);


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
  error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE project_workspaces ADD COLUMN IF NOT EXISTS context_version integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid UNIQUE NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  pi_session_file text,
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

CREATE INDEX IF NOT EXISTS chat_messages_thread_idx
  ON chat_messages (thread_id, sequence);
`;
