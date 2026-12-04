# Agent Chat Architecture (Stage 3)

| Field | Value |
|---|---|
| Status | Implemented in the Stage 3 demo |
| Related | [`spec.md`](../../spec.md) §12–13, [background processing](background-processing.md), ADR-0003 |

This document describes the actual chat implementation: the first-class `/chat`
routes, the isolated Pi Agent, and the synchronized issue/PR data layer. It is
narrower than the long-term target but follows the same trust boundaries.

---

## 1. Flow

```mermaid
sequenceDiagram
    participant U as Owner
    participant Web as Next.js
    participant DB as PostgreSQL
    participant WK as Worker
    participant A as Agent container
    participant L as OpenCode Go

    U->>Web: open /chat/[project]
    Web->>DB: read project/thread/workspace/messages
    alt workspace missing or older context version
        Web->>DB: enqueue workspace task
        Web-->>U: preparing state
        WK->>WK: shallow clone + sanitize snapshot
        WK->>WK: sync issues + pull requests from GitHub
        WK->>DB: upsert issues/pulls + repository_sync
        WK->>DB: workspace ready (context_version = 4)
    end
    U->>Web: ask a question
    Web->>DB: persist user message
    Web->>A: internal run request (run-scoped key)
    A->>A: load Pi session + workspace tools
    loop investigation
        A->>A: read_file / search_code / list_files
        A->>Web: GET /api/internal/repos/:id/issues|pulls
        Web->>DB: read synchronized activity
        A-->>Web: SSE token/tool/status events
        Web-->>U: streamed answer + progress milestones
    end
    A->>L: model calls via run-scoped key
    A-->>Web: done(text, sessionFile)
    Web->>DB: persist assistant message + citations
```

The worker is the only component that talks to GitHub for repository activity.
The agent never receives a GitHub token or database URL.

---

## 2. Workspace preparation and activity sync

- Triggered on first chat or an explicit prepare request.
- Worker creates a shallow clone of the public default branch.
- Exports a snapshot with `git archive` into `source/`; `.git` is not exported.
- Enforces per-repository and total workspace size limits.
- Fetches issues and pull requests from GitHub (up to five pages of 100 items per
  type), including merged/closed timestamps, and upserts them into PostgreSQL.
- Stores path/revision/size/context version in `project_workspaces`.
- The workspace preparer does not write `.gitipiti-context` activity snapshots.
  Issue/PR tools now fail closed unless the authenticated internal API responds;
  they do not treat repository files as synced activity.
- Nested `.repos` directories are excluded from new agent snapshots because they
  are cached nested repositories, not the target repository's source. The UI and
  agent prompt disclose this limitation.
- The worker mounts the workspace volume read-write; the agent mounts it
  read-only.
- `context_version = 4` marks a workspace with synchronized activity data,
  the internal data API contract, and the `.repos` exclusion policy. Older rows
  are revalidated; snapshots containing nested repository caches are rebuilt.
- A failed/too-large workspace is surfaced to the user; the chat is not silently
  answered from stale memory.

---

## 3. Agent isolation and tools

- Separate `agent` container, private network only.
- No database URL, GitHub token, SSH key, host home, or Docker socket.
- Own `PI_CODING_AGENT_DIR`, sessions volume, and workspace mount.
- Run-scoped LLM key passed in the internal request; not stored by the agent.
- `ResourceLoader` loads no extensions, skills, prompts, themes, or context
  files from the repository.
- Tools are custom and read-only:
  `read_file`, `search_code`, `list_files`, `list_issues`, `get_issue`,
  `list_pull_requests`, `get_pull_request`.
- Issue/PR questions use the synchronized PostgreSQL data through the
  authenticated internal API (`DATA_API_URL`, bearer `AGENT_INTERNAL_TOKEN`).
  The internal data API is read-only and returns counts plus a sync timestamp so
  the agent can tell the user how complete and fresh the answer is.
- Release/commit research is not currently exposed. Add it only after the data
  producer, freshness contract, and tests exist.
- No bash, edit, write, codemode, MCP, or package installation.
- Before each run, the web classifies the question into an intent and an
  answer depth (foundational/intermediate/advanced) with
  `lib/chat-intent.ts`. The system prompt receives depth-specific mentoring
  guidance; the classification is logged with the run but never shown to the
  user.
- The mentor prompt requires a focused evidence set, a direct answer first,
  synthesis across sources, explicit uncertainty/inference, and a conclusion.
  Citations support the narrative; the agent must not produce a disconnected
  tour of files.
- Code search is bounded by a 10-second deadline, 2,500 files, and 500 KB per
  file, and read/search/list tools honor run aborts. This keeps advanced
  investigations from holding a run indefinitely.
- File paths are canonicalized and must remain inside the assigned workspace;
  symlinks that escape are rejected.
- Concurrency is capped at two on the shared host; the UI reports busy if both
  slots are occupied.
- An abort endpoint stops a run; the web route keeps the upstream run alive if
  the browser disconnects so the final/partial answer can still be persisted.

---

## 4. Chat persistence

- `chat_threads` is one default thread per project.
- `chat_messages` stores role, content, language, citations, model, and sequence.
- The `/chat/[id]` page loads the latest 200 messages in chronological order;
  message language is persisted so RTL/LTR direction survives reloads.
- PostgreSQL is canonical; the Pi JSONL session file is an execution cache.
- The session file path is stored on the thread and reused for follow-up
  questions. If it is lost, a new session can be created from the summary and
  recent messages (planned fallback).
- Assistant messages are persisted by the web route from the agent's `done`
  event; the UI also streams tokens directly.
- Citations are extracted from `path:line` references for display.

---

## 5. UI behavior

- `/chat` is the landing page: prepared repositories, a searchable project
  switcher, and a direct link into each conversation.
- `/chat/[id]` is an immersive, full-height conversation. The site header,
  footer, and mobile bottom navigation are hidden on this route; a compact back
  control and project switcher remain.
- Chat is a first-class destination in the desktop header and the three-tab
  mobile navigation (Today / Chat / Settings). The project page links to the same
  route instead of embedding a panel.
- Workspace states: missing/queued/preparing/ready/failed. Preparation progress
  is compact and user-facing; raw tool names, logs, and chain-of-thought are not
  exposed.
- Streaming tokens, stop/abort, retry, and a mobile-safe composer.
- Scroll anchoring keeps the reader's position when they scroll up during a
  stream; new content does not yank the viewport. A persistent "Latest" control
  jumps back to the end when they choose.
- Messages use the stored message language for direction, not the current UI
  locale. User messages are plain right-aligned bubbles; assistant messages are
  plain Markdown without decorative avatars or labels.
- Markdown is sanitized. Code blocks are LTR, language-labeled, syntax-
  highlighted, horizontally scrollable, and copyable; tables scroll
  horizontally and fit two-column tables on mobile; inline code and links are
  bidi-isolated.
- Extracted source references are grouped under a **Sources** heading beneath
  the answer so evidence supports the explanation without dictating its
  structure.

---

## 6. Known limits

- One agent container for all projects; workspace-bound tools prevent normal
  cross-project reads, but per-project ephemeral containers are the hardening
  path for private/multi-user data.
- Activity sync is capped at 500 issues and 500 pull requests per repository
  (newest updated first). The UI/agent reports the synchronization time; counts
  can be incomplete for repositories above that cap.
- Activity data is refreshed when the workspace is prepared, not on a schedule
  or on every question.
- Current issue/PR data includes bounded records and bodies, not issue discussion
  comments, PR review threads, changed-file diffs, or contributor history.
- Release/commit data is not synchronized or exposed to the agent yet.
- No code map/symbol index yet; search is regex + file reads.
- No formal agent eval harness yet; smoke-chat checks a real run.
- Agent session fallback reconstruction is not implemented.
