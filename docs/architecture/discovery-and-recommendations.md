# Discovery and Recommendations

| Field | Value |
|---|---|
| Status | Implemented Stage 4 demo |
| Related | [ADR-0007](decisions/0007-discovery-scaling-and-recommendations.md), [`spec.md`](../../spec.md) §5.1/§5.5 |

## 1. Discovery flow

```mermaid
sequenceDiagram
    participant U as Owner
    participant Web as Next.js
    participant DB as PostgreSQL
    participant WK as Worker
    participant GH as GitHub

    U->>Web: Discover / Add repository
    Web->>DB: insert discovery_run (queued)
    Web->>DB: insert discovery/manual task (durable)
    Web-->>U: 202 + run id
    WK->>DB: claim highest-priority task
    WK->>GH: Trending / Explore / Search
    WK->>GH: metadata with bounded concurrency
    WK->>DB: upsert projects + discovery_events
    WK->>DB: refresh recommendation scores
    WK->>DB: queue summaries within budget
    WK->>DB: finish run + counts/errors
    U->>Web: poll run status / project feed
```

### Sources

| Source | Adapter | Notes |
|---|---|---|
| Trending | `github.com/trending?since=daily` | HTML, up to 25 repositories |
| Explore | `github.com/explore` | HTML repository cards |
| Rising Search | GitHub Search API | recently created repositories with stars |
| Topic Search | GitHub Search API | rotating topics, recent pushes, stars |
| Manual | repository URL | worker fetches canonical metadata |

Candidates are deduplicated case-insensitively. The candidate selector sorts
unseen names first, then by source priority and source rank, so each run can add
new projects rather than repeatedly spending its budget on the same known set.

### Backpressure and limits

| Env | Default | Purpose |
|---|---|---|
| `DISCOVERY_CANDIDATE_LIMIT` | 120 | Maximum candidates per run; clamped 12–400 |
| `DISCOVERY_METADATA_CONCURRENCY` | 4 | Parallel GitHub metadata calls; 1–8 |
| `DISCOVERY_SUMMARY_BUDGET` | 20 | Maximum summaries queued per run |
| `DISCOVERY_MAX_PENDING_SUMMARIES` | 120 | Stop queueing summaries when the backlog is full |
| `DISCOVERY_SEARCH_TOPICS` | 4 | Rotating topic queries per run |
| `DISCOVERY_SEARCH_PER_PAGE` | 50 | Results per topic query |
| `DISCOVERY_SEARCH_PAGES` | 1 | Pages per topic query |
| `DISCOVERY_TOPICS` | built-in pool | Comma-separated topic pool |
| `DISCOVERY_MIN_INTERVAL_SECONDS` | 20 | Cooldown between automatic runs |

Discovery tasks have priority 500 and manual intake priority 600, ahead of
normal summaries. Workspace preparation uses a 15-minute lease; metadata and
activity requests have explicit HTTP timeouts.

### Data

- `projects.sources` records every source that has seen a repository;
  `projects.is_manual` and `source='manual'` preserve explicit intake.
- `discovery_runs` stores trigger, limit, source health, counts, deferred
  summaries, timestamps, and errors.
- `discovery_events` stores the per-run source/rank/new evidence.
- `processing_tasks` now supports nullable project IDs, JSON payloads, and
  priority. Discovery and manual tasks have no project before enrichment.

## 2. Recommendation model

The scorer is deterministic, explainable, and deliberately lightweight:

1. **Features**: language, up to 12 topics, description words, English summary
   words, and source provenance.
2. **Interest profile**: positive/negative feature weights from likes and
   dislikes, decayed by project age. Languages and topics are tracked separately
   so reasons can mention them.
3. **Signals**:
   - affinity: cosine similarity to the weighted profile;
   - exploration: unfamiliar feature/topic/language mass;
   - quality: log-scaled stars;
   - freshness: recent pushes;
   - trending: stars gained and Trending provenance.
4. **Score**: weighted affinity + exploration + quality + freshness + trending,
   with a penalty for negative similarity. Scores are bounded 0–100.
5. **Anti-bubble ordering**: `balancedRank` interleaves roughly one exploration
   project every four positions when unfamiliar projects exist. It never drops
   familiar projects; it changes presentation order.
6. **Explanation**: each project stores reasons and matched signals. The UI shows
   a match pill only when there is positive feature evidence, plus a "Room to
   explore" marker for exploration slots.

No language is filtered. A user who likes six Python projects still sees
TypeScript, Shell, Rust, and other projects; familiar projects may rank higher,
but unfamiliar ones remain in the visible feed.

## 3. Limitations

- Scores are heuristic, not learned embeddings or a click model.
- Explicit feedback is the only personalization signal; views and dwell time are
  not collected.
- Discoveries are owner-triggered; scheduling is a future increment.
- GitHub activity sync for large repositories can take several minutes; the
  worker lease and request timeouts protect the queue but do not make it faster.
