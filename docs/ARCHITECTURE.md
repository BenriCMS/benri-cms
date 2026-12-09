# Architecture

This describes the implemented BenriCMS system. The project and application are called **BenriCMS**;
repository/package names remain `benri-cms`, `benri-builder`, and `benri-core`.
Start with the [documentation index](README.md), [development setup](development.md),
and [feature development guide](feature-development.md).

## Runtime and source boundaries

| Area | Source | Responsibility |
| --- | --- | --- |
| Core executable | `core/src/main.rs` | Startup, shared application state, HTTP router, public-page fallback |
| HTTP handlers | `core/src/api.rs`, `auth.rs`, `audit.rs` | Administrative APIs, input checks, authentication and audit events |
| Persistence contracts | `core/src/*_repository.rs` | Content, plugin data, settings and security interfaces |
| PostgreSQL adapter | `core/src/postgres*.rs`, `core/migrations/postgres/` | SQLx pool, migrations and repository implementations |
| Rendering | `core/src/renderer.rs`, `routing.rs` | Saved-layout rendering, page-route matching, caches and preview markers |
| Component catalog | `core/src/plugin.rs`, `core/src/blocks/` | Embedded block definitions and external WASM components |
| Global extensions | `core/src/global_extensions.rs` | Typed document metadata, public routes and content metadata providers |
| Themes | `core/src/theme.rs`, `file_watcher.rs`, `themes/` | CSS, theme inheritance, templates and file watching |
| Builder | `builder/src/` | React administration, visual editing, content and account management |
| Shared rendering utilities | `crates/render-utils/` | HTML escaping, class/style construction and rendering helpers |

Core uses Axum and Tokio. It serves the Builder build under `/admin`, API routes
under `/api`, public uploads under `/uploads`, theme assets under `/themes`, and
saved pages through the HTTP fallback. Vite serves Builder separately during
local development and proxies backend requests; see [development](development.md).
There is no production React renderer for public pages. Public components can
still emit JavaScript for features such as sliders, consent and galleries.

## Startup

Core reads HTTP security, mail and database configuration, connects to
PostgreSQL, runs embedded SQLx migrations, and checks database health before
serving requests. A single `PostgresDatabase` is exposed through four repository
interfaces in `AppState`. There is no SQLite runtime fallback.

The component registry embeds native definitions, scans external `plugin.json`
files, initializes core plugins, and loads components referenced by saved pages.
It also starts background compilation for external WASM components. Themes and
the saved active-theme setting are loaded; a watcher attempts to monitor theme
CSS/JSON changes. Core registers global extension/content metadata providers,
constructs the Renderer, builds the page-route cache, resolves uploads/admin
paths and starts periodic expired-session cleanup.

`benri-core postgres-migrate` runs migrations without starting HTTP.
`benri-core recovery-link <email>` creates a host-issued recovery link. Operational
configuration and backup procedures belong in [PostgreSQL operations](postgresql-operations.md)
and [production security](production-security.md).

## Persistence

The initial migration defines JSONB page layouts and collection/plugin record
data, BIGINT timestamps, users, sessions, invitations, recovery tokens, login
attempts, settings and the audit log. Later migrations evolve this schema;
`core/migrations/postgres/` is the authoritative DDL.

Generic collections use `collections` and `collection_items`. Plugin schemas
are registered in `plugin_tables`, while their rows are stored in
`plugin_records` as JSONB with `(plugin_id, table_name, id)` identity. Runtime
plugin schemas do not create arbitrary physical SQL tables. The plugin host
checks table ownership and declared dependency reads before repository access.

Built-in visual blocks require neither a plugin database registration nor a
WASM artifact. Their metadata, schema and editor configuration are embedded in
Core. The database's `plugins.wasm_path` column remains relevant to external
core plugin registration; it does not determine the combined catalog.

## Component execution

Saved blocks retain a stable `plugin` identifier. The registry exposes a
combined catalog with a backend discriminator, independently of plugin type:

| Backend/type | Execution |
| --- | --- |
| Built-in UI block | Native Rust function in `core/src/blocks/` |
| External `ui` | WASM component with the render-only WIT world |
| External `db-ui` | WASM render plus capability-checked database imports |
| External `core` | Lifecycle/database component; cannot render a layout block |

The six built-ins are `raw-html`, `button`, `text-block`, `separator`, `badge`
and `image-block`. External definitions cannot replace these reserved IDs.
The editor receives schemas and UI definitions for both backends through the
same catalog API. See [built-in blocks](builtin-blocks.md) and the
[external plugin guide](../plugins/README.md).

External code runs through Wasmtime's component model and the WIT interfaces
in `wit/plugin.wit`; the manifest is not a generic grant to execute arbitrary
host operations. Database imports enforce owned tables and declared dependencies.
The implementation constructs a WASI context but does not preopen filesystem
directories or configure general outbound HTTP access. A manifest's `js`
capability controls treatment of emitted script tags, which is a separate
browser-output concern.

Native and WASM output share script handling, consent policy and preview
wrapping in Renderer. Components without `js` have script tags stripped; capable
components pass through script minification and the configured unclassified
script policy when cookie consent is installed. This is not a universal HTML
sanitizer. Raw HTML intentionally permits custom markup/scripts; site authors
and extension code remain part of the trust model. See [authorization](authorization.md).

## Public rendering and routing

1. HTTP security middleware enforces configured transport policy and headers.
2. The public fallback rejects unknown `/api` addresses rather than treating
   them as page paths. Global public-route providers are checked first.
3. `RouteMatcher` resolves a saved page's `path`; exact routes win over patterns
   such as `/posts/:slug`. Named path segments become render context parameters.
4. Renderer loads the saved layout and recursively renders `root` containers
   and blocks. The registry still scans historical flat `blocks` entries, but
   the current page renderer requires `root` for page content; scanning is not
   legacy-format rendering support.
5. Nested block children are rendered for container-like components, including
   Content Grid/Slider integration. Component context carries route/query
   parameters, block ID and current time. The historical collections context is
   empty; database-capable components use host imports.
6. Renderer adds theme CSS, document metadata, site navigation/footer unless
   hidden, and configured consent output. Preview mode adds block markers.
7. A missing page uses the configured not-found design if available, preserving
   the missing URL and HTTP 404, `noindex, nofollow` and `no-store` headers.

Published-page rendering has an in-process 60-second cache, capped at 1,000
entries, keyed by page and route/query parameters. Previews bypass that cache.
Page invalidation currently clears the page cache rather than deleting one
hashed entry. Component compilation/instance preparation, CSS generation and
public extension responses have separate caches. When adding writes, trace
which of these need invalidation; do not assume one invalidation covers all.

## Global features and content adapters

`GlobalExtensionProvider` is a typed Rust interface registered by Core. Providers
are associated with installed/enabled manifest declarations for `document-head`
and/or `public-routes`. The registry checks reserved paths and collisions.
Document metadata is structured and serialized/escaped by Core; public-route
responses constrain status, content type, caching and optional ETag behavior.
SEO is currently the registered provider for these global features. Merely
adding a manifest does not install a new host provider implementation.

`ContentMetadataProvider` adapters resolve content-specific metadata and sitemap
entries. The current content adapter resolves blog entries; page metadata and
page sitemap records use Core layout/repository paths. Core also contains
explicit blog date/context and global navigation/footer integration. Therefore
this codebase is extensible, but it does not have a strict rule that all
content-specific logic lives outside Core.

## Builder and editing

`builder/src/App.tsx` sets up administration routes and role guards. `AuthContext`
loads authentication status/session state; the Axios integration in
`builder/src/api/auth.ts` manages cookie requests, CSRF headers and unauthorized
responses. Server authorization remains authoritative.

`PageEditor` loads definitions, schemas and page data, maintains layout/history,
and saves JSON. `BlockPalette` and `LayersPanel` use stable IDs; schema-based
forms are complemented by focused custom settings editors. `LayoutCanvas`
requests Core's `/api/render-block` output, mounts it in Shadow DOM with theme
CSS, and adds editing interactions. This shares rendering with the public site
but creates additional obligations for DOM markers, selectors and sizing.
Full-page preview uses `/api/preview/:id`.

Admin preferences, translations and newly created sample defaults are separate
concerns. English/Polish messages live in `builder/src/locales/` and `i18n.ts`;
`utils/sampleContent.ts` localizes new sample data without rewriting existing
authored content. The [feature guide](feature-development.md) maps these paths.

## Themes and security

Themes supply configuration, global styles, per-component CSS, assets and
starter layouts. Per-component CSS keeps the historical
`themes/<theme>/plugin_styles/<id>.css` path for native and WASM blocks. Themes
can inherit base themes; their templates are JSON layouts rather than alternate
Rust renderers. The watcher uses a 300 ms debounce for CSS/JSON files. Reload
availability and existing page caches must be considered during visual checks;
a successful file save alone does not establish that the browser uses new CSS.

Authentication is implemented: hashed passwords, opaque cookie sessions, CSRF,
admin/editor authorization, invitations, recovery, account/session management
and audit logging. Public administrative assets do not expose protected API
content. Production mode requires HTTPS proxy configuration and configured
origins. See [API](API.md), [authorization](authorization.md),
[production security](production-security.md) and [audit logging](audit-logging.md).
