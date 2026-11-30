# Agent Chat Architecture (Stage 2)

| Field | Value |
|---|---|
| Status | Implemented in the Stage 2 demo |
| Related | [`spec.md`](../../spec.md) §12–13, [background processing](background-processing.md), ADR-0003 |

This document describes the actual Stage 2 project-chat implementation. It is
deliberately narrower than the long-term target but follows the same trust
boundaries.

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

    U->>Web: ask a code question
    Web->>DB: read project/thread/workspace
    alt workspace missing
        Web->>DB: enqueue workspace task
        Web-->>U: 202 preparing
        WK->>WK: shallow clone + sanitize snapshot
        WK->>DB: workspace ready
    end
    Web->>DB: persist user message
    Web->>A: signed internal run request
    A->>A: load Pi session + workspace tools
    loop investigation
        A->>A: read_file / search_code / list_files
        A-->>Web: SSE token/tool events
        Web-->>U: streamed answer + tool activity
    end
    A->>L: model calls via run-scoped key
    A-->>Web: done(text, sessionFile)
    Web->>DB: persist assistant message + citations
```

---

## 2. Workspace preparation

- Triggered on first chat or explicit prepare request.
- Worker creates a shallow clone of the public default branch.
- Exports a snapshot with `git archive` into `source/`; `.git` is not exported.
- Enforces per-repo and total workspace size limits.
- Stores the path/revision/size in `project_workspaces`.
- The worker mounts the workspace volume read-write; the agent mounts it
  read-only.
- A failed/too-large workspace is surfaced to the user; the chat is not silently
  answered from stale memory.

---

## 3. Agent isolation

- Separate `agent` container, private network only.
- No database URL, GitHub token, SSH key, host home, or Docker socket.
- Own `PI_CODING_AGENT_DIR`, sessions volume, and workspace mount.
- Run-scoped LLM key passed in the internal request; not stored by the agent.
- `ResourceLoader` loads no extensions, skills, prompts, themes, or context
  files from the repository.
- Tools are custom and read-only: `read_file`, `search_code`, `list_files`,
  `list_issues`, `get_issue`, `list_pull_requests`, `get_pull_request`,
  `list_releases`, `list_commits`.
- Issue/PR/release/commit data is a worker-prepared context snapshot under
  `.gitipiti-context/`; there is no live GitHub access from the agent.
- No bash, edit, write, codemode, MCP, or package installation.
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
- PostgreSQL is canonical; the Pi JSONL session file is an execution cache.
- The session file path is stored on the thread and reused for follow-up
  questions. If it is lost, a new session can be created from the summary and
  recent messages (planned fallback).
- Assistant messages are persisted by the web route from the agent's `done`
  event; the UI also streams tokens directly.
- Citations are extracted from `path:line` references for display.

---

## 5. UI behavior

- Project page has a dedicated "Ask this project" panel.
- Workspace states: missing/queued/preparing/ready/failed.
- Compact progress milestones are shown while the agent investigates; raw tool
  names, logs, and chain-of-thought are not exposed.
- Streaming tokens, stop/abort, retry, and a mobile-safe composer.
- Full-screen mode provides a minimal distraction-free chat with a close action
  and the same composer/full-screen toggle.
- Message direction uses the message's stored language, not the current UI
  locale.
- Code blocks and inline code are LTR in both locales.

---

## 6. Known limits

- One agent container for all projects; workspace-bound tools prevent normal
  cross-project reads, but per-project ephemeral containers are the hardening
  path for private/multi-user data.
- No issue/PR retrieval tool yet; chat is code/README-grounded.
- No code map/symbol index yet; search is regex + file reads.
- No formal agent eval harness yet; smoke-chat checks a real run.
- Agent session fallback reconstruction is not implemented.
