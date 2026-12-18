# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
Releases are cut by semantic-release from conventional commits.

## [Unreleased]

### Security

- Upgrade busybox in the container image to 1.38.0-r13 or later (`apk upgrade --no-cache busybox busybox-binsh` in the runtime stage). This clears CVE-2026-124747 (high), CVE-2026-38753 and CVE-2026-38755 (medium), and CVE-2025-60876 (low), which the `node:26-alpine` base still ships as busybox 1.38.0-r9.

### Fixed

- **The HTTP transport no longer exits on a malformed request (WYREAI-741).** The request
  target was parsed against the client-supplied `Host` header, and a value that does not parse
  (or a target such as `//`) threw inside the request listener before authentication. The
  target is now parsed against a fixed base, so `Host` is no longer consulted, and a target
  that still cannot be parsed gets a `400` JSON response while the server keeps running.

### Added

- Initial MCP server shell built natively on MCP SDK v2 (2026-07-28 spec) with dual-era serving: one shared server factory drives both `serveStdio` and `createMcpHandler({ legacy: 'stateless' })` via `toNodeHandler`.
- Decision-tree navigation (`scalepad_navigate`, `scalepad_back`, `scalepad_status`) with `sendToolListChanged()` on every state change; initial `tools/list` exposes only the navigation tools.
- Lazy domain registry for the five ScalePad products: `core`, `lifecycle-manager`, `controlmap`, `backup-radar`, `quoter`.
- Gateway credential binding (`X-ScalePad-Api-Key`, `X-ScalePad-Region`, `X-Quoter-Client-Id`, `X-Quoter-Client-Secret`) with a 401 JSON-RPC gate on `/mcp` before MCP delegation, plus env-var credentials for stdio/local use.
- Shared utilities: stderr-only structured logger, lazy SDK client with per-request overrides and cache invalidation, server-ref, and elicitation helpers.
- Dual-era smoke script (`scripts/smoke-dual-era.mjs`), SSE-aware test helper, and a vitest suite for the HTTP layer (health, 401 gate, dual-era `tools/list`).
- Fleet packaging: multi-stage `node:22-alpine` Dockerfile (non-root, `AUTH_MODE=gateway` default), thin-caller release workflow, mcp-assert workflow, semantic-release config (`npmPublish: false`).

### Changed

- Release images are now signed with cosign keyless signing (Sigstore, GitHub OIDC), by digest. The release workflow pin moves to `WYRE-AI/reusable-workflows@4c8ca03`, and the caller grants `actions: read` where it was missing. See "Verifying the image" in the README.

