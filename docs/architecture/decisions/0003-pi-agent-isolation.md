# ADR-0003 — Pi Agent Isolation and Tool Policy

- **Status:** Proposed
- **Date:** 2026-11-30
- **Deciders:** Project owner
- **Related:** [`spec.md`](../../../spec.md) §12; [`background-processing.md`](../background-processing.md); [Pi containerization docs](https://docs.pi.dev/latest/containerization)

## Context

The project must run its own Pi Agent, isolated from any host-level Pi
installation, to investigate repository code, issues, PRs, and activity without
hallucinating. The agent is exposed to untrusted repository content and model
output. It must not access the host's `~/.pi`, credentials, other projects, the
application database, GitHub tokens, or the host Docker socket.

## Decision

Run the agent in a **dedicated service container** built from the project's own
image, with the Pi package pinned as a project dependency (not a global install).

Isolation and policy:

- Own `PI_CODING_AGENT_DIR` inside the container; never mount host `~/.pi`.
- `PI_OFFLINE=1`, `PI_SKIP_VERSION_CHECK=1`.
- Custom `ResourceLoader` loads **no** extensions, skills, prompts, themes, or
  context files. The app supplies the system prompt.
- `cwd` is a per-project, sanitized, read-only workspace snapshot (no `.git`).
- Per-project Pi session directory under a project-owned volume.
- Read-only tools only: `read`, `grep`, `find`, `ls`, plus project-bound
  retrieval tools for issues/PRs/commits/summary.
- No `bash`, `powershell`, `edit`, `write`, `codemode`, MCP, extensions, package
  installation, GitHub network access, or database access.
- No database URL, GitHub token, SSH key, host home mount, or Docker socket.
- LLM credential is run-scoped or proxy-injected; the owner's encrypted key is
  decrypted only in the trusted worker.
- Non-root user, read-only root filesystem, `no-new-privileges`, all capabilities
  dropped, tmpfs `/tmp`, CPU/memory/pids limits, time/tool/token caps.
- Tool call audit with redacted arguments.
- Default model MiMo V2.6 Flash, thinking level medium (owner-configurable).

## Rationale

- A container plus a sanitized workspace is a practical boundary for a personal
  tool; an in-process SDK would share secrets and the host filesystem.
- Removing shell/write tools eliminates a large class of prompt-injection and
  sandbox-escape risks without preventing read-only investigation.
- A custom resource loader prevents repository-supplied instructions from
  changing agent behavior.
- Per-project sessions/workspaces enforce the product's memory isolation.
- The app's retrieval tools can serve issues/PRs/commits without giving the agent
  a GitHub token or network access.

## Consequences

Positive:

- Strong separation from the host Pi and application secrets.
- Deterministic, read-only investigation with citations.
- Lower risk from malicious repositories.
- Auditable runs and reproducible prompts.

Negative:

- No shell means some investigations require app-provided retrieval tools.
- One agent container serving multiple projects relies on tool/path confinement,
  not separate containers. This is acceptable for a single owner's public data
  but must be revisited for private/multi-user use.
- Workspace preparation must materialize enough context before a run.

## Hardening roadmap

- v1: one agent container, confined tools, no secrets besides LLM, read-only
  sanitized workspaces.
- v1.1: per-project ephemeral containers via rootless Docker/Podman + socket
  proxy, or gVisor/Firecracker, if private repos or multi-user access are added.
- v2: network egress allowlist, mTLS worker↔agent, per-run LLM proxy tokens,
  formal sandbox policy tests.

## Alternatives considered

| Alternative | Why not chosen |
|---|---|
| Embed Pi SDK in the web/worker process | Shares DB/secret/host filesystem; no process boundary. |
| Use host `pi` CLI/RPC | Violates the explicit requirement; host config/credentials leak. |
| One container per project from day one | Strongest isolation but adds Docker socket/orchestration complexity; deferred. |
| Allow `bash` with a command allowlist | Higher risk; unnecessary for read-only v1. |
| MCP server for GitHub | Extra attack surface/network; app retrieval tools are narrower. |
