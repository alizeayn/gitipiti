# Documentation

This directory contains the official technical documentation for Gitipiti. It is
maintained alongside the code and committed to GitHub. Personal stage reports
live outside this directory in `reports/` and are intentionally not published.

## Start here

| Document | Purpose |
|---|---|
| [`product/vision-and-roadmap.md`](product/vision-and-roadmap.md) | Current-state product assessment, capability gaps, open-source readiness, and portfolio guidance. |
| [`product/final-roadmap.md`](product/final-roadmap.md) | Owner-confirmed public/private product direction, data boundaries, BYOK contribution model, and phased roadmap. |
| [`product/pr-mentor-and-open-source-learning-roadmap.md`](product/pr-mentor-and-open-source-learning-roadmap.md) | PR-analysis evidence assessment, contributor-learning design, and open-source mentorship roadmap. |
| [`../spec.md`](../spec.md) | Living product and technical specification. |
| [`../AGENT.md`](../AGENT.md) | Engineering standards, workflow, and non-negotiables. |
| [`architecture/overview.md`](architecture/overview.md) | System context, components, boundaries, data flows. |
| [`architecture/agent-chat.md`](architecture/agent-chat.md) | Chat routes, isolated agent, activity data API, persistence, and UI behavior. |
| [`architecture/discovery-and-recommendations.md`](architecture/discovery-and-recommendations.md) | Scale-ready discovery, manual intake, limits, and explainable recommendations. |
| [`architecture/performance-and-freshness.md`](architecture/performance-and-freshness.md) | Recent sorting, metadata refresh, summary lanes, and fast snapshots. |
| [`architecture/shared-pool-and-regeneration.md`](architecture/shared-pool-and-regeneration.md) | Shared summaries, owner scopes, attribution, update detection, and manual regeneration. |
| [`architecture/public-preview-and-summary-reuse.md`](architecture/public-preview-and-summary-reuse.md) | Public previews, pagination, summary policies, cache keys, and quota reservations. |
| [`ui/design-system.md`](ui/design-system.md) | Neutral design tokens, components, responsive rules, and PWA behavior. |
| [`architecture/implementation-status.md`](architecture/implementation-status.md) | Implemented-vs-target status and verified behavior. |
| [`architecture/decisions/`](architecture/decisions/) | Architecture Decision Records (ADRs). |
| [`database/schema-draft.md`](database/schema-draft.md) | Draft data model plus the implemented issue/PR activity tables. |
| [`i18n/rtl-guidelines.md`](i18n/rtl-guidelines.md) | Locale, RTL, bidi, typography, and testing rules. |
| [`ui/mobile-ux.md`](ui/mobile-ux.md) | Mobile-first UX, chat, Settings, and responsive rules. |
| [`operations/deployment.md`](operations/deployment.md) | Local and shared-server deployment, isolation, monitoring. |

## Planned documentation

The following will be completed as the corresponding components are built. Do
not create empty placeholder documents without content.

- `api/openapi.md` — generated API reference and error model.
- `development/testing.md` — detailed test strategy and fixtures.
- `operations/monitoring.md` — dashboards, alerts, and runbooks.
- `security/threat-model.md` — expanded threat model and incident response.

## Documentation conventions

- Write in English. The application UI supports English and Persian; official
  project documentation is English for international contributors.
- Use Mermaid for diagrams when it improves understanding.
- Keep commands current and copy-pasteable.
- Document decisions and tradeoffs, not only happy paths.
- Never include secrets, private server credentials, or personal data.
- Update the relevant document in the same change as the code.
- Link to ADRs when explaining an architectural choice.

## ADR index

| ADR | Title | Status |
|---|---|---|
| [0001](architecture/decisions/0001-application-stack.md) | Application stack and worker topology | Proposed |
| [0002](architecture/decisions/0002-data-and-repository-storage.md) | Data store and repository storage strategy | Proposed |
| [0003](architecture/decisions/0003-pi-agent-isolation.md) | Pi Agent isolation and tool policy | Proposed |
| [0004](architecture/decisions/0004-authentication-and-secrets.md) | Authentication and credential management | Proposed |
| [0005](architecture/decisions/0005-llm-configuration-and-background-processing.md) | LLM configuration and durable background processing | Proposed |
| [0006](architecture/decisions/0006-shared-server-isolation.md) | Shared test server isolation and deployment | Proposed |
| [0007](architecture/decisions/0007-discovery-scaling-and-recommendations.md) | Scale discovery asynchronously and personalize with explicit exploration | Accepted |
| [0008](architecture/decisions/0008-performance-and-freshness.md) | Freshness, bounded parallelism, and cached snapshots | Accepted |
| [0009](architecture/decisions/0009-shared-summary-pool-and-explicit-regeneration.md) | Shared summary pool and explicit regeneration | Accepted |
| [0010](architecture/decisions/0010-public-browse-user-ownership-and-summary-contributions.md) | Public browse, user ownership, and shared summary contributions | Proposed |
| [0011](architecture/decisions/0011-public-previews-and-reusable-summary-generation.md) | Public previews and reusable, budgeted summary generation | Accepted |
