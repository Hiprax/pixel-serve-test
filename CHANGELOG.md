# Changelog

All notable changes to this project will be documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.4.0] - 2026-12-24

### Changed

- **Require Node.js 20.10 or newer (was 20).** The server is an ES module, and `pixel-serve-server` cannot be loaded as one on older versions. Vite, which builds the client, needs 20.19+ or 22.12+. (`package.json`, `server/package.json`, `README.md`)
- **Serve private images with `Cache-Control: private, no-cache`.** This is the new default of `pixel-serve-server`; they were sent with the `public, max-age=3600` of public images. The configuration table in the README names both. (`README.md`)

### Fixed

- **Make the production build of the demo client work.** `npm run build` succeeded, but the page stayed empty: the bundle held two copies of React, the app's and the one of the linked `pixel-serve-client`, and crashed at the first hook. The dev server was not affected. (`client/vite.config.ts`, `server/test/client-bundle.test.ts`)
- **Remove the link to a favicon that does not exist.** The page linked `/vite.svg`, which was never part of this app, so every visit requested it in vain. (`client/index.html`)
- **Correct the README.** The setup started with an `npm install` in a folder without a `package.json` and never installed the dependencies of the two packages. The image bounds are 16-2000px, not 50-2000px, and the Content-Security-Policy is enabled, not disabled. The structure now shows `app.ts` and the tests, and `npm test` is named as a check to run before pushing, because CI does not run it. The troubleshooting section no longer points to server logs, which do not report image failures. (`README.md`)
- **Correct two texts in the demo.** The Network section said that the server caches external images, which it does not, and the Local Images section named a folder that does not exist. (`client/src/App.tsx`)
- **Report the version of the app from `/api/info`.** It always said `1.0.0`. The version now comes from the root `package.json`. (`server/src/app.ts`)

### Security

- **Update the locked dependencies.** `npm audit` reported 13 vulnerable packages, 4 of them critical, and now reports none. `proxy-addr`, `body-parser`, `qs` and `ip-address` are used by the running server; the others, such as `vite` and `vitest`, only by the tools. (`package-lock.json`)

## [1.3.0] - 2026-07-20

### Added

- **Add an integration test suite — the first automated tests in this app.** Until now the demo was verified only by eye, which is how a whole class of regressions (every network image, and every sub-50px avatar, silently degrading to placeholders) went unnoticed: a fallback is still a valid `200` with a valid image, so nothing "looks" broken from the server's side. `server/test/integration.test.ts` drives the real Express app through supertest against the actual linked `pixel-serve-server` build and covers local images across all six output formats, true-size 32px/48px avatars, private-folder access with and without a `userId`, blocked hosts, path traversal, above-window dimensions, and the health/info endpoints. Assertions are deliberately non-vacuous: because `baseDir` contains the bundled placeholders themselves, body-equality with a fallback can pass whether or not the real branch ran, so the suite instead decodes PNG dimensions straight from the IHDR chunk, uses content-type mismatches (a hard fallback ignores the requested format), and distinguishes a genuine resolve from a fallback via the long-vs-short `Cache-Control`. A network test exercising the picsum CDN redirect is gated behind a connectivity probe so the suite stays green offline. (`server/test/integration.test.ts`, `server/vitest.config.ts`, `server/package.json`, `package.json`)
- **Extract a `createApp()` factory so the server is testable without binding a port.** All middleware wiring (Helmet, rate limiting, CORS, the pixel-serve middleware, and the health/info routes) moved to `server/src/app.ts`; `server/src/index.ts` now only resolves `PORT`/`HOST`, calls `createApp()`, listens, and installs the shutdown handlers. The test suite drives the same factory the demo runs, so the tests cannot drift from the real configuration. (`server/src/app.ts`, `server/src/index.ts`)
- **Showcase tiny 16px/24px icons in the Avatars section**, demonstrating sub-32px sizes that the server previously refused to serve. (`client/src/App.tsx`)

### Fixed

- **Restore every network image in the demo by allowlisting picsum's CDN subdomain.** `picsum.photos` answers with a `302` to `fastly.picsum.photos`, and `pixel-serve-server` re-validates every redirect hop against `allowedNetworkList` (correct SSRF behavior). With only the bare apex allowlisted, the CDN hop was rejected and **every** picsum-backed image in the demo fell back to a placeholder — the entire Network and Gallery sections, plus the picsum-sourced items scattered through Basic Usage, Formats, Sizes & Quality, Backgrounds, and three of the five user avatars. The allowlist now carries the `*.picsum.photos` wildcard (added in `pixel-serve-server` v2.12.0), which matches the apex and any CDN subdomain while leaving the per-hop public-IP DNS guard fully in force. (`server/src/app.ts`)
- **Restore the 32px and 48px avatar size variants.** The framework previously rejected any requested dimension below 50, so those two variants rendered the avatar placeholder while 64/96/128 rendered correctly. `pixel-serve-server` v2.12.0 lowers that floor to 1; the demo now configures `minWidth`/`minHeight` of `16` so small avatars and icons are served at their true requested size rather than being clamped up. (`server/src/app.ts`)

### Security

- **Enable a real Content-Security-Policy instead of disabling it.** Helmet was configured with `contentSecurityPolicy: false` (flagged by CodeQL as `js/insecure-helmet-configuration`, high severity) on the rationale that the demo's React client renders with inline styles a strict CSP would block. That rationale did not hold: this process is an API/image server — every route returns image bytes or JSON and it never serves the client's HTML, which Vite serves from a separate origin — and a CSP on an image or JSON response does not constrain the page embedding it. Disabling it bought nothing and cost a real security header. The policy is now scoped to what this server actually emits: `default-src 'none'` denies everything by default, `img-src 'self' data:` covers the image responses, and `frame-ancestors`/`base-uri`/`form-action` are pinned to `'none'` so a response can never be reframed or used as a form target. (`server/src/app.ts`)

### Changed

- **Keep the advertised allowed-hosts list in sync with the live configuration.** The "Allowed Hosts" badges and the README config table now list `*.picsum.photos` alongside the existing hosts, with a note explaining that the wildcard is what lets picsum's CDN redirect resolve. (`client/src/App.tsx`, `README.md`)
- **Split the server TypeScript config so tests are type-checked but not emitted.** `tsconfig.json` now spans `src`, `test`, and `vitest.config.ts` for `type-check`, while the new `tsconfig.build.json` restricts `build` to `src` (and reinstates `rootDir`), keeping `dist/` free of test output. (`server/tsconfig.json`, `server/tsconfig.build.json`, `server/package.json`)

## [1.2.5] - 2026-07-02

### Fixed

- **Fix the demo `websiteURL` config so internal-URL detection actually resolves to a local read.** The demo configured `websiteURL: "localhost:3001"`, the host-qualified form that `pixel-serve-server`'s `fetchImage()` normalizes as part of its internal-vs-external comparison. That comparison matches a request as internal when either the request URL's `hostname` or its `host` (hostname+port) matches the configured value — but since the configured `host` is always the configured `hostname` optionally suffixed with that same value's own port, and no request can match on `host` without its `hostname` already matching too, the port suffix carried no weight: `"localhost:3001"` and a bare `"localhost"` behave identically for every request the demo can receive. Keeping the port implied a port-sensitivity the comparison doesn't have, and was a staleness trap — `PORT` is independently configurable via an env var, while `websiteURL` was a separate hardcoded literal that would not follow it. Changed to the bare hostname `"localhost"`, which matches this server on any port. Verified end-to-end after rebuilding the sibling `pixel-serve-server`/`pixel-serve-client` libraries: a request with `src` set to an absolute URL back at the demo's own origin (`http://localhost:3001/api/landscape1.jpg`) now returns output byte-identical to the equivalent local-relative request (`src=landscape1.jpg`), and stays distinct from the placeholder fallback served for a genuinely external, non-allowlisted host (`http://example.com/api/landscape1.jpg`). (`server/src/index.ts`)

### Documentation

- **Document the internal-host-detection setting.** Added an "Internal website host" row to the Server Configuration table in the README, noting that the bare hostname matches any port. (`README.md`)

## [1.2.4] - 2026-05-12

### Added

- **GitHub Actions integration CI.** New `.github/workflows/ci.yml` runs on push to `main` and on every PR across Node 20.x / 22.x / 24.x. Because this repo's two workspaces depend on the sibling library repos via `file:../../pixel-serve-server` and `file:../../pixel-serve-client`, the workflow checks out all three repos as siblings under `${{ github.workspace }}/` (using `actions/checkout@v6` with explicit `repository:` + `path:` parameters), runs `npm ci && npm run build` in each library, then runs `npm install` + `npm run type-check` + `npm run build` in this workspace, and finally smoke-tests the demo server by spawning `npm start` in `server/` and probing `/api/health` and `/api/info` over loopback. Concurrency group cancels superseded pushes; `permissions: contents: read` enforces least-privilege; runners cap at 20 minutes; checkouts run with `persist-credentials: false`. (`.github/workflows/ci.yml`)
- **CodeQL static analysis.** New `.github/workflows/codeql.yml` runs on push, PR, and weekly cron (`0 6 * * 1`) using `github/codeql-action@v4` with the `security-and-quality` query suite. Capped at 30 minutes with only `security-events: write` + read scopes. (`.github/workflows/codeql.yml`)
- **Issue / PR / contact templates.** `.github/PULL_REQUEST_TEMPLATE.md` (workspace dropdown, `npm run dev` / `npm run build` / `npm run type-check` checklist, manual visual verification reminder), `.github/ISSUE_TEMPLATE/bug_report.yml` (workspace dropdown, Node + OS, repro/expected/actual), `.github/ISSUE_TEMPLATE/feature_request.yml`, and `.github/ISSUE_TEMPLATE/config.yml` that disables blank issues and routes `pixel-serve-server` / `pixel-serve-client` bugs to their own repos while pointing security reports at GitHub Security Advisories. (`.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/*`)
- **README badges.** Added CI and CodeQL status badges. (`README.md`)
- **CHANGELOG `[Unreleased]` section.** Added the Keep a Changelog header and a placeholder `## [Unreleased]` heading so future tooling that promotes `[Unreleased]` → `[X.Y.Z] - <date>` has a target to operate on. (`CHANGELOG.md`)

### Notes

- Patch bump (`1.2.3` → `1.2.4`): tooling-only — no workspace source changes, no dependency bumps. The repo remains `private: true` and is not published to npm; only the two sibling library repos publish on tag push. `npm run type-check` and `npm run build` pass across both `server/` and `client/` workspaces.

## [1.2.3] - 2026-05-12

### Dependencies

- **Vite 7.3.3 → 8.0.12 and `@vitejs/plugin-react` 5.1.1 → 6.0.1 (`client/`).** Major bumps that must travel together — `@vitejs/plugin-react@6` declares `vite >=8` as its peer. Vite 8 replaces esbuild/Rollup with Rolldown and Oxc for both bundling and dev-server transforms; the `vite.config.ts` is small enough (just `react()` plus a dev proxy to `:3001`) that no migration was needed — no `esbuild`, `optimizeDeps.esbuildOptions`, `transformWithEsbuild`, or `build.rollupOptions.output.manualChunks` (object form) usage. Browser baseline raised to Chrome 111 / Edge 111 / Firefox 114 / Safari 16.4 (project has no browser-target overrides). Dev server still starts in <500 ms; production build still completes in ~200 ms. (`client/package.json`, `client/vite.config.ts`)
- **`express-rate-limit` 7.5.0 → 8.5.1 (`server/`).** Major bump. The demo's `rateLimit({ windowMs, limit, standardHeaders: "draft-7", legacyHeaders: false })` call already uses the v8-preferred `limit` (over the deprecated `max`) and `standardHeaders: "draft-7"` headers, so no source changes were needed. The v8 defaults that did kick in — IPv6 `/56` subnet masking and per-user reset windows instead of a global window — strictly improve abuse resistance without affecting the demo's request shape. The `req.rateLimit.current` → `req.rateLimit.used` rename is not load-bearing because the demo never reads this surface. Verified live: `RateLimit-Policy: 200;w=60` and `RateLimit: limit=200, remaining=…, reset=60` headers emitted correctly. (`server/package.json`, `server/src/index.ts`)
- **TypeScript 5.9.3 → 6.0.3 (`server/` + `client/`).** Major bump. Both workspaces' `tsconfig.json` already pin every option that TypeScript 6 changed defaults for, so no source changes were required. No `ignoreDeprecations` workaround was needed because neither workspace uses `tsup`/`rollup-plugin-dts` (the demo `server` compiles with `tsc`, the demo `client` uses Vite). (`server/package.json`, `client/package.json`)
- **Workspace dependencies refreshed.** Inner pinned packages bumped to the latest local builds: `pixel-serve-server` (server workspace) and `pixel-serve-client` (client workspace) updated to consume the new builds produced after the `pixel-serve-server` and `pixel-serve-client` 2.8.2 / 1.1.6 dependency refreshes. React 19.2.1 → 19.2.6, `@types/react` 19.2.7 → 19.2.14, `cors` 2.8.5 → 2.8.6, `@types/node` 24 → 25. (`server/package.json`, `client/package.json`)

### Notes

- Patch bump (`1.2.2` → `1.2.3`): dependency-only update. No source code changes. `npm run type-check` and `npm run build` both pass on `server/` and `client/`. The dev server (`npm run dev:server`) starts cleanly and returns rate-limit headers in the new v8 draft-7 format; the Vite 8 dev server (`npm run dev:client`) starts in 335 ms. End-to-end image fetch (`/api/pixel/serve?src=avatar1.jpg&format=webp&width=200&height=200&type=avatar`) returns a 7144-byte WebP `200 OK` through the upgraded stack.

## [1.2.2] - 2026-05-12

### Security / Dependencies

- **`npm audit fix` applied (Task 13).** Resolved 4 dev-time advisories (1 moderate, 3 high) reported by `npm audit` against the test/demo workspace. Fixed: `picomatch` (high — POSIX class injection and ReDoS via extglob quantifiers, GHSA-3v7f-55p6-f55p, GHSA-c2c7-rcm5-vvqj), `postcss` (moderate — XSS via unescaped `</style>` in stringify output, GHSA-qx2v-qp2m-jg93), `rollup` (high — arbitrary file write via path traversal, GHSA-mw96-cpmx-2vgc), and `vite` (high — three advisories: path traversal in optimized deps `.map` handling, `server.fs.deny` bypass via queries, arbitrary file read via dev-server websocket; GHSA-4w7w-66w2-5vf9, GHSA-v2wj-q39q-566r, GHSA-p9ff-h696-f583). All advisories were in the `client/` workspace via transitive dependencies of `vite`; the demo `server/` workspace had no advisories. No production runtime exposure (this package is a private integration test app, not published to npm). (`package-lock.json`, `client/package-lock.json`)

### Notes

- Patch bump (`1.2.1` → `1.2.2`): dependency-only update via `npm audit fix` (no `--force`). Final `npm audit` reports 0 vulnerabilities across root, `server/`, and `client/` workspaces. `npm run build` and `npm run type-check` pass on both workspaces.

## [1.2.1] - 2026-05-12

### Engineering

- **Node engine pinned to `>=20` (Task 12).** `package.json#engines.node` updated from `>=18` to `>=20` across the workspace root, the `server/` workspace, and the `client/` workspace (the per-workspace `package.json` files previously had no `engines` field at all — they now declare the same Node 20 minimum to match the root). Node 18 reached end-of-life on 2025-04-30, and the existing toolchain (Vite 7, tsx 4, Sharp 0.34 via `pixel-serve-server`) already requires Node 20+. (`package.json`, `server/package.json`, `client/package.json`)

## [1.2.0] - 2026-05-12

### Added

- **Helmet security headers.** Mounted `helmet({ contentSecurityPolicy: false })` early in the middleware chain so the demo emits a standard security header baseline (`X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy`, etc.). CSP is intentionally disabled because the demo client renders with inline styles; production consumers should re-enable CSP with an allowlist tailored to their bundle. New dependency: `helmet@^8.1.0`. (`server/src/index.ts`, `server/package.json`)
- **`express-rate-limit` baseline.** Added a generous 200 requests/minute/IP limiter to protect the CPU-heavy Sharp pipeline from accidental request storms. Uses `standardHeaders: "draft-7"` for RateLimit-* surface and disables the legacy X-RateLimit-* headers. New dependency: `express-rate-limit@^7.5.0`. (`server/src/index.ts`, `server/package.json`)
- **`CORS_ORIGIN` environment override.** The CORS origin is now read from `process.env.CORS_ORIGIN`, defaulting to `http://localhost:5173`. Multiple origins can be supplied as a comma-separated list (e.g. `CORS_ORIGIN="http://localhost:5173,https://demo.example.com"`) — entries are trimmed and the resulting array is forwarded to `cors()` so reflected `Access-Control-Allow-Origin` values still match the requesting host. (`server/src/index.ts`)
- **README: demo security baseline section.** Documented Helmet, rate limiting, and the new `CORS_ORIGIN` override so readers borrowing the demo as a starting point understand the production-flavored defaults. (`README.md`)

## [1.1.0] - 2026-05-12

### Added

- **`userId` allowlist validation in `getUserFolder`.** The demo callback now rejects any `userId` that does not match `/^[a-zA-Z0-9_-]{1,64}$/`, falling back to the public images directory. Without this guard a request like `?userId=../images` would have resolved to an unintended folder. Also wires the new `getUserFolderRootDir` option pointing at `PRIVATE_DIR` so the framework enforces containment as defense-in-depth. (`server/src/index.ts`)
- **Configurable bind address with safe default.** `app.listen()` now binds to `127.0.0.1` by default (override with `HOST=0.0.0.0` or any interface). Added a `listen` error handler that logs `EADDRINUSE`-style failures and exits with code 1 instead of going silent. (`server/src/index.ts`)
- **Graceful shutdown on SIGTERM/SIGINT.** The server instance is captured from `app.listen()` and `server.close()` is invoked on signal so in-flight requests drain. A 10s safety timer forces `process.exit(1)` if a keep-alive socket refuses to close — important when running under Docker/PM2/systemd. (`server/src/index.ts`)

## [1.0.4] - 2026-05-12

### Security / Dependencies

- **`npm audit fix` applied to `server/`.** Resolved two transitive advisories: `path-to-regexp` (high — ReDoS via sequential optional groups and multi-wildcards) and `qs` (moderate — arrayLimit bypass DoS). `client/` had zero advisories. Verified with `npm audit --omit=dev` showing 0 vulnerabilities across the workspace afterwards. (`server/package-lock.json`)

## [1.0.3] - 2026-05-12

### Added

- **`type-check` npm scripts.** Added `"type-check": "tsc --noEmit"` to `server/package.json` and `client/package.json`, and `"type-check": "npm run type-check --workspaces --if-present"` to the workspace root so the documented pre-completion checklist can be honored. (`package.json`, `server/package.json`, `client/package.json`)

## [1.0.2] - 2026-02-22

### Fixed

- **README section count** — Updated test section documentation from 11 to 12 sections, adding the missing "Private" section at position 8 with correct numbering for all subsequent sections. (`README.md`)

## [1.0.1] - 2026-02-22

### Added

- **Private Images section** — New test section demonstrating `folder="private"` and `userId` props for accessing per-user private image directories. Includes tests for different users, avatar access, missing userId fallback, and invalid user fallback. (`client/src/App.tsx`)
- **Private folder test images** — Added test images (`photo.jpg`, `avatar.jpg`) to `server/public/private/user1/` and `server/public/private/user2/` directories.

### Fixed

- **WCAG AA color contrast** — Changed `--text-muted` color from `#606070` (~1.5:1 contrast ratio) to `#8a8a9a` (~5:1 ratio) for accessibility compliance. (`client/src/index.css`)
- **Touch device hover states** — Wrapped all card hover transforms (`translateY`, `scale`) with `@media (hover: hover)` to prevent persistent hover effects on touch devices. (`client/src/App.css`)
