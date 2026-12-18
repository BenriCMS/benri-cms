# Testing and verification

Run commands from the repository root unless stated otherwise. See
[development setup](development.md) for toolchain/dependencies and the
[feature guide](feature-development.md) for change placement. The source of
truth is [`package.json`](../package.json),
[`builder/package.json`](../builder/package.json),
[`builder/vitest.config.ts`](../builder/vitest.config.ts) and
[PostgreSQL CI](../.github/workflows/postgresql.yml) and
[Builder CI](../.github/workflows/builder.yml) and
[secret-scanning CI](../.github/workflows/secrets.yml) and
[documentation CI](../.github/workflows/docs.yml).

## Default checks

```bash
npm test
npm --prefix builder run build
```

`npm test` runs Builder tests first and then `cargo test --manifest-path
core/Cargo.toml`. The Builder build includes TypeScript checking plus Vite's
production bundle. Either stage can fail independently of runtime behavior.
For focused development:

```bash
npm run test:builder
npm run test:core
npm --prefix builder run typecheck
npm --prefix builder run test:watch
npm --prefix builder run test:coverage
cargo test --manifest-path core/Cargo.toml builtins
cargo test --manifest-path crates/render-utils/Cargo.toml
```

Builder uses Vitest's Node environment and includes
`builder/src/**/*.test.{ts,tsx}`. Stateful interaction suites opt into Happy DOM
with `@vitest-environment happy-dom` and mount React components with `createRoot`
and `act`. Other TSX tests render static HTML or test callbacks at component
boundaries. These tests do not establish real-browser or live-site acceptance.

`npm --prefix builder run test:coverage` measures V8 coverage across
`src/**/*.{ts,tsx}`, excluding test files and `src/main.tsx`. It writes text, HTML
and JSON summary reports to `builder/coverage`. It enforces global thresholds
of 90% for lines/statements and 85% for functions/branches. Builder CI runs this
coverage command before the production build. Keep the source scope intact when
adding tests; use uncovered lines and callbacks to prioritize behavior that lacks
coverage.

Core unit tests use `#[cfg(test)]` modules backed by separate test files, including routing,
authorization policy, theme behavior, renderer helpers and native/WASM backend
integration. `core/src/builtin_tests.rs` exercises Renderer with test
repositories, empty plugin artifacts, script/consent policy and an external WAT
component. `core/src/blocks/` includes moved renderer tests and captured legacy
HTML fixtures. These tests establish contracts without a running HTTP service.

External Rust components have their own manifests/tests. For example:

```bash
cargo test --manifest-path plugins/slider/Cargo.toml
```

For Feature Grid inline text interactions, run
`npm --prefix builder run test:feature-grid-e2e`. This builds the native render
fixture and runs the actual canvas editing helper in headless Google Chrome.
It checks section and card text, saved array indices after reordering, Enter,
Escape, blur, multiline descriptions, link arrows, and drag restoration.
This isolated fixture does not establish a live Builder save/reload flow.

Some plugin source expects generated `src/bindings.rs`; from a clean checkout
build that component with `cargo component` first, following the
[plugin guide](../plugins/README.md). A native block needs no WASM build.

## Core coverage

Install coverage tools for the pinned Rust compiler before collecting a report:

```bash
rustup component add llvm-tools-preview --toolchain 1.88.0
cargo install cargo-llvm-cov --version 0.9.4 --locked
CMS_TEST_POSTGRES_URL='postgres://cms:password@127.0.0.1:5432/cms_test' \
  bash scripts/test-core-coverage.sh --with-postgres
```

Use a disposable database: the PostgreSQL contracts truncate their fixture
tables. The script starts a fresh profile collection, runs unit tests and the
ignored PostgreSQL repository, starter initialization and application startup
contracts, merges their profiles, and fails below 85% line
coverage. HTML and JSON summary reports are written under `core/coverage`.
Pass `--offline` when the dependencies are already cached. Omit
`--with-postgres` for a unit-only report; the same 85% threshold still applies.

The scope is production `benri-core` source, including HTTP handlers, startup,
repositories and native renderers. Test modules live in separate `*_tests.rs`
or `tests.rs` files and are excluded along with `test_support.rs`. Test code
must not inflate the production percentage. Shared crates and external plugin
Rust/WASM implementations are separate coverage scopes.

The PostgreSQL 19 CI job runs this combined unit/database coverage command and
enforces the 85% production line threshold. Coverage failures are retained and
made fatal by a final gate after runtime verification, so a tooling or coverage
failure cannot skip HTTP restart, authentication or cookie-consent checks.
Each PostgreSQL job runs ordinary unit and database contract checks.
The contract step is limited to 10 minutes; startup subprocesses have individual
deadlines and fixture database lock/statement timeouts.

Add `--with-wasm` to include the two ignored homepage/navigation fixtures after
building the components listed in their test annotations. The root-only image
conversion test remains a separate runtime check. Missing tools, denied sockets,
database access or unavailable components are blockers, not passing coverage.

## Contribution rules and Git hooks

Install root dependencies with `npm ci`, then run:

```bash
npm run test:contribution-rules
```

This uses Node's built-in test runner and temporary Git repositories under
`.local/`. It exercises actual Husky commits, amend, merges, rebase replay,
pushes to a local bare remote, PR metadata validation, and safe installer skips
for CI/production/source archives. It does not push to GitHub or modify your
working repository's history. See [branch and commit rules](../CONTRIBUTING.md#local-hooks-and-ci-enforcement).

The [Contribution rules workflow](../.github/workflows/contribution-rules.yml)
runs this suite and checks PR branches, titles, and new commits with read-only
permissions. It reruns on PR title edits. The `contribution-rules` check must
be required by main branch protection for server-side enforcement; local hooks
can be skipped. Root `prepare` activates local hooks after installation, while
CI skips hook installation and runs the validator directly.

## Documentation checks

```bash
npm run test:docs
```

This runs `python3 scripts/check-docs.py` to check repository-relative Markdown
links, heading anchors and code-fence balance. It does not fetch external
websites, execute documented commands, verify product claims or prove a fresh
installation. For prose changes, combine it with source review rather than
running unrelated application suites.

## Website, documentation and demo tooling

Install the documentation packages from `documentation/requirements.txt`, then:

```bash
npm run test:docs-site
npm run docs:build
npm run test:demo-manager
cargo test --manifest-path core/Cargo.toml documentation_site
```

The documentation suite builds BenriCMS plus a differently branded fixture and
audits generated local links and heading anchors. Core exercises documentation
routes, 404 status and output validation in process, without network sockets.
Demo tests use temporary directories and mock Docker calls; Compose parsing is
separate from actual container startup and cross-project isolation.

After building the homepage's `hero`, `nav-bar`, `feature-grid`, `faq` and `footer`
components, run the explicit render integration check:

```bash
cargo test --manifest-path core/Cargo.toml benri_homepage_starters -- --ignored
cargo test --manifest-path core/Cargo.toml published_navigation_applies_defaults -- --ignored
```

These tests use real external components and the shared Renderer with fixture
repositories, covering template navigation/footer defaults, unsaved navigation
and deliberately empty saved menus. The opt-in
`benri_homepage_starters_render_with_real_components` test also checks previously
saved page-local navigation/footer metadata; run it with the `--ignored` command
above. They do not prove an authenticated Builder
create/save/reload flow or browser
layout. Set `CMS_WEBSITE_FIXTURE_DIR` to a temporary directory to retain rendered
HTML for inspection. See [documentation sites](documentation-sites.md) and
[demo tooling](../deploy/demos/README.md) for runtime commands and limitations.

## PostgreSQL and HTTP integration

The default Core suite skips ignored database contracts. Use a disposable,
isolated PostgreSQL database for these commands; contract and HTTP harnesses
truncate tables and must not point at development or production data.

```bash
export CMS_TEST_POSTGRES_URL='postgres://cms:password@127.0.0.1:5432/cms_test'
bash scripts/test-postgres.sh
```

This wrapper runs the `postgres_security::` contracts, `postgres_content_contract`,
`postgres_plugin_contract`, and `postgres_settings_contract` serially with
`--ignored --test-threads=1`. Tests are in the matching `core/src/postgres_*.rs`
modules; there is currently no `core/tests/` integration-test directory.
`npm run test:postgres` is the broader raw `cargo test -- --ignored` command;
the wrapper is the CI form with explicit contracts/serialization.

The HTTP/restart/security harnesses start real Core processes and use
`DATABASE_URL`:

```bash
export DATABASE_URL='postgres://cms:password@127.0.0.1:5432/cms_test'
bash scripts/smoke-postgres.sh
python3 scripts/test-auth-security.py
python3 scripts/test-cookie-consent.py
```

The smoke script verifies HTTP and restart persistence. The auth harness covers
setup/login, roles, CSRF, invitations, recovery, password/session revocation and
audit visibility. The cookie harness covers installation/settings/lifecycle and
persistence. Cookie tests require the built
`plugins/cookie-consent/cookie_consent.wasm`; see CI's exact build step below.
The consent browser harness connects through Chrome's debugging pipe. Cold startup
has one 60-second budget covering the version handshake, target creation and
attachment; normal protocol requests keep their separate 30-second deadline.
Startup failures report elapsed time, process status and captured stderr; failed
starts also terminate the owned browser and remove its temporary profile. Run its launcher regressions
with `node --test builder/scripts/chrome-cdp.test.mjs`; PostgreSQL CI runs these
before the consent lifecycle check.

These scripts need database access and permission to bind local sockets/start
subprocesses. Test repository doubles do not replace these HTTP contracts.

## Browser fixtures

These scripts start Chrome through the DevTools protocol and use isolated
markup or a local test server. They require JavaScript dependencies, a recent
Node runtime with global `WebSocket`, permission to start subprocesses/listen on
loopback, and Chrome. Check each script's binary selection: several accept
`CHROME_BIN`, while the Slider fixture uses `/usr/bin/google-chrome` directly.

| Command | Scope |
| --- | --- |
| `npm --prefix builder run test:slider-e2e` | Builds Slider's render example; nested slide/layout fixture |
| `npm --prefix builder run test:gallery-e2e` | Gallery renderer/browser fixture |
| `npm --prefix builder run test:faq-e2e` | FAQ renderer/browser fixture |
| `npm --prefix builder run test:faq-editor-e2e` | Real LayoutCanvas inline editing and shared FAQ canvas/sidebar controls with fixture API responses, using Chrome CDP pipes |
| `npm --prefix builder run test:tabs-e2e` | Tabs renderer/browser fixture |
| `npm --prefix builder run test:data-table-e2e` | Data Table renderer/browser fixture |
| `npm --prefix builder run test:media-e2e` | Media Library component with fixture responses |
| `node builder/scripts/canvas-image-browser-e2e.mjs` | Image editing/crop fixture using production renderers |
| `node builder/scripts/layout-image-browser-e2e.mjs` | LayoutCanvas image behavior with fixture API responses |

The image fixtures build Core's native `render_image_fixture` example instead
of a separate Image Block WASM plugin. Other component fixture scripts may
build their own renderer examples; inspect required Cargo/generated-binding
state before interpreting failures.

A browser fixture can prove sizing, DOM interactions or render behavior for its
fixture data. It does not prove that the configured site's database, API,
optional-plugin state, editor saving, current theme or deployed artifact is
correct. A fixture rendering real Rust output is still a fixture.

## Checks against a configured site

These checks require a running site and saved configuration:

```bash
SEO_E2E_URL='http://localhost:8080/about' \
SEO_E2E_CANONICAL='http://localhost:8080/about' npm run test:seo-e2e
COOKIE_E2E_URL='http://localhost:8080/about' \
npm --prefix builder run test:cookie-e2e
NOT_FOUND_E2E_URL='http://localhost:8080/missing-check' \
NOT_FOUND_EXPECT_TEXT='We could not find that page' npm run test:not-found-e2e
```

SEO needs its optional feature installed/configured and a matching canonical
URL; its script checks server source, browser DOM, host spoofing and public
robots/sitemap output. Cookie checks need the optional consent feature and the
expected configured integrations/banner. Not-found verification uses HTTP fetch,
not Chrome: it checks the saved fallback design, HTTP 404, no redirect and
noindex. `NOT_FOUND_PAGE_URL` optionally checks the selected design's normal
200 route. Use text actually saved in your fallback page.

For a visual editor change, also open the real Builder, perform the affected
interaction, save, reopen and inspect the published route. Check relevant roles,
EN/PL, desktop/mobile sizing and empty/error states. Restart Core after native
changes; rebuild/copy changed external WASM and restart Core before verifying.
Confirm the active `CMS_PLUGINS_DIR`, theme and browser response use the intended
checkout. Rebuilding an unrelated binary does not verify the running process.

## What hosted CI currently runs

`.github/workflows/postgresql.yml` runs on pull requests and pushes to `main`
or `postgres-database`. It uses Rust 1.88.0 and PostgreSQL 18 and 19:

1. `cargo test` in `core/` against both versions.
2. `bash scripts/test-postgres.sh` against both versions.
3. On PostgreSQL 19: restart smoke and authentication/security Python tests.
4. On PostgreSQL 19: install `cargo-component` 0.21.1 and WASI targets,
   build Cookie Consent with `cargo component build --target wasm32-wasip2
   --release`, copy `target/wasm32-wasip1/release/cookie_consent.wasm` to its
   runtime path, then run its Python lifecycle tests.

The separate `.github/workflows/docs.yml` workflow runs
`python3 scripts/check-docs.py` on pull requests and pushes to `main` or
`postgres-database` for every change, including source-file moves that can break
documentation links. It requires no database or application build.
It also installs the pinned Python rendering packages, runs documentation-site
and demo-manager regressions, and builds the documentation website. These steps
exercise generated output and local tooling, not Docker startup or live hosting.

The separate `.github/workflows/builder.yml` workflow uses Node.js 22, installs
Builder dependencies with `npm ci`, runs its Vitest suite with coverage thresholds
of 90% for lines/statements and 85% for functions/branches, and runs its production
build including TypeScript checking. It runs on pull requests and pushes to
`main` or `postgres-database`, with read-only repository permissions and no secrets.

Documentation CI also verifies the committed lockfile/license inventory with
Python 3.12 (`python3 scripts/generate-third-party-notices.py --check`). This is
the source-attribution gate; the separate `--require-binary-notices` option
checks the stricter binary-release notice requirements described in
[third-party notices](../THIRD_PARTY_NOTICES.md).

`.github/workflows/secrets.yml` checks the complete fetched Git history using
Gitleaks 8.30.1, with its downloaded executable verified against the pinned
archive checksum. It uses read-only permissions, full redaction and no file-size
cap. The fresh source baseline uses the default scanner rules without an
ignore list. To repeat with that Gitleaks version:

```bash
gitleaks git . --log-opts=--all --redact=100 --ignore-gitleaks-allow \
  --max-target-megabytes=0 --max-archive-depth=3 --no-banner
```

Secret scanning does not prove that no secret exists. Review findings privately,
rotate real credentials, and scan GitHub issue/PR/project content separately from
Git source before publication.

The checked-in workflows do not currently run all plugin builds, browser
fixtures, Docker image builds or live visual acceptance. Run
relevant local checks explicitly and distinguish them from hosted results.

## Evidence and failure reporting

Prefer tests of observable transformations, state transitions and user behavior.
Place TS tests beside the owning module, Rust tests in the relevant module,
database cases with existing repository contracts and browser journeys under
`builder/scripts/`. Cover edge cases that could change saved data or security;
trivial copy/styling changes do not need tests that merely repeat the code.

Report the command, result and material limit. Distinguish:

- **Static/build:** source compiles/types/checks pass.
- **Unit/contract:** deterministic behavior or isolated repository/renderer passes.
- **Fixture browser:** interactions/layout pass for supplied fixture data.
- **Live configured system:** real editor/API/database/published behavior verified.

`EPERM` on socket creation, blocked Chrome spawning, missing credentials or an
unavailable database mean the corresponding runtime check is blocked. Do not
report browser acceptance based on a successful build or assertions that never
ran. After a meaningful fix rerun the affected checks; rerun the complete
required suite after the final related edit before claiming it passes.

### Favicon conversion

Run `node scripts/favicon-browser-e2e.mjs` from `builder/` with Chrome available
(`CHROME_BIN` overrides the executable). The isolated real-browser fixture checks
ICO decoding, frame sizes, transparent padding, image formats, save/reload and
conversion/upload failures using mocked HTTP responses. It does not certify a
live installation or its database.

## Visitor navigation and appearance

`npm --prefix builder run test:navigation-e2e` builds the Nav Bar's native render
fixture, then checks same-page links, submenu links and Escape in headless Chrome.
It requires `/usr/bin/google-chrome` and permission to launch its browser sockets.
This fixture does not establish Builder save/reopen acceptance.

Core's default tests cover section anchors and appearance. Compatibility with
previously saved page-local navigation/footer metadata is covered by the opt-in
`benri_homepage_starters_render_with_real_components` test; use the `--ignored`
command in the website integration instructions above. Starter initialization
creates one selected homepage. Builder tests execute
the actual appearance runtime with browser API doubles (storage errors, OS
changes and cross-tab events). The opt-in homepage render test above exercises
all controls with the real WASM components. Final acceptance still needs a live
Builder save/reopen and published EN/PL pages at desktop/mobile widths, including
keyboard navigation, scroll offsets and both color modes.

`npm --prefix builder run test:appearance-e2e` builds real CTA Section, Feature
Grid and navigation render fixtures and checks their computed backgrounds and
button text through light → dark → light, including neutral gradient stops and
preserved brand colors. It requires headless Chrome with working browser sockets.
This fixture is separate from live Builder and saved-page acceptance.

## Offscreen iframe loading

Run from the repository root with headless Chrome available (`CHROME_PATH`
overrides `/usr/bin/google-chrome`). The fixture builds Core's Rust example
offline, so its Cargo dependencies must already be cached. Populate the cache
with network access before running the test:

```bash
cargo fetch --locked --manifest-path core/Cargo.toml
npm run test:iframe-e2e
```

The isolated fixture uses the production Rust iframe enhancement and local HTTP
request counters. It checks that a far-offscreen default iframe makes no request
before scrolling, loads after scrolling, and an explicitly eager offscreen
iframe loads immediately. It requires permission to bind a local server and
launch browser sockets. It does not certify third-party widgets, Builder
save/reopen, or production performance.
Core tests separately cover public native/WASM rendering, preview exclusion,
saved-document preservation and compatibility with authored attributes.
