# Contributing

Read [`AGENT.md`](AGENT.md) first. It is the canonical engineering standard for
this repository.

## Workflow

1. Pick or open an issue describing the change.
2. Create a short-lived branch (`feat/...`, `fix/...`, `docs/...`).
3. Implement in small, coherent commits using Conventional Commits.
4. Add tests that genuinely verify the behavior; do not chase coverage numbers.
5. Update the relevant docs under `docs/`.
6. Run `pnpm typecheck`, `pnpm test`, and `pnpm build`.
7. Open a pull request with a clear description and evidence of verification.

The private `reports/` directory is intentionally not published and should not be
included in pull requests. Never commit `.env` files, API keys, server
credentials, or generated data.

## Current demo shortcuts

The demo uses a custom single-owner auth adapter, startup SQL schema, and a
`SKIP LOCKED` worker. Chat activity data is synchronized by the worker into
PostgreSQL and read by the agent through an authenticated internal API. These are documented in
[`docs/architecture/implementation-status.md`](docs/architecture/implementation-status.md)
and are not the final architecture. Do not build new features on a shortcut
without checking the target design first.
