# Gitipiti

> A personal GitHub intelligence and open-source contribution workbench.
> Working name; branding is not final.

Gitipiti watches GitHub trends, builds evidence-backed profiles of interesting
repositories, and provides a project-scoped chat that can inspect the real
source code, issues, and pull requests. Over time it learns which projects are
worth your attention and helps you find places where a contribution would
actually matter.

## Status

**Stage 2 — Isolated Pi Agent and code-grounded project chat (demo live).**
The app now includes:
- single-owner authentication;
- GitHub Trending discovery with a Search API fallback;
- bilingual English/Persian project summaries generated with OpenCode Go +
  MiMo V2.6 Flash;
- project detail pages, feedback, mobile-first layout, light/dark themes;
- owner-managed LLM API key and per-purpose model settings (encrypted at rest);
- a durable background worker for summaries and repository snapshots;
- a dedicated, isolated Pi Agent service with read-only workspace and issue/PR
  tools, project-scoped chat sessions, streaming answers, path:line citations,
  compact progress milestones, and a full-screen chat mode.

Still incomplete: Explore topics, star-velocity snapshots, personalized ranking,
Drizzle migrations, pg-boss, Better Auth, PWA offline support, and the full
Playwright/agent-eval suite. See the private `reports/` directory for the
detailed stage report. The temporary deployment hostname is intentionally not
recorded in this public repository.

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
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 | Proposed |
| Backend | Next.js route handlers + TypeScript domain packages + worker service | Proposed |
| Database | PostgreSQL 18, Drizzle ORM, pg-boss job queue | Proposed |
| Agent runtime | Project-owned, container-isolated Pi Agent (pinned npm package) | Implemented demo |
| LLM | OpenCode Go; default model MiMo V2.6 Flash (`mimo-v2.6-flash`) | Implemented demo |
| Agent | Pi Agent in a dedicated container, read-only workspace tools, thinking level `medium` | Implemented |
| Auth | Single-owner password/session now; Better Auth planned | Implemented demo |
| Deployment | Docker Compose on the shared test server, isolated network/volumes, resource limits, existing nginx | Proposed |
| PWA | Serwist + Next.js manifest | Proposed |
| Testing | Vitest, Testcontainers, Playwright, MSW, agent eval suite | Proposed |

All proposed decisions, alternatives, and open questions are recorded in
[`spec.md`](spec.md) and the [architecture decision records](docs/architecture/decisions/).

## Repository layout

```text
.
├── spec.md                     # Living product and technical specification
├── AGENT.md                    # Engineering standards and agent instructions
├── AGENTS.md                   # Pi context-file compatibility pointer
├── docs/                       # Official technical documentation (published)
│   ├── architecture/           # System architecture and ADRs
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

<https://github.com/alizeayn/gitipiti>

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

## Development

Development setup will be added in Stage 1, together with the monorepo
scaffold, Docker Compose environment, database migrations, authentication,
i18n shell, CI, and the first end-to-end tests. Do not assume a local `pi`
installation is part of this project: the application runs its own pinned Pi
Agent inside its own container.

## Contributing and security

Contribution guidelines, the code of conduct, the security policy, and the
license will be finalized in Stage 1. Until then, do not publish credentials,
repository contents from private sources, or generated reports.

## License

TBD. A license must be chosen before the repository is made public.
