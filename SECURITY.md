# Security Policy

## Reporting a vulnerability

Do not open a public issue for a security vulnerability. Report it privately to
the repository owner with:
- a description of the issue;
- steps to reproduce;
- affected version/commit;
- potential impact;
- any suggested mitigation.

Do not include real credentials, private repository contents, or personal data
in the report. If a credential may have been exposed, revoke it first.

## Scope

Security-sensitive areas include:
- authentication and session handling;
- owner-only LLM credential storage and encryption;
- the shared-server isolation boundary;
- the isolated, read-only Pi Agent sandbox and its workspace/data boundaries;
- prompt injection from repository content;
- path traversal and arbitrary file reads;
- GitHub/LLM token handling;
- markdown/model-output sanitization;
- backup encryption.

The project is an early demo. Do not expose it to untrusted users or private
repository content until the remaining hardening work in
[`docs/architecture/implementation-status.md`](docs/architecture/implementation-status.md)
is complete.
