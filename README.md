# Gitipiti

> An evidence-led guide to open-source projects and a private workspace for learning how to contribute.
> The current app is a single-owner demo with public repository previews; full accounts and public summary publication are the target direction.

Gitipiti collects candidates from GitHub Trending, Explore, Search, and manual
repository intake into a personal catalog. It generates bilingual first-pass
profiles and provides project-scoped chat grounded in a read-only source
snapshot and synchronized issue/PR metadata. The longer-term goal is to help
developers understand how projects evolve and find a thoughtful way to
contribute; evidence-linked profiles, deeper community history, and actionable
contribution discovery remain active product gaps.

## Status

**v0.8.0 — coherent, mentor-style repository answers (demo live).**
The app now includes:
- anonymous repository-preview browsing, with summaries and AI tools gated behind an account;
- server-side cursor pagination beyond the previous 500-project display cap;
- opt-in manual/automatic summary generation with monthly task limits;
- revision-, prompt-, schema-, and input-hash-based shared summary reuse before any LLM call;
- single-owner authentication;
- asynchronous discovery across GitHub Trending, Explore, and topic/rising-repository Search with bounded metadata concurrency and incremental new-project intake;
- manual repository intake by URL through the same durable analysis pipeline;
- GitHub created/updated metadata, recent-first and newest-first feeds, and background metadata refresh;
- owner-scoped saved repositories with a dedicated Saved collection;
- a shared repository/summary pool with summary version and model attribution, explicit manual regeneration, and no automatic token spend on repository pushes;
- a GitHub-inspired neutral design system, compact mobile dock, and installable standalone PWA;
- parallel summary groups, two summary workers, quick partial profiles, and summary backfill;
- cached bare mirrors, versioned snapshots, async activity sync, update checks, and warm agent runtime reuse;
- an explainable recommendation score built from likes/dislikes, project features, freshness, quality, and deliberate exploration;
- a redesigned Discover surface with a taste profile, source filters, progressive feed, discovery status, and manual-add flow;
- bilingual English/Persian project summaries generated with OpenCode Go +
  MiMo V2.6 Flash;
- project detail pages, feedback, mobile-first layout, light/dark themes;
- owner-managed LLM API key and per-purpose model settings (encrypted at rest);
- a durable background worker for summaries, repository snapshots, and
  issue/pull-request synchronization into PostgreSQL;
- a dedicated `/chat` section with a sidebar, searchable project switcher,
  suggested prompts, and an immersive `/chat/[id]` conversation;
- an isolated Pi Agent service with read-only workspace tools and authenticated
  access to the synchronized issue/PR data layer, project-scoped sessions,
  streaming answers, path:line citations, and compact progress milestones;
- a quiet, ChatGPT-like conversation surface with scroll anchoring, a jump-to-
  latest control, sanitized Markdown, language-labeled code blocks, and
  responsive tables.

Still incomplete: scheduled discovery runs, historical star-velocity snapshots,
versioned migrations, pg-boss, full multi-user accounts, multi-repository
sandbox containment, and the full committed Playwright/agent-eval suite. See the
private `reports/` directory for detailed stage reports.

The canonical demo is <https://gitipiti.alizeynali.ir>.

## What the product will do

- **Daily discovery** — collect GitHub trending and newly rising repositories,
  rank them for the user, and explain why each one is interesting.
- **Evidence-backed profiles** — structured summaries covering purpose,
  maintainers, project stage, traction, technology stack, and architecture,
  with links to the underlying evidence.
- **Project-scoped chat** — a dedicated conversation and memory per project,
  grounded in the repository's actual code, issues, pull requests, and commits.
- **Code investigation** — an isolated Pi Agent runtime that reads the real
  source instead of relying on model memory or stale summaries, with read-only
  workspace tools and path:line citations.
- **Personalization** — like/dislike feedback and a transparent,
  explainable recommendation score that improves over time.
- **Contribution opportunities** — identify promising projects and concrete
  issues where an outside contributor can have a meaningful impact.
- **Bilingual UI** — English and Persian, with first-class RTL, bidirectional
  text handling, and typography. Persian uses a self-hosted Persian face with
  system fallback.
- **Installable PWA** — fast, responsive, offline-capable shell, and a clean
  mobile experience designed for touch, not a compressed desktop layout.
- **Owner-managed LLM settings** — add or replace the OpenCode Go API key, pick
  per-purpose models (discovery/summarization vs chat/agent), and resume work
  after a key or credit problem, all from desktop or mobile Settings.

## Proposed stack

| Layer | Choice | Status |
|---|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 | Implemented demo |
| Backend | Next.js route handlers + TypeScript domain packages + worker service | Implemented demo |
| Database | PostgreSQL 18 now; Drizzle ORM + pg-boss planned | Partial |
| Agent runtime | Project-owned, container-isolated Pi Agent (pinned npm package) | Implemented demo |
| LLM | OpenCode Go; default model MiMo V2.6 Flash (`mimo-v2.6-flash`) | Implemented demo |
| Agent | Pi Agent in a dedicated container, read-only workspace tools, thinking level `medium` | Implemented |
| Auth | Single-owner password/session now; Better Auth planned | Implemented demo |
| Deployment | Docker Compose on the shared test server, isolated network/volumes, resource limits, existing nginx | Implemented demo |
| PWA | Standalone manifest, service worker, iOS metadata, safe-area viewport | Implemented demo |
| Testing | Vitest + HTTP/chat/discovery smoke; benchmark tooling; Testcontainers/Playwright/agent evals planned | Partial |

All proposed decisions, alternatives, and open questions are recorded in
[`spec.md`](spec.md) and the [architecture decision records](docs/architecture/decisions/).

## Repository layout

```text
.
├── LICENSE                     # MIT license for project source/documentation
├── spec.md                     # Living product and technical specification
├── AGENT.md                    # Engineering standards and agent instructions
├── AGENTS.md                   # Pi context-file compatibility pointer
├── docs/                       # Official technical documentation (published)
│   ├── architecture/           # System architecture and ADRs
│   ├── product/                # Product assessment and final roadmap
│   ├── database/               # Data model and schema notes
│   ├── i18n/                   # Locale, RTL, and bidi guidelines
│   ├── operations/             # Deployment and runbooks
│   └── ...
├── reports/                    # Personal stage reports (intentionally ignored)
└── what-i-want.md              # Original requirements brief (local only)
```

`reports/` and `what-i-want.md` are excluded from Git. Official documentation
under `docs/` is maintained and published with the project.

## Repository

<https://github.com/alizsudo/gitipiti>

See [`CHANGELOG.md`](CHANGELOG.md) for release notes.

## Documentation

- [Project specification](spec.md)
- [Engineering standards](AGENT.md)
- [Documentation index](docs/README.md)
- [Development setup](docs/development/setup.md)
- [Architecture overview](docs/architecture/overview.md)
- [Architecture decisions](docs/architecture/decisions/)
- [Database draft](docs/database/schema-draft.md)
- [Internationalization and RTL guidelines](docs/i18n/rtl-guidelines.md)
- [Mobile UX guidelines](docs/ui/mobile-ux.md)
- [Deployment and operations](docs/operations/deployment.md)
- [Implementation status](docs/architecture/implementation-status.md)
- [Product assessment](docs/product/vision-and-roadmap.md)
- [Final proposed product roadmap](docs/product/final-roadmap.md)
- [PR mentor assessment and roadmap](docs/product/pr-mentor-and-open-source-learning-roadmap.md)

## Development

See [`docs/development/setup.md`](docs/development/setup.md) for local
PostgreSQL, environment files, the web/worker/agent processes, and tests. Do not
assume a local `pi` installation is part of this project: the application runs
its own pinned Pi Agent inside its own container.

## Contributing and security

Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a pull request. Never
publish credentials, repository contents from private sources, or generated
reports. Report security issues through [`SECURITY.md`](SECURITY.md).

## License

The project's source code and documentation are licensed under the [MIT
License](LICENSE). This does not grant rights to third-party GitHub content,
repository snapshots, or user-submitted code.
