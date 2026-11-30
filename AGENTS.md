# AGENTS.md

This repository's canonical engineering standards and operating instructions are
in [`AGENT.md`](AGENT.md). Pi loads this file automatically as a project context
file; read `AGENT.md` before making any change.

Key non-negotiables:

- The app runs its own isolated Pi Agent. Never use the host's `~/.pi` install.
- The shared test server must not be disturbed. Use the dedicated, resource-limited
  Compose project and existing nginx; do not bind ports 80/443.
- Tests must genuinely verify behavior; no green-washing.
- Persian/English RTL, mobile UX, documentation, reports, and release discipline
  are part of every stage.
- Never commit `.env`, credentials, `reports/`, or personal data.

See [`spec.md`](spec.md), [`docs/`](docs/), and the latest report in `reports/`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
