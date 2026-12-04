# PR Mentor and Open-Source Learning — Technical Assessment and Roadmap

| Field | Value |
|---|---|
| Status | Assessment completed; no PR-analysis feature code implemented yet |
| Baseline | v0.8.0 |
| Scope | Current GitHub/PR retrieval, storage, agent tools, evidence model, contributor learning, and implementation sequencing |
| Related | [`final-roadmap.md`](final-roadmap.md), [`agent-chat.md`](../architecture/agent-chat.md), [`schema-draft.md`](../database/schema-draft.md) |

## 1. Executive assessment

Gitipiti can already answer **lightweight PR questions**: recent PR lists, title/body, author, state, labels, merge time, URL, and the current source snapshot. The v0.8 mentor prompt improves how those facts are synthesized.

It **cannot yet reconstruct and teach a contribution**. The current response to “check recent merged PRs and explain how they implemented their changes” is necessarily partly an interpretation of:

- PR descriptions;
- the **current** repository source, which may contain later changes;
- whatever code happens to be in the prepared workspace.

The actual PR diff, the commits that constituted the contribution, the review discussion, the linked issue, and the CI evidence are not available to the agent. This is a product and evidence gap, not a prompt problem.

The recommendation is **not** to build a separate PR subsystem. Extend the existing worker, PostgreSQL cache, internal data API, and Pi Agent with a bounded, on-demand **PR evidence cache** and a PR-specific mentor contract.

## 2. Current architecture audit

### 2.1 What is retrieved and stored

| Data | Current source | Stored | Available to agent |
|---|---|---|---|
| PR list/title/body | GitHub REST list endpoint, 5 pages × 100 | `pull_requests` | `list_pull_requests`, `get_pull_request` |
| PR author | PR list `user.login` | `pull_requests.author` | Yes |
| PR state/draft/merged timestamps | PR list | `pull_requests` | Yes |
| Labels | PR list | `labels` JSONB | Yes |
| Additions/deletions/changed files | Attempted from list endpoint | Columns exist, but audit found **0 rows with `changed_files > 0`** | Not reliably |
| Diff / patches | Not fetched | None | No |
| Commits in PR | Not fetched | None | No |
| Reviews | Not fetched | None | No |
| Review comments | Not fetched | None | No |
| Issue/PR conversation comments | Not fetched | None | No |
| Linked issue relationships | Not fetched | None | No |
| Base/head SHA | Not stored | None | No |
| Merge commit / merged-by | Not stored | None | No |
| Author association / maintainer role | Not stored | None | No |
| CI/check status | Not fetched | None | No |
| Current source | Cached workspace snapshot | Files only; no `.git` | `read_file`, `search_code`, `list_files` |
| Git history | Shallow bare mirror, depth 1 | Not exposed | No |
| Contributor aggregate | None | None | No |
| Evidence cards | Extracted `path:line` only | `chat_messages.citations` | Text/UI only |

The audit snapshot at v0.8.0 found **11 repositories with synchronized PR rows** out of 1,431 projects, 5,500 stored PRs (3,244 merged), and 13 prepared workspaces. Most projects therefore have no PR data at all until activity sync runs.

The `pull_requests` schema contains `review_decision`, but it is never populated. `fetchRepoReleases` and `fetchRepoCommits` exist, but are not wired into the activity path, and the agent’s release/commit tools were removed because they had no trusted producer.

### 2.2 Repository indexing and code retrieval

- `prepareWorkspace` clones a **depth-1, single-branch bare mirror**, exports a sanitized snapshot with `git archive`, and mounts only that snapshot read-only into the agent.
- `.git` is not exported; the agent cannot run `git log`, `git diff`, `git show`, or inspect parents.
- `search_code` is bounded (10 s, 2,500 files, 500 KB/file), but it is a regex scan of current files, not a symbol graph or historical index.
- The workspace is the **resulting state**, not the PR state.
- The mirror exists only in the worker volume; the agent has no git access.

### 2.3 Agent and evidence model

Current tools:

`read_file`, `search_code`, `list_files`, `list_issues`, `get_issue`, `list_pull_requests`, `get_pull_request`.

There is no tool for:

- PR files/diff;
- PR commits;
- reviews or review comments;
- linked issues;
- CI/check status;
- contributor activity;
- contribution readiness.

Citations are currently extracted from prose as `path:line` only. A GitHub PR URL, commit SHA, review comment, or issue URL in the answer is not represented as a typed, inspectable source card. The UI groups path:line chips under **Sources**; it cannot distinguish code evidence from PR or review evidence.

### 2.4 Why the example answer feels incomplete

The agent can say “the PR changed X” only from the PR description and current code. It cannot reliably distinguish:

- what the contributor originally changed;
- what reviewers requested;
- what was later modified on the branch or after merge;
- what the merged result looks like now;
- which test or CI result validated it;
- which issue the PR closed;
- who authored, reviewed, approved, and merged it.

That is the central blocker.

## 3. Evidence hierarchy for PR work

The PR mentor must use this order of authority:

1. **PR diff and changed-file patches at the recorded base/head SHAs.**
2. **PR commits** (authors, messages, order, parents).
3. **Review timeline, review comments, and conversation comments**, with actors and timestamps.
4. **Linked issues and their discussion.**
5. **CI/check runs/statuses** tied to the PR head SHA.
6. **Current source** as the resulting architecture and a way to inspect surrounding code.
7. **Cached summary** only as orientation, never as proof of a PR change.

The prompt must explicitly say that current source is secondary for reconstructing the contribution. If the diff is truncated or unavailable, the answer must say so rather than filling the gap from current source.

Actors must remain distinct:

- PR author;
- commit author/committer;
- reviewer;
- commenter;
- merger;
- maintainer/author association where GitHub supplies it.

## 4. Target architecture (incremental, not a new subsystem)

### 4.1 Separate lightweight PR discovery from deep analysis

**Lightweight discovery** stays in the existing activity lane:

- PR list, title/body, author, labels, state, merge time, URL;
- correct change stats from the PR detail endpoint;
- base/head SHA, merged-by, merge commit, author association, counts.

**Deep analysis** is a separate on-demand task for selected PRs only:

- files/patches;
- commits;
- reviews and comments;
- linked issues;
- check status;
- bounded diff and evidence storage.

This avoids making every activity sync expensive and preserves the current fast chat/workspace lane.

### 4.2 Reuse the existing durable worker

Add a `pr_analysis` task type to `processing_tasks`; do not introduce a new queue service.

- Dedup key: `pr-analysis:<project>:<number>:<head_sha>`.
- Priority above summary/backfill but below interactive chat and workspace.
- Lease + retry with the existing error classification.
- Store `analysis_status` and `analysis_head_sha` on the PR row.
- Resumable after provider/rate-limit failure.
- Bounded calls per task and an explicit GitHub API budget.

The agent’s tool should be able to ask for an analysis and wait for a bounded period (for example 10–20 s), then return cached/partial data with a truthful status if still running.

### 4.3 Add normalized PR evidence tables

Keep `pull_requests` as the lightweight index and add normalized child records:

| Table | Purpose |
|---|---|
| `pull_request_files` | path, status, additions/deletions, patch, previous path, blob URLs |
| `pull_request_commits` | SHA, author/committer logins and names, message, parents, date, URL |
| `pull_request_reviews` | review ID, state, author, body, submitted commit, URL |
| `pull_request_review_comments` | review comment ID, path/line/side, author, body, diff hunk, reply parent, URL |
| `issue_comments` | issue/PR conversation comments, author, body, timestamps, URL |
| `pull_request_issue_links` | PR ↔ issue relation and relation type |
| `pull_request_checks` | check name/status/conclusion or status context, head SHA |
| `contributor_repo_stats` (later) | repository-scoped observable contribution aggregates |

Add to `pull_requests`:

- `base_ref`, `head_ref`, `base_sha`, `head_sha`;
- `merge_commit_sha`, `merged_by`;
- `author_association`;
- `comments_count`, `reviews_count`, `commits_count`, `files_count`;
- `analysis_status`, `analysis_head_sha`, `analysis_updated_at`, `analysis_error`.

Large raw diffs should be capped and optionally placed in a compressed file/object rather than unbounded JSONB. Store per-file patches for normal PRs; retain a raw diff only within a size limit.

### 4.4 Retrieval endpoints

Internal, token-authenticated endpoints (agent remains GitHub-free):

- `GET /api/internal/repos/:id/pulls/:number/analysis` — cached normalized analysis and freshness.
- `POST /api/internal/repos/:id/pulls/:number/analysis` — idempotently ensure analysis; returns 202 + status or cached 200.
- `GET /api/internal/repos/:id/contributors/:login` — repository-scoped observable contribution sample.
- Existing issue/PR list endpoints remain lightweight.

The agent tool can combine “ensure + wait bounded + return evidence” so one tool call is enough. It must never receive a GitHub token.

### 4.5 Agent tools

Proposed additions:

- `analyze_pull_request` — returns cached PR evidence: description, actors, base/head, files/patched hunks, commits, reviews, comments, linked issues, check status, freshness, and gaps.
- `list_pr_reviews` / `list_pr_commits` only if the aggregate would exceed context limits.
- `list_contributor_activity` — bounded repository-scoped PR sample and affected areas.
- `find_related_issues` — linked/related issues with live state.
- `get_pull_request_checks` — CI evidence, if available.

All tools must cap output and tell the agent when data is truncated, stale, or missing.

### 4.6 PR-specific response contract

For a deep PR analysis, the prompt should require a coherent report with these sections (or clearly marked omissions):

1. Problem
2. Context in the architecture
3. Root cause / motivation
4. Investigation
5. Implementation (diff-first)
6. Technical decisions
7. Alternatives and trade-offs
8. Testing and CI evidence
9. Code review and maintainer feedback
10. Outcome and what changed after merge
11. What a contributor can learn
12. A practical next step (files/workshops/issues)

The answer must label:

- verified facts;
- reasonable technical inference;
- unavailable evidence.

It should not claim a test passed because a test file changed, nor claim a design reason that exists only in the contributor’s head. It can explain what the diff and review record support.

### 4.7 Contributor learning

Use repository-scoped observable evidence:

- PRs authored, merged/closed, labels, areas from changed paths;
- review iterations and response patterns;
- tests/docs included;
- files/modules repeatedly touched;
- review comments received and addressed (when fetched).

Avoid skill ratings, personality claims, or “this person is a senior engineer.” Present a **sample window** with counts and limitations. A contributor analysis should say “in the observed sample” rather than making a global judgment.

### 4.8 Connection to contribution

After analysis, generate a contribution brief only from verified context:

- modules/files to study;
- related issues, with current state checked;
- prerequisites from docs/CI/tests;
- a small implementation plan;
- test/documentation expectations;
- a PR preparation checklist;
- questions to ask maintainers.

Do not claim an issue is beginner-friendly or available from a label alone. Re-check state, assignment, linked PR, and recency.

## 5. Retrieval efficiency and latency

### Recommended budgets

| Operation | Budget |
|---|---|
| Lightweight PR discovery | 1 list request per page; correct stats from detail only for selected PRs |
| Deep analysis per PR | 8–12 GitHub calls typical; hard cap 20 |
| Deep analyses per question | 3 default, 5 maximum |
| Changed files fetched | 300 default, 1,000 hard cap |
| Commits/reviews/comments | 100 each default; explicit truncation |
| Diff per PR | 1 MB default, 4 MB hard cap |
| Cache TTL | 24 h for active PRs; 30 days for merged unchanged heads |
| Warm analysis response | <300 ms from PostgreSQL |
| Cold one-PR analysis | target <15 s typical, visible progress and truthful partial result |

### Cache rules

- Key by PR number + head SHA + `updated_at` + analysis version.
- Reuse nothing if the head SHA changed.
- Re-fetch only changed sections when possible.
- Store `analysis_status` and last successful sync.
- Do not clone/index the full repository or fetch all historical commits.
- Use the existing workspace for current code; fetch exact before/after blobs only for files selected from the diff when necessary.
- Use ETag/If-None-Match and a shared GitHub budget guard for detail calls.

### Latency model

- A GitHub PR detail call and a file-list call dominate cold analysis; review/comment pagination is secondary.
- A cache hit should be one database aggregate query, not an agent-side repository scan.
- The agent should call `analyze_pull_request` after listing PRs, not attempt to reconstruct diffs from current files.
- If the analysis is still running, the answer should say “analysis queued/in progress” and offer the PR link; it must not invent the diff.

## 6. Roadmap

### Phase P0 — Evidence contract and lightweight PR enrichment (essential)

**Objective:** Make PR identity and basic facts trustworthy before adding depth.

- Extend `pull_requests` with base/head, merge commit, merged-by, author association, counts, analysis status.
- Fetch correct stats from PR detail for selected PRs; do not trust list-endpoint stats.
- Add `pr_analysis` task type, dedup/key semantics, status, lease and retry.
- Add internal cached-analysis endpoints and typed evidence DTOs.
- Add fixtures for merged, closed, draft, bot-authored, squash-merged, and missing-data PRs.
- Document actor distinctions and freshness.

**Exit:** five selected merged PRs have accurate authors, base/head, merge commit, change stats, and explicit analysis state; no duplicate deep work.

### Phase P1 — On-demand deep PR evidence (essential)

**Objective:** Retrieve the actual contribution, not just its title and current result.

- Fetch files/patches, commits, reviews, review comments, issue comments, linked issues, and check runs for selected PRs.
- Store bounded normalized records with provenance and truncation flags.
- Implement cache invalidation by head SHA; add ETag and API budget limits.
- Display queued/ready/partial/failed analysis states through existing progress events.
- Ensure current source is only supplementary evidence.

**Exit:** a PR analysis can reconstruct the original diff and actors; no full-repository clone or re-index is required; cold/warm latency meets the budget.

### Phase P2 — PR mentor agent and evidence UI (essential differentiator)

**Objective:** Turn the evidence into a teaching response.

- Add `analyze_pull_request`, contributor, related-issue, and check tools.
- Add PR-specific prompt contract and actor/evidence rules.
- Extend `chat_messages.citations` or add `evidence` to typed kinds: code, PR, commit, review, test, issue, CI.
- Group Sources by kind and link to GitHub.
- Add agent evaluations for diff-first reasoning, truncated diffs, later source changes, missing reviews, and actor confusion.

**Exit:** answers reconstruct a PR, distinguish verified/inferred/unavailable facts, and cite typed evidence; a reader can trace the contribution and learn from it.

### Phase P3 — Contributor journey (differentiator, bounded)

**Objective:** Help users learn from how contributors work without judging people.

- Repository-scoped contributor sample: PRs, areas, test/doc habits, review iterations, outcomes.
- Link to PRs and commits rather than labels of ability.
- Add sample-window/disclaimer language and privacy rules.
- Add aggregate performance tests for large contributors.

**Exit:** contributor summaries are reproducible from stored evidence and explicitly bounded.

### Phase P4 — Contribution pathway (product goal)

**Objective:** Move from understanding to a responsible next step.

- Related issues with current state/assignment/linked PR checks.
- Prerequisites, files/tests, contribution docs, and a practical plan.
- High-quality PR checklist and review etiquette.
- No automatic comments, claims, or GitHub writes.

**Exit:** a user can move from a PR lesson to a verified contribution plan without unsupported claims.

### Phase P5 — Hardening and evaluation (release gate)

- GitHub rate-limit/ETag budget, retention and deletion, storage caps.
- Integration tests with recorded PR fixtures; on-demand task recovery.
- Latency/backpressure benchmarks.
- Security tests for prompt injection in PR bodies/comments/review text.
- Accessibility/mobile evidence layout.
- Agent eval: actor attribution, diff provenance, unavailable-data refusal, no invented tests/CI.

**Exit:** measured evidence, no green-washing, bounded API cost, and a release-ready PR mentor.

## 7. Essential vs optional

**Essential**

- PR detail/base/head/merge actors.
- Diff-first evidence and commits.
- Reviews/comments/linked issues/check status.
- Typed evidence and actor separation.
- PR-specific prompt and truthful unavailable states.
- On-demand cache, no full repo history.

**Valuable but later**

- Contributor aggregate views.
- Contribution briefs.
- Cross-repository contributor history.
- Full text of CI logs; check-run status is enough initially.

**Avoid**

- A new microservice/queue just for PRs.
- Full-history clones or embedding indexing of every repository.
- Inferring a contributor’s ability or personality.
- Claiming tests passed from changed test files.
- Automatic PR writing/commenting.
- A generic “analyze everything” batch that burns rate limits.

## 8. Verification criteria

- A fixture PR with a linked issue, 3 commits, 2 reviews, inline comments, and a changed test has a complete evidence record.
- A squashed PR and a PR with a force-pushed head are handled correctly.
- A PR whose current source has later changes still explains the original diff, and labels the current result as later state.
- Missing reviews/checks/diffs are reported as unavailable, not invented.
- Authors, reviewers, committers, and mergers are distinct in both evidence and prose.
- Warm cached analysis returns <300 ms; cold one-PR analysis stays within budget and reports progress.
- Repeated requests do not duplicate GitHub calls or analysis tasks.
- Rate-limit/ETag behavior is observable and recoverable.
- A hand-reviewed sample of PR answers has zero unsupported claims about tests, causes, or review outcomes.

## 9. Decisions needed before P0/P1

1. **Default sample size:** analyze 3 recent merged PRs per question and cap at 5, or make it explicit in the UI? Recommended: 3 default, 5 hard cap.
2. **Analysis trigger:** automatic on a PR question, or an explicit “Analyze PR” action? Recommended: automatic for a specific PR, bounded batch for “recent merged PRs.”
3. **PR surface:** chat-only or a dedicated PR detail page? Recommended: chat plus an evidence panel first; no new page until usage proves it.
4. **Contributor scope:** repository-only first, cross-repository later? Recommended: repository-only.
5. **CI evidence:** check-run/status summary only, with logs later? Recommended: summary only in P1; logs are a separate retention/privacy decision.

No PR-analysis feature code has been implemented as part of this assessment. The next increment should be P0 plus the P1 cache skeleton, reviewed before exposing PR deep analysis in the public product.
