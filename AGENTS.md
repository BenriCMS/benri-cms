# BenriCMS: guidance for coding agents

## Read first

- The project and all user-facing product text use **BenriCMS**. Technical
  package/service/environment/storage identifiers retain existing names.
- Work only in this repository. Do not infer changes to sibling projects.
- Read [CONTRIBUTING.md](CONTRIBUTING.md), then the relevant guides in
  [docs/README.md](docs/README.md). [docs/status.md](docs/status.md) distinguishes
  implemented features from known gaps. Historical plans are not specifications
  of current behavior.
- Before editing, inspect Git status and applicable instructions. Preserve
  unrelated changes and existing instructions; never revert someone else's work.
- For a substantial task, state observable acceptance criteria and a short plan.
  Follow the change through its actual render, API, storage, and editor paths.
  Update the plan when evidence changes scope.

## Source map and contracts

| Concern | Source of truth |
| --- | --- |
| HTTP routes, startup, service wiring | `core/src/main.rs` |
| Handler behavior, defaults, validation | `core/src/api.rs` |
| Sessions, CSRF, administrator/editor policy | `core/src/auth.rs`, `core/src/http_security.rs` |
| Saved-page rendering and script/consent policy | `core/src/renderer.rs` |
| Native blocks and embedded schemas | `core/src/blocks/` |
| Component catalog and WASM dispatch/lifecycle | `core/src/plugin.rs` |
| DB contracts and PostgreSQL implementations | `core/src/*_repository.rs`, `core/src/postgres*.rs` |
| Ordered DB migrations | `core/migrations/postgres/` |
| Document metadata/public-route extensions | `core/src/global_extensions.rs` |
| Guest/host interfaces | `wit/plugin.wit`, plugin-local `wit/` |
| Editor API/types and UI | `builder/src/api/client.ts`, `builder/src/components/` |
| Translation lookup | `builder/src/i18n.ts`, `builder/src/locales/` |
| Theme/preview CSS | `themes/`, `core/src/theme.rs`, `LayoutCanvas.tsx` |
| Shared Rust rendering helpers | `crates/render-utils/` (`cms-plugin-utils`) |
| Build/test/deployment behavior | manifests, `build.sh`, `scripts/`, `deploy/`, CI |

Preserve saved `plugin` IDs, data fields, schema defaults, CSS classes, and inline
editing attributes. Native blocks need no WIT/WASM package. New external plugins
must not claim reserved built-in IDs. Plugin types (`ui`, `db-ui`, `core`) are
separate from native/WASM rendering backend. Optional install/update changes
state; it does not download, compile, or deploy code.

Treat Rust plugin output, script capabilities, raw HTML, and SVG as real trust
boundaries. Script-tag stripping is not full HTML sanitization; WASM isolation
is not browser isolation. Enforce new permissions server-side. Do not silently
claim to have fixed documented security gaps in a documentation-only change.

## Commands

Run from the repository root. Read [development](docs/development.md) for full
setup, environment handling, artifact paths, and operating-system requirements.

| Purpose | Command |
| --- | --- |
| Install JS dependencies | `npm ci` and `npm --prefix builder ci` |
| Start Core and local PostgreSQL | `npm run core` |
| Start Builder, separate terminal | `npm --prefix builder run dev` |
| Core and Builder unit tests | `npm test` |
| Core tests only | `npm run test:core` |
| Builder tests only | `npm run test:builder` |
| Builder typecheck | `npm --prefix builder run typecheck` |
| Builder production build + typecheck | `npm --prefix builder run build` |
| Shared helper tests | `cargo test --manifest-path crates/render-utils/Cargo.toml` |
| PostgreSQL contracts | `bash scripts/test-postgres.sh` |
| Standalone Core release build | `cargo build --release --manifest-path core/Cargo.toml --locked` |
| Plugins, Core, Builder full build | `./build.sh` |
| Documentation links | `npm run test:docs` |
| Slider isolated browser fixture | `npm --prefix builder run test:slider-e2e` |
| SEO on a running configured site | `SEO_E2E_URL='http://localhost:8080/example' npm run test:seo-e2e` |
| Cookie consent on a running site | `COOKIE_E2E_URL='http://localhost:8080/example' npm --prefix builder run test:cookie-e2e` |

- Rust is pinned by `rust-toolchain.toml`; Core requires Rust 1.88+ and
  PostgreSQL 18 or 19. Use Node.js 22 for documented development/browser scripts.
- `npm run core` starts Compose PostgreSQL only if `DATABASE_URL` is unset.
  Existing volumes retain their original password. Run Core as your normal user.
  Core defaults to port 8080; Builder uses `http://localhost:3000/admin/`.
- Core does not read `.env` itself. Export its environment variables explicitly.
  Compose interpolation and Core process environment are different layers.
- Full builds need `cargo-component` 0.21.1 and WASI targets. `build.sh` prefers
  pnpm when installed and exports a shared `CARGO_TARGET_DIR`; its actual Core
  output is `target/plugins/release/benri-core` by default, despite its final
  printed path. Inspect generated artifacts and lockfile changes.
- Rebuild changed WASM plugins, copy the component to the filename declared by
  its manifest, then restart Core. Verify `CMS_PLUGINS_DIR`. Rebuild/restart
  Core for native renderer or embedded-definition changes.
- PostgreSQL tests require `CMS_TEST_POSTGRES_URL` for an isolated test database.
  Default Core tests skip these contracts. Never point destructive fixtures at
  development content or a production database.
- Browser commands need the browser/runtime specified by each script. Some use
  isolated fixtures, others a configured live site. Consult
  [testing](docs/TESTING.md) before treating a result as acceptance proof.

## Working and verification

- Implement autonomously within the requested scope. Ask only for information
  or authorization that blocks progress; do not substitute a proposal for an
  explicitly requested implementation.
- Use subagents for independent investigation/review when useful and available.
  For parallel implementation, assign distinct file ownership and coordinate
  shared changes. Review the combined result, not just individual reports.
- Prefer existing abstractions and shared UI controls. Keep English/Polish text
  paired and preserve authored content. Check repository-local UI conventions.
- For visual component/editor changes, follow [plugin UI guidelines](docs/plugin-ui-guidelines.md):
  General/Elements navigation, shared element rows, persisted reordering and the
  UI review checklist. These apply to built-in and WASM components alike.
- Use shared shadcn components for sidebar controls, including `ui/tabs.tsx` for
  tabs and `ui/primitives.tsx` for ordinary fields/actions. Add missing shared
  components under `ui/`; do not recreate their appearance in plugin-local CSS.
- Add meaningful regression coverage and run affected checks. Complete the
  required workflow after the final behavioral edit. Do not add ceremonial
  tests for prose or repeat passed checks without a reason.
- For UI/rendering changes, rebuild the affected runtime, restart Core and reload
  Builder when available, then verify the actual editor and saved public page.
  Static tests/builds and isolated fixtures do not prove live behavior. Report
  unavailable sockets, services, browsers, or credentials precisely.
- For documentation changes, verify paths, anchors, commands, defaults, and
  claims against implementation. Do not run deployment or restore commands
  merely because they appear in a guide.
- Review the entire diff against acceptance criteria, preserve compatibility,
  fix actionable findings, and rerun checks affected by those fixes.
- Make small, logically scoped commits when changing code; include only intended
  changes. Do not push, merge, publish, or deploy without explicit authorization.
- Use plain Conventional Commits for commit messages and pull request titles.
  Do not include emojis in any part of a commit message or pull request title.
  See [commit conventions](CONTRIBUTING.md#commit-messages-and-pull-request-titles).
- Finish with what changed, checks and outcomes, and unresolved limitations.
  Distinguish local evidence from hosted CI and a successful build from a tested
  installation. Keep secrets and personal/customer data out of output/fixtures.

## Code Review Rules

Check server-side permissions, saved-content compatibility, schema/default
parity, native/WASM dispatch, script/consent policy, runtime artifact freshness,
editor/public behavior, EN/PL text, and documentation accuracy. Flag unrun checks
and unsupported release-readiness claims. Prefer focused review findings with
concrete triggers and source locations.
