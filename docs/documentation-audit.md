# Documentation reconciliation

Reviewed against the repository source on **2026-12-06**, following the migration
of six basic visual components into Core. This records the documentation work
and its limits; it is not a product/security certification. Start with the
[documentation index](README.md) for the canonical guides.

## Method and source precedence

Commands were checked against root/Builder package scripts, Cargo manifests,
`rust-toolchain.toml`, `build.sh`, Docker/Compose files, deployment/start scripts,
and GitHub workflows. Runtime claims were traced to routes, authorization,
handlers, repositories/migrations, rendering, global providers, themes, Builder
clients/editors and WIT. Existing prose/plans were treated as claims to verify,
not as implementation evidence.

New guides use relative source links and stable symbol names rather than local
machine paths. Topic ownership is listed in the index; narrow feature/operator
guides link to the current architecture/build/testing contracts.

## Main corrections

| Previous claim or problem | Reconciled documentation | Source evidence |
| --- | --- | --- |
| Authentication/multi-user/media/caching absent | Current status and architecture describe implemented behavior and its limits | `auth.rs`, `postgres_security.rs`, `media.rs`, `renderer.rs`, `plugin.rs` |
| Root README mixed working directories and linked missing root API/architecture docs | Short first-run path plus canonical index/development/API links | package manifests, `scripts/run-core.sh`, actual `docs/` paths |
| Pure HTML / no visitor JavaScript / executable alone is the whole deployment | Server rendering plus optional scripts; runtime assets/components/themes are required | `renderer.rs`, plugin script capabilities, `Dockerfile` |
| Every visual component is a separate WASM plugin | Native basic blocks, common catalog and independent backend/type concepts | `blocks/`, `plugin.rs`, shared Renderer dispatch |
| Plugin upload/download service implied | POST registration is 501; UI manages local packages/state, not remote installation/build | route registration, `register_plugin`, optional lifecycle handlers |
| Plugin schemas imply generated SQL tables and automatic feature/uniqueness migrations | Logical schemas and JSONB records with explicit validation/query/compatibility limits | `postgres_plugin.rs`, `plugin_repository.rs` |
| Plugin-defined routes/global head/body WIT APIs implied | Current WIT worlds and compiled host provider contracts are distinguished | `wit/plugin.wit`, `global_extensions.rs`, `main.rs` |
| Flat legacy page layouts shown as current render format | Current API examples require a `root` tree; old `blocks` scanning is not render compatibility | `renderer.rs`, registry scanning, Builder types |
| Default tests/CI described as full-system acceptance | Exact unit/DB/HTTP/browser/live/CI scopes and prerequisites are separate | package scripts, inline tests, `builder/scripts`, workflows |
| Build output names/paths assumed from printed text | Actual shared target path and standalone Core output are documented | `build.sh`'s exported `CARGO_TARGET_DIR`, Cargo commands |
| `.env` assumed to configure any Core/SMTP process | Compose interpolation versus exported/passed service environment is explicit | `scripts/run-core.sh`, Compose files, `Mailer::from_env` |
| Account recovery/invitations assumed to use Builder routes automatically | Existing `/admin` basename mismatch and operator workaround documented | `mailer.rs` URL constructors, Builder `BrowserRouter` basename |
| Script stripping/WASM/cookie policy treated as complete content security | Current authored HTML, SVG, CSP, role and consent boundaries documented | `http_security.rs`, `api.rs`, native Raw HTML, Renderer policy |
| Slider draft promised one dot per child | Current valid-start-position count and child-count cap documented | Slider renderer/controller and sizing helpers |

## Documentation disposition

- Root README is the public project entry, with project/product naming and links.
- `docs/README.md` indexes every current guide and the retained design history.
- Architecture, development, API, testing, feature, native/WASM and WIT guides
  describe source-backed contracts and practical workflows.
- Authoring, PostgreSQL, deployment/image, security, authorization, mail and audit
  guides retain useful operational detail while stating prerequisites and gaps.
- `CONTRIBUTING.md`, `SECURITY.md`, issue/PR templates, `AGENTS.md` and the AI guide
  explain reporting/review, tooling, instruction loading and evidence standards.
- `MVP.md` now points to current status. Cookie/SEO proposal filenames retain
  concise design reconciliation rather than contradictory future-tense contracts.
- Slider's old checked-box draft is replaced by current behavior and a separate
  live acceptance checklist. Alpha's work queue is a reconciled release gate.
- The colocated Builder UI guide remains the control/token/React Aria reference.

## Validation and maintenance

The documentation checker (`npm run test:docs`) uses Python standard-library
code. It checks repository-local inline/explicit-reference links, Markdown ATX
heading anchors and balanced fenced code blocks. It intentionally does not fetch
external links, validate arbitrary Markdown dialects, execute shell commands or
verify source behavior. Negative fixtures exercise missing targets, anchors,
reference definitions and fences; they are validation of the checker itself.
Documentation CI runs it for all pull requests and configured push branches so
source-file moves can also reveal broken guide links.

Concrete JSON examples were parsed and shell command blocks were syntax-checked
where tagged as Bash/sh. The new native Notice renderer test and the UI Notice
package's test/build were executed from temporary fixtures. Core-type and DB-UI
snippets were also compiled as components against the current WIT contracts.
These checks validate the examples without installing experimental components
into the product checkout. Official Codex guidance was consulted for the AI
setup links/behavior; repository development does not require Codex.

Full-stack clean-install, actual browser editing, Docker image build/boot,
SMTP delivery and backup/restore were not exercised in this documentation
pass. The execution environment denies local socket/browser/Docker access.
Commands and operational guidance were reviewed against source, not claimed
as freshly executed production acceptance. Existing
[known limits](status.md) and [release gates](alpha-implementation-plan.md)
remain open until their actual checks pass.

When a future code change alters a contract, update its canonical guide and
this status/history only when relevant. Do not copy stale specifications forward
or mark an acceptance checkbox complete solely because a renderer compiles.
