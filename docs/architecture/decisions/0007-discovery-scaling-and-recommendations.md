# ADR-0007: Scale discovery asynchronously and personalize with explicit exploration

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-11-30 |
| Related | [`spec.md`](../../../spec.md) §5.1, §5.5, §9.4; ADR-0005 |

## Context

The Stage 3 demo collected at most 12 Trending/Search candidates and enriched
them sequentially inside the web request. It had no manual intake, no Explore
adapter, and no ranking model beyond trending rank and recency. The next product
stage needs:

- several hundred collected projects over time;
- safe, bounded API and LLM usage on a shared 3.7 GB host;
- new projects to be picked up on repeated runs;
- a manual "add this repository" path;
- personalization that learns from likes/dislikes without hiding unfamiliar
  technologies.

## Decision

1. **Discovery is durable background work.** The web route creates a
   `discovery_runs` row and a `processing_tasks` row, then returns 202. A worker
   task collects normalized candidates, enriches metadata with a bounded
   concurrency pool, upserts projects/events, refreshes ranking, and queues a
   limited number of summaries. Repeated runs prioritize unseen candidates.
2. **Sources share one adapter contract.** Trending HTML, Explore HTML, and
   Search (rising and rotating topics) produce the same `TrendingCandidate`
   shape. Source failures are recorded individually; they do not fail the run.
3. **Backpressure is explicit.** Candidate count, metadata concurrency, summary
   budget, pending-summary ceiling, source count, and minimum run interval are
   environment-configurable and clamped. Discovery/manual tasks have higher
   queue priority than summaries. Manual intake is an explicit owner action and
   always queues one summary.
4. **Manual intake uses the same pipeline.** A public GitHub URL is validated,
   converted into a manual discovery run, fetched by the worker, and analyzed
   like an automatically discovered repository.
5. **Ranking is an explainable heuristic, not a hidden filter.** Features are
   language, topics, description/summary keywords, feedback polarity, freshness,
   quality, and trending signal. Cosine profile affinity is combined with an
   exploration component. A deterministic interleaving reserves roughly one in
   four feed positions for projects outside the user's familiar language/topic
   set. Every score carries reasons and matched signals; there is no hard
   language exclusion or model-generated opaque ranking.
6. **No new infrastructure.** The existing PostgreSQL task queue is retained;
   pg-boss remains a future target. No vector database or external ranking
   service is introduced for this stage.

## Consequences

- Discovery can run for minutes; it is observable through run rows and source
  progress, and is protected by a longer task lease and HTTP timeouts.
- The collection can grow faster than LLM summaries. Pending projects remain
  visible and are backfilled within the summary budget on later runs.
- Recommendations are transparent but intentionally simple. A future embedding
  or learned ranker can replace the scoring function behind the same
  explanation contract.
- The feed deliberately includes unfamiliar stacks, even when familiar projects
  score higher. This is a product decision, not an incomplete filter.
- Scheduled discovery is not included in this ADR; the current trigger is owner
  initiated.
