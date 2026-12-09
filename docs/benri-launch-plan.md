# BenriCMS website, documentation and Cloud launch plan

Tracking update (2026-12-08): remaining work now has scoped GitHub issues in
[specifications and issue backlog](specifications.md). Public-alpha source and
website preparation, including a hosting waitlist, is separate from the later
Cloud service. The dated checkpoints and original checkboxes below preserve
design/evidence context; unchecked rows do not establish that current source
lacks a feature. Use the linked issues for current work and acceptance criteria.

Status: implementation plan agreed on 2026-12-07. Unchecked work is planned,
not an available service. The [current product status](status.md) remains the
source for existing CMS behavior; this document does not establish a deployed
website, operational payments, or safe public demo hosting.

## Visitor trial checkpoint

The local visitor-facing app now lives in `app/trial/`; see
[trying BenriCMS](trying-benri.md). Homepage starters make **Try BenriCMS** primary
and retain free self-hosting. The local app provisions per-visitor CMS instances,
seeds EN/PL content, prepares spare workspaces and opens the real editor through
a one-use authenticated handoff. A browser cookie remembers the workspace. It includes bounded creation, retry and expiry cleanup.
This is a loopback development implementation. `app.benri.com` remains the intended
public address; this change does not deploy it or complete account/billing work.

## Current implementation checkpoint

The first local implementation contains the EN/PL
[product theme](../themes/benri/README.md), a reusable
[documentation publisher and Core server](documentation-sites.md), and
[isolated local demo tooling](../deploy/demos/README.md). These are reviewable
source deliverables; the complete visitor-to-paid-hosting journey remains work
in Actions 3–6. Domains, hosting infrastructure and payment accounts are not set
up yet, as confirmed on 2026-12-07.

Local checks cover generated article links/anchors, a differently branded
documentation fixture, Core documentation routes and demo configuration/cleanup
logic. Actual browser and network-server launches are blocked by sandbox socket
permissions; Docker daemon access is denied. Container startup, real Builder
save/reload, clipboard/search interactions and deployed HTTPS remain acceptance
work. Do not mark the overall website/docs/demo phases complete from builds.

Verified locally on 2026-12-07:

| Check | Result and boundary |
| --- | --- |
| `npm test` | 160 Builder tests and 77 Core tests pass; four PostgreSQL contracts and the external-component fixture are excluded by default |
| Explicit homepage fixture | English and Polish starters pass shared Renderer checks with the real five WASM components and seeded site elements; rendered HTML retained in `/tmp/benri-homepage-preview` |
| `npm --prefix builder run build` | Typecheck and production bundle pass; existing bundle-size warning remains |
| `npm run test:docs-site` / `npm run docs:build` | Seven regressions pass; 24 guides generated with a complete local link/anchor audit |
| `npm run test:demo-manager` | Twelve offline isolation, integrity and lifecycle tests pass; Docker calls are mocked |
| Generated demo Compose parser | `docker compose config --quiet` passes for a private local fixture; no container was started |
| `npm run test:docs` | 41 Markdown files and 371 local links/anchors checked; external URLs are not fetched |

The documentation CI workflow now includes site generation and demo-tool
regressions. Hosted CI has not been run as part of this local implementation.

## Product commitments

- **BenriCMS** is the CMS. Self-hosting is free forever, with all CMS features,
  including the documentation starter and bundled plugins. Operators pay their
  own infrastructure/domain costs; there is no BenriCMS software subscription.
- **BenriCMS Cloud** is the paid managed hosting service for the same CMS.
  Describe it as “Managed hosting for BenriCMS.” Plans charge for resources and
  operations, such as storage, traffic, backups and maintenance, rather than
  unlocking CMS features.
- The product website is built with BenriCMS. Documentation uses a reusable
  documentation starter that other projects can configure with their own
  branding, navigation and content.
- Visitors can build a real website in a temporary private demo. They can then
  claim it, choose hosting and publish that exact website after payment.
  Temporary work must survive refresh and checkout interruptions until its
  stated expiry. Payment purchases ongoing hosting and retention.
- Keep a route to self-hosting and portable content alongside Cloud. Do not
  introduce Cloud activation, billing checks or provider credentials into the
  self-hosted CMS startup or ordinary editing/rendering paths.

Suggested homepage copy: **“Build freely. Host your way.”** Follow with
“Self-host BenriCMS free forever, or let BenriCMS Cloud handle the hosting.”
Primary actions are “Try BenriCMS” and “Self-host for free”; the paid
conversion action is “Choose hosting and publish.” Keep English/Polish labels
paired using the existing localization conventions.

## Addresses and ownership

These are intended addresses, subject to ownership and DNS confirmation.

| Address | Responsibility |
| --- | --- |
| `benri.com` | Product website, examples, hosting explanation and pricing |
| `docs.benri.com` | BenriCMS documentation using the reusable documentation starter |
| `app.benri.com` | Cloud accounts, project dashboard, billing and editor access |
| Separate registrable preview domain | Visitor-authored demo pages and their assets |
| Customer site address/custom domain | Paid published website and certificate |

Do not host arbitrary visitor HTML or SVG on the product, documentation or
account origin. A different registrable preview domain also separates those
pages from the product's browser same-site boundary. CMS session cookies must
remain host scoped. No shared parent-domain account cookie should be sent to
customer sites. DNS/TLS configuration is a deployment task, not a feature
automatically supplied by naming a subdomain.

## Action 1: Product website starter

- [x] Add a reusable BenriCMS product theme and editable homepage template using
  the existing layout tree and block IDs.
- [ ] Explain the product, show the editing workflow, and provide working links
  to documentation, source and the self-hosted installation guide.
- [x] Present “Self-hosted — free forever” alongside “BenriCMS Cloud — managed
  hosting.” Do not invent prices, capacity allowances or service guarantees.
- [x] Describe Cloud/demo as upcoming until its real creation flow is available;
  do not give a decorative button the appearance of an operational service.
- [ ] Verify template creation, editing, save/reload and published output in
  Builder at desktop and mobile widths, including keyboard navigation.

Acceptance: a fresh site can use the template, edit its actual CMS content,
save it, reopen it and render the homepage through Core. Existing user pages
and theme settings are preserved. No payment is needed to use the starter.

## Action 2: Reusable documentation starter

- [x] Provide configurable project name/branding, navigation groups and article
  order, with a consistent article layout across projects.
- [ ] Render heading anchors, breadcrumbs, a table of contents, code examples,
  previous/next navigation and responsive mobile navigation.
- [ ] Add search over published documentation with accessible result links and
  useful empty/no-result states.
- [ ] Publish the canonical guides indexed in [docs/README.md](README.md),
  rather than maintaining a second manually copied body of BenriCMS documentation.
  Preserve repository links and rewrite article/anchor links for public routes.
- [x] Define how another project supplies its own Markdown and configuration;
  avoid embedding BenriCMS-specific article titles or navigation in the renderer.
- [ ] Integrate routing, metadata, assets and packaging explicitly in Core;
  an arbitrary WASM manifest alone cannot register documentation routes.
- [ ] Include the starter in self-hosted distribution and document local setup.
- [ ] Verify actual documentation routes, broken-link handling, heading links,
  search, code-copy behavior and mobile layout in a running installation.

Acceptance: BenriCMS guides and a second small fixture project render with the
same template but different branding and navigation. Article links, code blocks
and search work without paid credentials. A missing article returns HTTP 404.

The starter/theme owns presentation. Content loading, indexes and route
integration belong to a focused documentation feature where needed. Neither
the whole website nor every small documentation element needs a separately
buildable WASM plugin. Follow [feature boundaries](feature-development.md).

## Action 3: Isolated local demo lifecycle

Build this locally before exposing anonymous project creation publicly.

The current operator CLI prepares independent local Compose projects and
validates their ownership, credentials, lifecycle and resource configuration.
It does not yet create a visitor session, seed content, claim accounts or
process payments. Runtime startup remains unverified. Use it as the fixture for
the following control-service work, not as the public demo endpoint.

- [ ] Add a Cloud control service with its own project records, generated IDs,
  owner/claim state, expiry timestamps and provision/cleanup job records.
- [ ] Define lifecycle states and legal transitions: provisioning, demo,
  claimed, checkout pending, paid/provisioning, published, expired and deleted.
  Keep payment and provisioning status separate so retries can recover.
- [ ] Provision one isolated CMS runtime, database/role and upload directory
  per demo. Share only immutable image/theme/plugin assets. Generate unique
  secrets and an owner-bound editor bootstrap mechanism.
- [ ] Seed a selected starter and open the real Builder. Do not expose a common
  administrator account or a setup token to unrelated visitors.
- [ ] Persist edits and uploads temporarily, show the precise expiry, and allow
  recovery within that window through an unguessable owner-bound credential.
- [ ] Make provisioning and cleanup retryable, and cap creation concurrency,
  CPU/memory, upload size and per-project storage before public access.
- [ ] Expose project editor/preview addresses with explicit host routing and
  origin configuration. Apply no-index/private-preview behavior as appropriate.
- [ ] Delete only expired, unpaid projects, and protect active claim/checkout
  transitions from concurrent cleanup. Remove runtime, credentials, database
  and uploads together with a recorded outcome.

Acceptance: two simultaneous visitors can edit independent sites and cannot
read, overwrite or authenticate to one another's project. A restart preserves
unexpired work. Expiry removes only the intended demo; a retry does not remove
a claimed/paying/published project or a neighbor's resources.

Recommended first development fixture: two isolated local CMS instances,
dedicated temporary PostgreSQL databases with separate roles, dedicated uploads
and local preview hostnames/ports. Use a disposable database cluster and local
test content. Do not seed an experimental demo into the developer's current
site or reuse its administrator session. Containers can use a pinned prebuilt
CMS image; publicly exposed containers need the hardening listed in
[current gaps](status.md#known-operational-and-security-gaps).

## Action 4: Account claiming and dashboard

- [ ] Add Cloud registration/login, verification/recovery and a project dashboard.
  Cloud account identity is separate from CMS installation administrators.
- [ ] Bind a demo claim atomically to the authenticated account and prove the
  visitor possesses the demo credential. Reject claims by another account.
- [ ] Offer resume editing, preview, expiry/status and “Choose hosting and
  publish,” retaining the same content and media throughout.
- [ ] Provide a portable content/media export and document self-host migration;
  payment must not be required to use the same CMS elsewhere.

Acceptance: a visitor claims their demo once, signs out and resumes it after
signing in. Another account cannot access its dashboard or editor. Recovery
links reach the intended account page and cannot claim arbitrary projects.

## Action 5: Hosting checkout and verified conversion

- [ ] Select the billing provider and agree hosting prices, billing interval,
  currency, resource limits and cancellation/retention behavior.
- [ ] Create checkout sessions server-side for an authenticated project owner,
  using server-owned plan identifiers and a durable project/payment mapping.
- [ ] Verify payment-provider signatures and authoritative paid/subscription
  state. Apply events once despite duplicates, retries and out-of-order delivery.
- [ ] Retain the project while checkout is pending. Recover from cancelled,
  failed and delayed payments without losing its website.
- [ ] After verified payment, remove temporary expiry and enqueue durable hosting
  activation. Publish only after the runtime, data and required routing are ready.
- [ ] Handle renewals, payment failures and cancellation using an explicit grace,
  suspension and deletion policy. Do not silently delete a customer's website
  on the first failed renewal.

Acceptance: sandbox checkout converts the exact demo, including media, to a
durable project. Duplicate payment events do not double-charge through app
actions or provision duplicate sites. A forged return URL cannot publish;
the site still activates when payment succeeds but the visitor never returns.

## Action 6: Durable hosting and public launch

- [ ] Automate a published customer address and HTTPS, then domain ownership
  verification and custom domains. Reject collisions and unauthorized mappings.
- [ ] Implement backups covering database plus uploads, monitoring, restore
  drills, resource metering and tested update/rollback operations.
- [ ] Verify the complete journey using the real website, dashboard, editor,
  billing sandbox, provisioning worker and published site.
- [ ] Connect owned domains, production infrastructure, mail and payment account;
  obtain the explicit production launch decision before deployment/publication.
- [ ] Replace upcoming-service website copy only when the operational path works.

Acceptance: a visitor starts from the homepage, builds and claims a website,
pays and opens that same website over HTTPS. Restart and backup/restore preserve
it. Self-hosted installation, documentation and ordinary editing remain fully
usable without a Cloud account or provider keys.

## Implementation boundaries and existing source

| Area | Existing source and next integration |
| --- | --- |
| Product starter | `themes/`; layout/template loading in `core/src/theme.rs`; do not overwrite saved pages |
| Docs public routes/metadata | `core/src/main.rs`, `core/src/global_extensions.rs`, `core/src/renderer.rs`; use explicit collision/reserved-path rules |
| CMS identity/session | `core/src/auth.rs`, `core/src/http_security.rs`; retain installation role policy, CSRF and host-scoped sessions |
| Demo instance configuration | `core/src/main.rs`: `CMS_PORT`, `CMS_UPLOADS_DIR`, `CMS_PLUGINS_DIR`, `CMS_THEMES_DIR`, `CMS_ADMIN_DIR`; database configuration in `core/src/database_config.rs` |
| Image/runtime provisioning | `Dockerfile`, `deploy/docker-compose.image.yml`, `deploy/install-image.sh`; existing scripts are single-site install tools, not a Cloud scheduler |
| Content/editor integration | `core/src/content_repository.rs`, `builder/src/api/client.ts`, `builder/src/components/screens/`; reuse normal content saves within the isolated instance |
| Cloud control plane | New focused service/module boundary for projects, identity, claims, billing and jobs; it must not be implemented as visitor-authored block output |

The existing database, caches and CMS roles are installation scoped; they do
not implement untrusted customer multitenancy. Avoid adding only a `tenant_id`
field or a client-side project selector and calling that isolation. Shared
multitenant Core would require an explicit design across every repository,
query, authorization rule, upload path, theme/plugin setting, cache and job.
Initial instance isolation keeps that migration out of the first hosted flow.

## External inputs before a paid public launch

- Confirm `benri.com` ownership/access and choose the separate customer/preview
  domain; provide DNS/TLS access through the deployment environment.
- Choose hosting infrastructure, region, operational budget and image registry.
- Choose the payment account/provider, business billing details and sandbox/live
  credentials; agree pricing and service terms before displaying checkout.
- Configure outbound mail and the verified sender/account URLs.
- Agree demo expiry, temporary storage limits, backup retention and post-cancel
  export/deletion windows. These values are not decided by this plan.

Implementation can proceed with local fixtures and fake provider adapters while
these are pending. A fake payment adapter is development evidence only and must
not authorize production publication. Keep deployment credentials out of Git.

## Evidence and progress tracking

Check off an action only after its stated acceptance evidence exists. Record
the exact check, environment and outcome in the implementing change. Use
[testing](TESTING.md) to distinguish static/build tests, isolated browser
fixtures, live editor/public-page checks and a clean deployed installation.
Run `npm run test:docs` after guide/link changes. This roadmap is a work queue,
not evidence that the services have been implemented or launched.
