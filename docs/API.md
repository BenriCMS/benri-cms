# HTTP API

This is a source-backed guide to the implemented API, not a generated OpenAPI
schema. Route registration is in [`core/src/main.rs`](../core/src/main.rs),
handlers in [`api.rs`](../core/src/api.rs), [`auth.rs`](../core/src/auth.rs) and
[`audit.rs`](../core/src/audit.rs). Builder's clients in
[`builder/src/api/`](../builder/src/api/) show the request/response types used by
the application. See the [documentation index](README.md) and
[feature guide](feature-development.md) for development conventions.

## Authentication and transport

The separate local trial controller accepts `POST /api/waitlist` for consented
Cloud launch updates (`{email, language, consent: true}`). This is not a Core
route; its configured URL is returned with the demo UI configuration. See the
[launch signup guide](trying-benri.md#cloud-launch-updates) for storage and
origin restrictions.

The isolated [visitor trial](trying-benri.md) optionally registers
`POST /api/auth/trial-ticket` (administrator session and CSRF required) and
`POST /api/auth/trial-entry` (one-use, 30-second ticket redemption). These routes
are absent unless `CMS_TRIAL_MODE=true`; normal installations keep the login
flow below. Trial passwords are retained only by the local control service. Trial mode
also provides authenticated `POST /api/trial/preview` to render unsaved
`{page_id, path, layout, site_elements}` without persistence. Browser page saves
and standalone `GET /api/preview/:id` are denied in trial mode. The normal
installation APIs retain their existing behavior.

Administrative endpoints use the `cms_session` cookie, not a bearer-token API.
Login and initial setup return `{ "user": { "id", "email", "role" },
"csrf_token": "..." }` and set an HttpOnly, SameSite=Strict cookie. The cookie
is Secure in production or when configured explicitly. The role is `admin` or
`editor`. `GET /api/auth/me` returns the user and current CSRF token.

For authenticated POST/PUT/DELETE requests, preserve the cookie and send
`X-CSRF-Token` with that session's token. This includes render-block POSTs and
logout. Public setup/login/invitation/recovery flows are exceptions handled by
their own validation. Builder's Axios auth module handles this automatically.
Session lifetime and idle expiry are configurable; expired, revoked or disabled
accounts receive 401. Authentication errors commonly return JSON `{ "error":
"..." }`.

Most APIs default to authenticated access. Administrator-only groups include
user administration, mail/audit access, plugin mutations, theme mutations and
writes to global site settings. Editors can manage pages, collection content,
media and their own account/session. Consult the complete
[authorization matrix](authorization.md) before introducing endpoints.

Anonymous access includes health/auth entry flows, public page routes and
assets, and GET `/api/theme/css`, `/api/theme/config`, `/api/page/plugin-css`.
Theme catalogs, page previews and component catalogs require a session.
CORS uses explicit configured origins with credentials. Production requests
must arrive through the configured trusted HTTPS proxy; see
[production security](production-security.md). CORS is not an authorization
mechanism.

## Endpoint groups

Paths below include `/api`; `:id`, `:name` and `:token` are path parameters.
Unless marked public or admin, they require an authenticated admin/editor.

### Health and accounts

| Method | Path | Access / behavior |
| --- | --- | --- |
| GET | `/api/health/live` | Public; `{ "status": "ok" }` |
| GET | `/api/health/ready` | Public; settings/database probe, 200 ready or 503 unavailable |
| GET | `/api/auth/status` | Public; setup/token requirements, authenticated flag and user |
| POST | `/api/auth/setup` | Public; initial admin only, credentials plus optional `setup_token` |
| POST | `/api/auth/login` | Public; `{ "email", "password" }`; creates session |
| POST | `/api/auth/password-recovery` | Public; `{ "email" }`, nondisclosing recovery response |
| POST | `/api/auth/password-recovery/:token` | Public; `{ "password" }`, consumes recovery |
| GET / POST | `/api/auth/invitations/:token` / `.../:token/accept` | Public; inspect invitation / accept with `{ "password" }` |
| GET / POST | `/api/auth/me` / `/api/auth/logout` | Own session |
| PUT | `/api/auth/password` | `{ "current_password", "new_password" }` |
| GET / DELETE | `/api/auth/sessions` | List own sessions / revoke all own sessions |
| DELETE | `/api/auth/sessions/:id` | Revoke own session |
| GET / POST | `/api/auth/users` | Admin; list / invite user with `{ "email", "role" }` |
| PUT / DELETE | `/api/auth/users/:id` | Admin; update `{ "role", "disabled" }` / delete |
| PUT | `/api/auth/users/:id/password` | Admin; reset `{ "password" }` |
| POST | `/api/auth/users/:id/invitation` | Admin; resend invitation |
| GET / POST | `/api/auth/mail` / `/api/auth/mail/test` | Admin; mail status / send test |
| GET | `/api/auth/audit-log` | Admin; audit events; see [audit logging](audit-logging.md) |

Recovery tokens expire after one hour; invitations after 48 hours. Login lockout,
password requirements, revocation and last-administrator protections are
implemented in the security handlers/repository; see [authorization](authorization.md)
and [email delivery](email-delivery.md).

### Pages, layout and rendering

| Method | Path | Behavior |
| --- | --- | --- |
| GET / POST | `/api/pages` | Paginated list / create `{ "id", "path", "layout" }` |
| GET / PUT / DELETE | `/api/pages/:id` | Read / update `{ "layout", "path"? }` / delete |
| GET | `/api/preview/:id` | HTML page with editor markers |
| POST | `/api/render-block` | `{ "block": { "id", "plugin", "data" }, "context"?: { "block_id" } }`; HTML fragment with preview wrapper |
| GET | `/api/pages/:id/seo-preview` | Structured SEO preview; optional SEO availability applies |
| GET / PUT | `/api/admin/page-order` | Read/save Builder page ordering |

`GET /api/pages?limit=20&offset=0` returns an envelope, not an array:

```json
{
  "items": [{ "id": "about", "path": "/about", "title": "About" }],
  "total": 1,
  "limit": 20,
  "offset": 0
}
```

`GET /api/pages/about` returns `{ "id", "path", "layout" }`. Creation returns
`{ "id", "path" }`, update returns `{ "id" }`, and successful deletion returns
204 with no body. Do not rely on every missing update/delete target returning
404: individual handlers and repositories determine that behavior.

Palette applications stamp an opaque `_site_palette_revision` on saved layouts
and shared navigation/footer objects. Clients must round-trip this marker when
updating loaded content. A draft holding an older marker is rejected with 409
instead of restoring pre-palette colors; reload and reconcile the draft before
retrying. The page comparison and shared-setting compare-and-set are atomic.

Use the current tree format for new pages:

```json
{
  "id": "about",
  "path": "/about",
  "layout": {
    "title": "About",
    "hideNavigation": false,
    "hideFooter": false,
    "root": {
      "type": "container",
      "id": "root",
      "flex": { "display": "flex", "flexDirection": "column" },
      "children": [
        {
          "type": "block",
          "id": "intro",
          "plugin": "text-block",
          "data": { "content": "<h1>About our project</h1>", "align": "left" }
        }
      ]
    }
  }
}
```

Containers contain layout nodes. Blocks can also have `children` for supported
nested components. `plugin` remains the stable component ID for both native and
WASM renderers. `layout.browser_title`, `layout.seo` and optional styles also
exist; use catalog schemas and [`PageLayout`/`BlockNode` types](../builder/src/api/client.ts)
for field details. The client type and registry retain historical `layout.blocks`
references, but the current page renderer renders page content only from `root`.
Do not send flat `blocks` as a replacement for the tree.
Page updates return 404 if the target disappeared before persistence. Editor
writes atomically compare preserved legacy `localization.site_elements` with the
saved snapshot and return 409 if an administrator changed it during enrichment.
The final enriched document is also checked; editor enrichment never touches
that protected subtree.

Page paths support named dynamic segments such as `/posts/:slug`. A path claimed
by a global extension is rejected with 409. Save handlers check selected metadata
fields; they do not provide universal schema validation of every nested block.

### Combined component catalog and optional plugins

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/api/plugins` | Array of native and external component definitions/status |
| GET | `/api/plugins/:id` | Definition: id, runtime, metadata, schema, ui_config, capabilities, dependencies |
| POST / DELETE | `/api/plugins/:id/install` | Admin; install/uninstall optional feature, preserving saved settings |
| POST | `/api/plugins/:id/enable`, `/disable`, `/update` | Admin; optional feature lifecycle |
| POST | `/api/plugins` | Admin route exists but returns 501; filesystem registration is used |

List entries include `id`, `name`, `version`, `runtime`, `metadata`, `schema`,
`ui_config`, `capabilities`, `dependencies`, `optional`, `installed`, `enabled`,
`installed_version`, `update_available`, `status`, and `error`. `runtime` is
`builtin` or `wasm`. Built-ins are always available, nonoptional and
installed/enabled without a WASM file. External artifacts may be missing, in
which case status reports an error. Optional install state is separate from
manifest discovery and from successful WASM execution.

Capabilities include `ui`, owned `db` tables, `http`, `fs`, and `js`;
dependencies list plugin IDs. Schemas describe fields/defaults, while `ui_config`
describes form presentation. Do not infer native/WASM execution from capabilities.
See [built-ins](builtin-blocks.md) and [plugin development](../plugins/README.md).

Optional-feature administration routes:

| Method | Path |
| --- | --- |
| GET / PUT / DELETE | `/api/plugins/seo/settings` |
| POST | `/api/plugins/seo/validate` |
| GET / PUT / DELETE | `/api/plugins/cookie-consent/settings` |
| GET / PUT | `/api/plugins/cookie-consent/integrations` |
| GET | `/api/plugins/cookie-consent/diagnostics` |

Reads follow authenticated access; mutations require admin. Availability depends
on optional installation state; handlers can return 409 when a feature is not
installed. The current [SEO guide](../plugins/seo/README.md) and
[Cookie Consent guide](../plugins/cookie-consent/README.md) describe configuration;
handler validators/client types are authoritative for detailed settings and reset
options. Historical design notes are listed separately in the documentation index.

### Collections and media

| Method | Path | Behavior |
| --- | --- | --- |
| GET / POST | `/api/collections` | Names array / create `{ "name", "schema" }` |
| GET | `/api/collections/:name` | `{ "name", "schema" }` |
| GET / POST | `/api/collections/:name/items` | Paginated envelope / create `{ "id", "data" }` |
| GET / PUT / DELETE | `/api/collections/:name/items/:id` | Read `{ "id", "data" }` / update `{ "data" }` / delete |
| GET | `/api/media` | Uploaded images and usage metadata |
| POST | `/api/media/upload` | Multipart `file`; returns url, filename, content_type, size |
| DELETE | `/api/media/:filename` | Delete uploaded media subject to handler checks |

Item lists use `items`, `total`, `limit`, `offset`, like page lists. Creating a
collection accepts lowercase ASCII letters, digits and underscores and rejects
existing collection/plugin-table names with 409. Plugin-owned tables are exposed
through the content UI: listing and mutation handlers resolve their owner and
use `PluginRepository`. The single-item GET handler currently delegates to the
generic `ContentRepository`; do not assume all collection routes are symmetrical
for plugin-owned records.

Image upload accepts detected PNG, JPEG, WebP, GIF, SVG or ICO content up to
20 MiB; the multipart route allows 21 MiB total. Upload errors may return JSON
messages. Public media URLs use `/uploads/:filename`.
Responsive raster variants accept `?width=160|320|480|640|960|1280|1920|2560`
(one integer value). Original URLs keep their original bytes; successful variants
return WebP. See [public performance](public-performance.md) for caching, limits
and non-cacheable fallback redirects.

### Site settings, themes and templates

| Method | Path | Access / behavior |
| --- | --- | --- |
| GET / PUT | `/api/site/identity` | Read / admin write website identity |
| GET / PUT | `/api/site-elements` | Read / admin write shared navigation/footer |
| GET / PUT | `/api/site/not-found-page` | Read / admin write `{ "page_id": "id" }` or null |
| GET | `/api/themes`, `/api/themes/:id` | Theme catalog/configuration |
| POST | `/api/themes/:id/activate` | Admin; activate theme |
| GET | `/api/themes/:id/css` | Theme CSS; authenticated |
| GET | `/api/theme/css`, `/api/theme/config`, `/api/page/plugin-css` | Public active CSS/config/editor component CSS |
| PUT / DELETE | `/api/theme/colors`, `/api/theme/site-font` | Admin; set/reset overrides |
| PUT | `/api/theme/date-display`, `/api/theme/custom-font/google` | Admin; date formatting / Google font configuration |
| POST / DELETE | `/api/theme/custom-font/upload` / `/api/theme/custom-font` | Admin; multipart custom font / remove |
| GET | `/api/templates`, `/api/templates/:template_id` | Active-theme templates |
| GET | `/api/themes/:theme_id/templates/:template_id` | Specific theme template |

Theme list is `{ "themes": [...], "active_theme_id": "..." }`; template list
is `{ "templates": [...] }`. A template response contains starter `layout`,
name, description and icon, plus optional `site_elements` defaults containing
`navigation` and/or `footer` objects. These defaults are separate from the page
layout because navigation/footer are site-wide settings. Builder initializes
them only for administrators after successful page creation, preserving existing
settings. Saving a template-derived page still uses page CRUD.

`PUT /api/site-elements` accepts navigation/footer values and optional Boolean
`only_if_missing`. When true, each value is written only if its setting does not
exist, using an atomic compare-and-set. Existing values, including saved empty
objects, are preserved. Omission retains ordinary update behavior. Admin
authorization and CSRF requirements are unchanged.
Theme assets are public at `/themes/:theme_id/...`.

## Status codes and response formats

There is no universal JSON error envelope. Auth and some upload/validation
handlers return `{ "error": "..." }`; many content endpoints return only an
HTTP status. Axum extractor errors can use their own text responses. Inspect
status and Content-Type before parsing a response. Common outcomes include:

| Status | Typical meaning |
| --- | --- |
| 400 | Invalid fields, rejected settings or malformed request |
| 401 | Missing/expired/revoked session |
| 403 | CSRF mismatch, wrong role, setup-token failure |
| 404 | Unknown resource; unknown API routes do not render public pages |
| 409 | Setup already completed, unavailable optional state, name/path collision |
| 413 / 415 | Upload too large / unsupported content |
| 422 | Optional external plugin artifact unavailable |
| 429 | Login lockout; auth JSON can include `retry_after` |
| 500 / 501 / 503 | Handler failure / registration unimplemented / readiness unavailable |

API/admin responses receive `X-Robots-Tag: noindex, nofollow`; auth responses are
no-store. Published-page and global extension responses have distinct HTML/XML
and caching contracts described in [architecture](ARCHITECTURE.md).
