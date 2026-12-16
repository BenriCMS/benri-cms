# Current implementation and known limits
Reviewed: 2026-12-09
It is not a versioned compatibility promise, a roadmap deadline, or a claim that every
installation workflow has passed a release test. See the [documentation
index](README.md) and [release checklist](alpha-implementation-plan.md).

## Implemented

| Area | Current behavior | Main source/reference |
| --- | --- | --- |
| Core | Rust/Axum HTTP server, administration API, public page rendering, exact/parameterized paths | [Architecture](ARCHITECTURE.md), [routes](../core/src/main.rs) |
| Persistence | PostgreSQL 18 and 19 only; ordered migrations, repository interfaces, JSONB layouts/records | [PostgreSQL](postgresql.md), [migrations](../core/migrations/postgres/) |
| Accounts | First-administrator setup, cookie sessions, CSRF, administrator/editor roles, invitations, recovery, session revocation and audit events | [Authorization](authorization.md), [security](production-security.md) |
| Builder | React/TypeScript visual editor, nested layouts, inline editing, media, templates, shared controls, EN/PL administration UI | [Authoring](authoring.md), [feature guide](feature-development.md) |
| Native blocks | Raw HTML, Button, Text Block (including headings), Separator, Badge and Image compiled into Core | [Built-in blocks](builtin-blocks.md) |
| External components | Local manifests, lazy/cached WASM loading, UI/DB UI/core types and declared DB ownership/dependencies | [Plugin guide](../plugins/README.md), [WIT](../wit/README.md) |
| Optional extensions | Local catalog with install/enable/disable/update/uninstall state; retained settings | [API](API.md), [plugin guide](../plugins/README.md) |
| Website presentation | Theme CSS/assets/templates, colors/fonts, site title/favicon, shared navigation/footer and custom HTTP 404 design | [Authoring](authoring.md) |
| Visitor controls | Section target picker and an addable light/dark navigation toggle; website multilingual authoring deferred to a separate plugin PR | [Authoring](authoring.md#section-navigation-and-visitor-appearance) |
| Product/docs starters | Alternative English/Polish BenriCMS homepage starters (one homepage per installation); configurable Markdown docs with search, code highlighting and independent Core docs-server mode | [Documentation sites](documentation-sites.md) |
| Local demo tooling | Loopback visitor app with isolated demo creation, starter seeding, prepared spares, automatic editor entry, browser recovery and expiry; no public provisioning service | [Visitor trial](trying-benri.md), [demo operator guide](../deploy/demos/README.md) |
| SEO | Optional Core metadata/public-route provider gated by the SEO package; descriptions, canonical/social tags, robots and sitemap/index/shards | [SEO](../plugins/seo/README.md) |
| Consent | Optional WASM banner plus Core bootstrap, script classification, revisioned settings/integrations and GA4 preset | [Cookie consent](../plugins/cookie-consent/README.md) |
| Caching | In-process page/component caches, theme reload and metadata route caching/invalidation; no distributed CDN service | [Architecture](ARCHITECTURE.md) |
| Packaging | Source Docker builds and committed-source/image transfer scripts with PostgreSQL/Caddy Compose files | [Development](development.md), [image guide](docker-image-install.md) |

## Compatibility and scope limits

- Self-hosting includes all CMS features without software fees. BenriCMS Cloud is
  planned paid managed hosting; public demo creation, Cloud accounts, checkout,
  verified payment conversion and automatic website publication are not yet
  available. Domain, infrastructure and payment accounts have not been set up.
  Follow the [launch plan](benri-launch-plan.md).

- Saving a page updates its live layout. A generic page draft/publish stage,
  page version history, and automatic rollback UI are not implemented. Blog
  records have a separate status field; that does not make page saves staged.
- The current renderer consumes a `root` layout tree. Registry scanning and
  some types still recognize historical flat `blocks`; this is not support for
  rendering that old shape. Use the [API examples](API.md).
- The Plugins screen's Marketplace lists local packages. It does not download,
  upload, compile or upgrade artifacts from a remote registry. Installation
  state changes do not replace cached WASM or invoke every declared lifecycle
  export. Read [plugin lifecycle behavior](../plugins/README.md).
- Plugin logical table schemas/records use shared PostgreSQL storage, not a
  separately generated SQL table for each schema. Declared uniqueness/features
  do not automatically become SQL constraints or full editor workflows.
- HTTP/filesystem manifest flags do not create general corresponding WIT APIs.
  Global metadata/routes require compiled Core providers; a manifest alone
  cannot register arbitrary new host behavior.
- Runtime distribution includes Builder assets, themes and external components
  alongside the executable. Public interactive components may emit JavaScript.
- The repository does not claim support for SQLite, wildcard/regex routing,
  generic plugin hot replacement, distributed caching, or untrusted multitenancy.

## Known operational and security gaps

These are existing implementation/deployment limits, not fixes made by the
current documentation pass.

| Gap | Consequence / next evidence |
| --- | --- |
| Authored HTML and SVG are trusted | Raw HTML permits scripts; script-tag removal is not general HTML sanitization; SVG bytes are served same-origin; CSP lacks a restrictive `script-src`. Do not treat editor roles or WASM as browser isolation. See [security](production-security.md). |
| Account links omit Builder's `/admin` basename when the public URL is the domain root | Generated invitation/recovery links need the documented path adjustment. Do not change the site's base URL blindly; see [email caveat](email-delivery.md#current-account-link-path-limitation). |
| `build.sh` retains its shared `CARGO_TARGET_DIR` while building Core | The actual default full-build executable is `target/plugins/release/benri-core`, despite a different final printed path. Use [build paths](development.md#build-the-complete-application). |
| Compose interpolation is not application environment loading | `.env` values only reach Core if YAML explicitly passes them. Supplied Compose services do not forward optional mail settings automatically. See [email](email-delivery.md) and [development](development.md). |
| Local Compose publishes plain HTTP on all interfaces; runtime image has no dedicated `USER` | Local defaults are not hardened public deployment settings. Non-root runtime, tested image pinning and clean-install acceptance remain release work. |
| Backup/restore recipes lack an automated clean-stack release gate | Back up PostgreSQL and uploads together; rehearse restore into an isolated installation and record outcomes before a release. See [operations](postgresql-operations.md). |
| Retention and storage cleanup are partial | Session cleanup exists; other token/audit retention and uploaded-font cleanup need explicit follow-up. See [audit logging](audit-logging.md) and release checklist. |
| Source attribution is inventoried; built distributions still need artifact-specific review | [Third-party notices](../THIRD_PARTY_NOTICES.md) records locked dependencies, artwork and preserved notices. The source gate passes; 41 binary-distribution notice gaps remain. Review the actual toolchain/image contents, corresponding source and artifact checksums before a binary release. No LTS/support schedule is declared. |

## Verification boundaries

Unit and renderer regression tests can run without a live installation. The
PostgreSQL contracts, HTTP restart tests, browser fixtures, real Builder/public
checks and clean Docker/restore checks are separate. Current CI coverage is
listed in [testing](TESTING.md); do not infer missing jobs from this table.

The documentation audit checks commands/contracts against source and validates
local links. It does not close the gaps above or certify a publicly hardened
release. Release notes should identify tested versions/environments and retain
explicit limitations until the required acceptance evidence exists.
