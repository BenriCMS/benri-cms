# BenriCMS documentation

**BenriCMS** is the name used throughout the project and application. These
guides describe the current source checkout. To update a website without coding,
open the separate [User guides](user-guides/en/index.md) section and choose
English or Polish. Its navigation, chapters and search follow that language.
For implementation limits, read [current status](status.md); older feature plans
are identified separately below.

## Start here

| You want to… | Read |
| --- | --- |
| Update a website without coding | [User guides — English and Polish](user-guides/en/index.md) |
| Understand the project | [Project overview](../README.md), [current status](status.md) |
| Find planned work or choose a contribution | [Specifications and issue backlog](specifications.md) |
| Build and run from source | [Development and builds](development.md) |
| Try the CMS without installing it | [Local visitor trial](trying-benri.md) |
| Edit a site in Builder | [Authoring](authoring.md) |
| Build a documentation or product website | [Documentation sites and website starter](documentation-sites.md) |
| Install/operate a server | [Self-hosted alpha](self-hosted-alpha.md), [image installation](docker-image-install.md) |
| Contribute a change | [Contributing](../CONTRIBUTING.md) |
| Prepare repository publication as a maintainer | [Maintainer release checklist](maintainer-release.md) |
| Understand community standards or report a conduct concern | [Code of Conduct](../CODE_OF_CONDUCT.md) |
| Use an AI coding assistant | [AI development](ai-development.md), [repository instructions](../AGENTS.md) |

## Developer guides

Read [architecture](ARCHITECTURE.md) before changing contracts, then choose the
implementation guide for the feature's actual boundary.

| Guide | Owns this information |
| --- | --- |
| [Architecture](ARCHITECTURE.md) | Request/render flow, Core/Builder separation, repositories, component catalog, themes and global extensions |
| [Development](development.md) | Toolchain, dependencies, environment, commands, artifact paths, rebuild/restart and debugging |
| [Feature development](feature-development.md) | End-to-end changes across HTTP, storage, permissions, editor, CSS, localization and caches |
| [Built-in blocks](builtin-blocks.md) | Add/modify a basic component compiled into Core and its embedded definition |
| [WASM plugin development](../plugins/README.md) | Complete UI example, manifest/schema/UI fields, DB components, packaging, discovery and optional state |
| [Plugin UI guidelines](plugin-ui-guidelines.md) | General/Elements navigation, element reordering, shared controls, responsive layout and UI review checklist for native and WASM components |
| [WIT contract](../wit/README.md) | Implemented guest worlds, render context, DB imports and lifecycle limits |
| [API reference](API.md) | Session/CSRF usage, endpoint groups, request/response/layout contracts and error behavior |
| [Testing](TESTING.md) | Unit, DB, HTTP, isolated browser and live acceptance checks; exact CI scope |
| [Builder UI conventions](../builder/src/components/ui/README.md) | Shared primitives, semantic tokens and React Aria constraints |
| [AI development](ai-development.md) | Project setup, instruction loading, bounded prompts and review of generated changes |

## Operator and feature references

| Guide | Owns this information |
| --- | --- |
| [Self-hosted alpha](self-hosted-alpha.md) | Source-image local/HTTPS installs, persistence, updates and release gate |
| [Transferable Docker image](docker-image-install.md) | Committed source bundle, image build/load and fresh-server installer |
| [PostgreSQL](postgresql.md) | Supported DB backend, Compose topology, connection/pool settings and migrations |
| [PostgreSQL operations](postgresql-operations.md) | Backups, uploads, restore/rollback and health observations |
| [HTTP security](production-security.md) | Production configuration, TLS/proxy/CORS, session limits and content/upload trust |
| [Authorization](authorization.md) | First administrator, roles, permissions and account operations |
| [Email delivery](email-delivery.md) | Mail transports, container environment wiring, recovery/invitations and current URL caveat |
| [Audit logging](audit-logging.md) | Events, administrator access, storage and retention limits |
| [SEO](../plugins/seo/README.md) | Host-provider implementation, metadata/sitemaps, optional state and verification |
| [Public page performance](public-performance.md) | Responsive uploads, public fonts and copied fundraising embeds |
| [Cookie consent](../plugins/cookie-consent/README.md) | Banner/runtime, categories, revisions, integrations and script policy |
| [Security reporting](../SECURITY.md) | Private reporting expectations and current support boundaries |

## Design history

These files retain existing link destinations and design context. They are not
alternate installation guides or evidence that every proposed feature exists.

| Document | Status |
| --- | --- |
| [Original MVP filename](../MVP.md) | Compatibility pointer to current status; obsolete feature checkboxes removed |
| [Cookie plugin proposal](cookie-plugin-plan.md) | Reconciled design history; points to the implemented contract and deferred ideas |
| [SEO proposal](seo-plugin-plan.md) | Reconciled design history; distinguishes host providers from the original proposal |
| [Slider specification](slider-element-spec.md) | Current source-backed behavior plus a separate manual acceptance checklist |
| [Alpha release checklist](alpha-implementation-plan.md) | Remaining release work/evidence required; not proof of a tested installation |
| [Documentation audit](documentation-audit.md) | What was reconciled, source evidence, validation and remaining limitations |
| [Website and Cloud launch plan](benri-launch-plan.md) | Phased implementation, acceptance gates and external setup for free self-hosting and paid managed hosting |

## Maintaining these docs

Each topic has one primary guide above. Prefer linking to its commands/contracts
rather than creating another drifting copy. Update guides in the same change
that alters behavior; compare commands with the package manifests, build scripts,
route registration, repository code and CI. Keep future proposals explicitly
labeled, and distinguish implemented behavior from verified runtime evidence.

Run `npm run test:docs` from the repository root. The dependency-free checker
validates local Markdown links, heading anchors and code-fence balance; it does
not fetch external URLs or execute installation commands. Documentation CI runs
that check for relevant changes. Use [contributing](../CONTRIBUTING.md) for the
review standard and [testing](TESTING.md) for product verification.
