# Developing a feature

Use this guide to follow a change across persistence, HTTP, rendering and the
Builder. Read [setup/build instructions](development.md),
[architecture](ARCHITECTURE.md), [API contracts](API.md),
[testing](TESTING.md) and [repository contribution rules](../CONTRIBUTING.md).
For agent-assisted work also read [AI development](ai-development.md).

## Choose the owning layer

| Requirement | Start here |
| --- | --- |
| Change a basic visual element | `core/src/blocks/<name>.rs`, embedded definition, matching theme CSS |
| Add an independently shipped visual/data extension | `plugins/<id>/`, WIT contract and plugin guide |
| Change shared markup/style helpers | `crates/render-utils/src/lib.rs`; inspect native and external consumers |
| Store core content, settings or security state | Relevant repository trait and `postgres_*.rs` implementation |
| Change administration workflow | Builder screen/editor, API client and role handling |
| Change public route/document metadata | `global_extensions.rs`, content adapters and registration in `main.rs` |
| Change application-wide browser title/site identity | `site_identity.rs`, site API and Builder website settings |
| Change a theme or starter page | `themes/<id>/`; distinguish CSS from saved page content |

A small built-in UI block does not need its own Cargo package, WIT bindings,
WASM file or install state. Native blocks compile with Core and retain existing
`plugin` IDs. External `ui`, `db-ui` and `core` components serve different needs;
choose using [built-in contracts](builtin-blocks.md) and the
[plugin guide](../plugins/README.md), not renderer line count alone. Existing
components should not change backend as an incidental part of a styling fix.

## Trace the existing behavior first

Read `AGENTS.md` and check `git status`. Follow one real request from the
Builder client through route registration, authorization, handler, repository
and rendered result. Search for stable IDs, data fields, CSS classes and editor
markers across Core, Builder, themes and fixtures. Inspect persisted layout
shape and legacy aliases before renaming a field.

For substantial work define observable acceptance criteria: for example, an
editor can add/edit a block, save it, reopen it with the same data, and see the
same result on the published route at mobile and desktop widths. Specify what
should happen for empty data, missing resources, invalid requests and each role.
Tests and code changes should support those outcomes.

## Persistence changes

1. Decide whether this is core-owned storage, a generic collection, a settings
   value, or plugin-owned records. Avoid adding a physical table for each visual
   component. Plugin table schemas/rows already use shared JSONB storage.
2. Add the contract to the relevant `content_repository.rs`,
   `plugin_repository.rs`, `settings_repository.rs` or `security_repository.rs`
   only if the existing methods do not express it. Update every implementation
   and test double required by the trait.
3. Implement SQL behavior in the matching `postgres_*.rs`. Preserve ownership,
   parameter binding, JSON representation, timestamps and existing transaction
   boundaries. Repository methods are currently synchronous facades over SQLx
   through the runtime helper in `postgres.rs`; follow the local pattern.
4. For DDL changes add a new ordered SQL migration under
   `core/migrations/postgres/`. Existing applied migrations are checksummed;
   extend rather than rewriting deployed history. Startup and the
   `postgres-migrate` command execute the embedded migrator.
5. Put database contract cases beside the existing ignored contract tests in
   the relevant PostgreSQL module. Run them against an isolated database using
   [testing instructions](TESTING.md). If a write spans multiple records or
   changes a security invariant, test rollback/concurrency or affected session
   state as appropriate.

A new field may need backward-compatible defaults when reading old JSONB
records. Decide explicitly whether missing and empty mean the same thing.
Changing a schema default does not update already saved page data.

## HTTP and authorization

Register the actual method/path in `core/src/main.rs`, implement the handler in
its owning module, and update the TypeScript client in `builder/src/api/`.
Use [API.md](API.md) to keep request bodies, pagination and errors consistent.
Plugin upload/registration is not implemented by POST `/api/plugins`; use the
filesystem extension workflow rather than assuming that endpoint installs code.

`auth::access_level` defaults unlisted API routes to authenticated access. That
is not enough for administrative writes: explicitly classify new global
configuration, user/security or plugin operations as administrator-only and
extend the authorization matrix/tests. Only make an endpoint public for a
concrete public requirement. Authenticated mutations need CSRF; the existing
client handles cookie/token transport. Frontend guards improve navigation but
do not replace server checks.

Validate boundaries actually needed by the feature: field type/length, allowed
values, referenced resource, ownership and conflicts. The current API is not a
universal JSON-schema validation layer. Preserve the handler's response format
or document deliberate changes; some handlers use status-only errors.

Decide which caches a write affects. Page path changes require route-cache
refresh, page changes require render-cache invalidation, and sitemap/public
extension data requires public-route cache invalidation. Theme/CSS and component
compilation caches are separate. Check analogous write handlers and test an
already cached response when stale output is a risk.

For security-sensitive/admin actions consider audit events in `audit.rs` and
follow [audit logging](audit-logging.md). Never log credentials, session tokens,
recovery links or full sensitive payloads.

## Rendering and public routes

Keep output ownership explicit. A renderer produces an HTML fragment; Renderer
assembles the document and adds shared CSS, navigation/footer, metadata and
consent behavior. Native and WASM fragments must continue through the shared
script/consent policy and preview wrapping. Test both preview and published
modes when changing dispatch or wrapping.

Preserve the selectors and `data-*` attributes consumed by `LayoutCanvas`,
inline editing and browser fixtures. For instance, button editing uses
`data-button-element-key="label"` and `.button__text`, while text content uses
`data-text-block-editable="content"`. Shadow DOM requires explicit theme CSS;
a published-page selector that depends on ancestors outside the shadow root
may need a corresponding canvas context rule.

Page routing is driven by saved page paths in `routing.rs`, with exact routes
before named-parameter routes. To add site-wide routes or document metadata,
use the typed `GlobalExtensionProvider` registry and register the provider in
Core. Declare matching manifest extensions and keep route claims away from
reserved paths. For new dynamic content, add a `ContentMetadataProvider` adapter
rather than coupling SEO to another plugin's table names. A WIT renderer does
not gain public-route hooks just because a manifest names them.

## Builder editing and localization

Follow the [plugin UI guidelines](plugin-ui-guidelines.md) for component tabs,
element navigation, reordering, shared controls and UI acceptance evidence.

Follow the existing frontend paths:

- `App.tsx`, `components/layout/AdminSidebar.tsx`: routes, navigation and role guards.
- `components/screens/`: page/media/settings/account flows.
- `components/editor/PageEditor.tsx`: loading, selection, history and saving.
- `BlockPalette.tsx`, `LayersPanel.tsx`: insertion, labels and hierarchy.
- `components/editor/pageEditor/editors/`: focused settings editors;
  `components/form/DynamicForm.tsx`: schema/UI-driven controls.
- `LayoutCanvas.tsx` and `pageEditor/canvasImageEditing.ts`: rendered canvas,
  inline interaction and crop controls.
- `api/client.ts`, `api/auth.ts`: shared contracts and authentication transport.

Keep feature-specific editor behavior in focused modules. Add schema/defaults
and UI field definitions once in the owning component definition; reuse them
through the combined catalog. Custom editors should agree with generic forms
about empty values, ordering and defaults. Preserve IDs and full data during
reorder/duplicate/move operations, including nested children.

Use the existing English/Polish translation mechanisms in `i18n.ts` and
`locales/`. Component labels/descriptions have their own plugin locale mapping;
schema labels and sample copy also have dedicated dictionaries. New sample
content should use `utils/sampleContent.ts` and schema default helpers. This
localization is for newly created defaults/templates, not a bulk translation
of saved user content. Test technical fields such as IDs, URLs, enum values and
CSS remain unchanged. Preserve both languages when adjusting user-facing copy.

Theme CSS remains under `themes/<theme>/plugin_styles/<id>.css`, including native
blocks. Use existing theme variables and overrides. Confirm changes in both
Canvas Shadow DOM and the actual published page; a component fixture alone
does not cover Builder state, saving or site settings.

## Finish and review

Run the relevant checks in [TESTING.md](TESTING.md). Add behavioral tests for
changed logic at the lowest meaningful layer, then verify the affected workflow
against a configured Core/Builder. Rebuild changed WASM and restart Core before
checking it; native renderer changes also require a Core rebuild/restart.

Review the combined diff for source definitions, runtime artifacts, source/image
packaging, cache invalidation, legacy data, EN/PL text and documentation links.
Report what passed, what was blocked, and whether evidence came from static
checks, an isolated fixture or a live configured site. Follow the repository's
commit/review rules; deployment and pushing require explicit authorization.
