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
