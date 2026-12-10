# Contributing to BenriCMS

Contributions of all sizes are welcome: clearer documentation, Polish or English
translations, reproducible bug reports, test results, and code. This guide takes
you from choosing a task to opening a pull request. Read the
[Code of Conduct](CODE_OF_CONDUCT.md) before participating.

## Choose a contribution

Start with the [issue backlog](docs/specifications.md) and
[current product status](docs/status.md). The backlog distinguishes implementation,
verification, and design proposals; not every idea has been accepted for development.
Look for [good first issue](https://github.com/BenriCMS/benri-cms/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22)
and [help wanted](https://github.com/BenriCMS/benri-cms/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22)
labels, or explain what you would like to work on in an existing issue.

Search issues and pull requests before starting. Discuss substantial features or
contract changes in an issue first, with a concrete user problem and an observable
result. Small fixes and documentation corrections can go directly to a pull request.
Comment when you start work so other contributors can coordinate with you.

Contributor tasks must be possible with a fork, sample content, and documented
local tools. Repository administration, release publication, production access,
provider accounts, and legal/commercial decisions belong to the
[maintainer release checklist](docs/maintainer-release.md). Maintainers split
those responsibilities out of mixed issues before adding `help wanted` or
`good first issue`; volunteers do not need access to live customer systems.

For bug reports, include the version/commit, minimal reproduction, expected and
actual behavior, and relevant environment details. State whether the problem
occurs in the editor, saved public page, or both. Use sample content and sanitized
logs. Suspected vulnerabilities belong in the [private security reporting flow](SECURITY.md),
not ordinary issues.

### Issue numbers, roadmap, and priorities

Use GitHub's existing issue numbers, such as `#2`, to reference work. Keep titles
descriptive; do not add another numbering scheme or use issue numbers as a
priority order. The [contributor index](https://github.com/BenriCMS/benri-cms/issues/1)
is the roadmap entry point. When a contributor project is available, link it
from that index and use these conventions.

| Status | Meaning |
| --- | --- |
| Needs scope | A proposal or task still needs a maintainer decision, prerequisites, or acceptance criteria |
| Ready | Scope, local setup, dependencies, and observable acceptance are clear; work can start |
| In progress | A contributor has started and coordinated in the issue |
| In review | A pull request is ready for maintainer review |
| Done | The change is merged and its required acceptance is recorded, or the agreed task outcome is complete |

Declined or duplicate issues should be closed with a reason; they are not
completed implementation. A proposal does not become Ready merely because it
has a high priority.

Maintainers assign a dedicated Priority field:

| Priority | Meaning |
| --- | --- |
| Urgent | Active security incidents, data loss, or widespread breakage |
| High | Correctness and reliable installation |
| Medium | Useful improvements and contributor tooling |
| Low | Optional enhancements |

Priority reflects impact, not implementation order or a delivery promise.
Dependencies still apply. Leave untriaged work and unaccepted proposals
unprioritized; a blank priority does not mean Low. Report suspected security
incidents privately using [SECURITY.md](SECURITY.md).

Use an optional Effort field of Small, Medium, or Large to describe the expected
scope, not a deadline. Maintainers should keep three project views: **Start
here** (Ready tasks with `help wanted`, sorted by priority), **Development
board** (grouped by status), and **Proposals** (awaiting scope decisions).
Leave tasks unassigned until someone volunteers and coordinates with a
maintainer. Use `good first issue` only when the task has clear instructions,
bounded scope, and suitable support for a newcomer.

## Development setup

The full setup and troubleshooting reference is [development and builds](docs/development.md).
Commands below run from the repository root in a Bash-compatible shell.

You need:

- Git and a native compiler/linker; Linux is the documented development environment.
- Rustup; `rust-toolchain.toml` pins Rust 1.88.0.
- Node.js 22 or newer and npm.
- Python 3.10 or newer for documentation and tooling checks.
- PostgreSQL 15, 16, or 17, or Docker Engine with Compose for the local database.
- `cargo-component` 0.21.1 and the WASI targets for building external plugins.

Fork [BenriCMS/benri-cms](https://github.com/BenriCMS/benri-cms), then clone your fork.
Replace `YOUR-USERNAME` below with your GitHub account:

```bash
git clone https://github.com/YOUR-USERNAME/benri-cms.git
cd benri-cms
git remote add upstream https://github.com/BenriCMS/benri-cms.git
npm ci
npm --prefix builder ci
rustup target add wasm32-wasip1 wasm32-wasip2
cargo install cargo-component --version 0.21.1 --locked
./build.sh
```

The first build produces the external components, Core, and Builder. The build
script can also update generated artifacts or lockfiles; inspect those changes
before committing. Docker uses pnpm 10.33.2 and a frozen Builder lockfile. If a
Builder dependency changes, keep its npm and pnpm lockfiles aligned.

### Prepare PostgreSQL

**PostgreSQL is required to run Core.** It is the only supported database
backend; there is no embedded database fallback. Use PostgreSQL 15, 16, or 17.
The role and database must exist before Core starts; Core applies its schema
migrations automatically. Choose one of these paths:

- **Local Docker database (recommended):** start Docker Engine with Compose
  available and leave `DATABASE_URL` unset in the Core terminal. `npm run core`
  starts PostgreSQL 17, waits for its healthcheck, and sets the connection URL.
  The local database and role are both `cms`; the database port is
  `127.0.0.1:5432`. If that port is occupied, export `CMS_POSTGRES_PORT=5433`
  before starting Core. Data persists in a named Docker volume between runs.
- **An existing PostgreSQL server:** create a dedicated development database
  and a login role that owns it, then export `DATABASE_URL` in the Core
  terminal. The helper skips Docker when this variable is set. Follow the
  [existing-server setup](docs/development.md#use-an-existing-postgresql-server)
  for role/database creation and a connection check.

See [database setup and lifecycle](docs/development.md#prepare-the-development-database)
for the local password defaults, explicit Compose commands, stopping the
database, and troubleshooting retained credentials. Use development content;
database acceptance tests require a separate disposable test database.

### Start Core and Builder

Start Core in terminal 1, using the database choice above:

```bash
CMS_ENV=development \
CMS_PUBLIC_URL=http://localhost:3000 \
CMS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000 \
CMS_SETUP_TOKEN=local-development-setup-token-change-me \
npm run core
```

Core reads exported environment variables; copying `.env` does not configure a
Cargo process. Run Core as your normal user. Once Core is listening, check its
database-backed readiness from another terminal:

```bash
curl --fail http://localhost:8080/api/health/ready
```

Expect HTTP 200 before testing the editor. A running Builder alone does not
confirm that Core or PostgreSQL is ready.

Start Builder in terminal 2:

```bash
npm --prefix builder run dev
```

Open <http://localhost:3000/admin/> and create the first administrator using the
setup token from terminal 1. Core serves saved public pages on
<http://localhost:8080>. These are local development settings, not public-server
configuration. Use a disposable development database and generated content.

Documentation-only contributors do not need to build the full application.
After cloning, Python 3.10+ is enough to run `python3 scripts/check-docs.py`.
For documentation-site rendering, also install
`python3 -m pip install -r documentation/requirements.txt` and run
`python3 scripts/test-docs-site.py`.

## Branches and workflow

Create a short-lived branch from an up-to-date `main`. For a fork, the usual flow is:

```bash
git fetch upstream
git checkout main
git merge --ff-only upstream/main
git checkout -b fix/recovery-link
```

Use descriptive names such as `feat/new-block`, `fix/recovery-link`, or
`docs/local-setup`. Branch names use `<type>/<lowercase-kebab-description>`,
where the type is one of the commit types listed below. Avoid extra path
segments, spaces, and uppercase letters. Keep each contribution focused on one problem. After a branch
has been merged, start new work from `main` rather than continuing the old branch.

Open pull requests against `BenriCMS/benri-cms:main`. At least one maintainer
approval and all required checks must pass. Squash merging is the only supported
merge method; repository settings disable merge commits and rebase merging. A
merge does not automatically publish a release or deploy a service; release and
deployment decisions are handled separately.

### Local hooks and CI enforcement

Running root `npm ci` installs Husky automatically through `prepare`. If hooks
were not installed (for example, dependencies were installed with scripts
disabled), run `npm run prepare`. You need Node.js on the path used by your Git
client, including GUI clients. Installing only Builder's dependencies does not
install the root hooks.

- **Before committing:** the branch must follow the naming rule above. Commits
  on `main` or an ordinary detached HEAD are rejected; replaying commits during
  an active rebase is supported.
- **Commit message:** use a supported Conventional Commit type, optional scope,
  optional `!`, and a nonempty description. Separate the header and body with a
  blank line. Emojis are rejected throughout the message. Normal Git merge
  commits are exempt from the header format, but must also contain no emojis.
- **Before pushing:** every destination branch is checked. Direct updates and
  deletion of `main` are blocked on all remotes, including forks, even when the
  local source branch has another name. Push a contribution branch to your fork
  and open a PR against canonical `main`. Feature-branch deletion is allowed.

The hooks check contribution metadata; they do not run the application test
suites for you. Run the checks appropriate to your change before requesting
review. You can verify the hook behavior with `npm run test:contribution-rules`.

The **Contribution rules** workflow checks the PR branch, title, and every new
commit, including messages created when local hooks were skipped. PR title
edits rerun the check. Rename or reword `fixup!`, `squash!`, or Git-generated
`Revert ...` commits into the documented format before submitting; only real
merge commits have the header exception. A rejected or duplicate proposal
should be closed with a reason rather than given an implementation commit.

Husky hooks are local and can be bypassed; repository enforcement requires the
`contribution-rules` CI check and pull requests in the
[main protection policy](deploy/github-main-protection.json). Maintainers must
apply that policy in GitHub; adding this file alone does not activate it.
Hook installation is skipped in CI, production-only installs, and exported
source archives without Git metadata.

## Find the right implementation boundary

Read [architecture](docs/ARCHITECTURE.md) for the overall flow, then choose the guide
for the layer you are changing.

| Change | Starting point |
| --- | --- |
| Basic native block | [Built-in blocks](docs/builtin-blocks.md) |
| External visual or database component | [Plugin development](plugins/README.md) and [WIT contracts](wit/README.md) |
| Visual component editing and layout | [Plugin UI guidelines](docs/plugin-ui-guidelines.md), including the UI review checklist |
| HTTP, storage, or authentication | [Feature development](docs/feature-development.md) and [API](docs/API.md) |
| Editor controls or localization | [Feature development](docs/feature-development.md) and [shared UI conventions](builder/src/components/ui/README.md) |
| Installation or operations | [Self-hosting](docs/self-hosted-alpha.md) and [security configuration](docs/production-security.md) |
| Documentation | [Documentation index](docs/README.md) and [documentation starter](docs/documentation-sites.md) |

Keep these contracts in mind:

- Preserve saved block IDs, fields, defaults, theme selectors, and inline editing
  markers, or include an explicit compatibility/migration plan.
- Add ordered database migrations; do not rewrite migrations already applied to
  existing installations.
- Enforce permissions on the server. Hiding a control in the editor is not an
  authorization check.
- Keep English and Polish interface labels paired. Preserve user-authored text.
- Reuse shared controls and semantic colors, and keep feature-specific code with
  its feature. Avoid unrelated formatting, dependency upgrades, and lockfile churn.

New and changed visual component UIs follow the
[plugin UI guidelines](docs/plugin-ui-guidelines.md), including General/Elements
navigation and persisted element reordering. Apply their review checklist to the
affected behavior; existing inconsistent editors are not alternative standards.

## Verify the change

Use [testing](docs/TESTING.md) to choose checks for the affected layer.
For a typical Core/Builder change:

```bash
npm test
npm --prefix builder run build
npm run test:docs
```

For a documentation-only change, run `npm run test:docs`, or the dependency-free
equivalent `python3 scripts/check-docs.py`. If the content is published through the
documentation starter, also run `npm run test:docs-site` and `npm run docs:build`
after installing `documentation/requirements.txt`.

Shared rendering changes also need:

```bash
cargo test --manifest-path crates/render-utils/Cargo.toml
```

Database changes require the PostgreSQL contract and relevant HTTP/restart checks
against an isolated test database. Default Core tests skip opt-in contracts;
a passing default test run does not establish database acceptance.

Rebuild affected WASM components, copy them to their manifest-declared runtime
paths, and restart Core before checking plugin changes. Rebuild Core for native
blocks or embedded definitions. The testing guide lists the exact commands.

For visual changes, exercise the real Builder and saved public page: edit,
save, reopen, and check responsive widths, keyboard interaction, and affected
languages/themes. Isolated browser fixtures and successful builds are useful
checks, but they do not establish live editor behavior.

Record what passed and what was skipped, failed, or blocked. Local checks and
hosted CI are separate evidence. Use generated test content and never run
cleanup/restore fixtures against a production database.

## Commit messages and pull request titles

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) with
plain text. **Do not use emojis anywhere in commit messages or pull request titles.**

```text
type(optional-scope): describe the change
```

| Type | Use for |
| --- | --- |
| `feat` | New functionality |
| `fix` | Correcting behavior |
| `docs` | Documentation |
| `refactor` | Code restructuring without a behavior change |
| `test` | Tests and fixtures |
| `perf` | Performance improvements |
| `build` | Dependencies, build scripts, and generated artifacts |
| `ci` | CI configuration |
| `style` | Formatting without a behavior change |
| `chore` | Other maintenance |
| `revert` | Reverting a previous change |

Examples:

```text
feat(builder): add a reusable section template
fix(core): preserve uploaded image references
docs: clarify local installation
build(plugins): refresh Slider component
```

Use an imperative description and keep commits logically scoped. Explain
breaking changes in the body and use `!` after the type/scope, such as
`feat(api)!: change the page response format`. A commit type does not promise a
particular alpha release version; releases are reviewed separately.

Use the same format for the pull request title. Husky and the Contribution rules
workflow validate the syntax and emoji rule; reviewers check that descriptions
are meaningful and imperative. This does not install automated release tooling.

## Submit a pull request

Use the repository's pull request template. Explain the problem and resulting
behavior, link relevant issues, and include:

- Compatibility, permissions, migrations, configuration, dependency, and asset changes.
- Exact checks run and their outcomes, with blocked/skipped checks identified.
- Screenshots or recordings for visual changes, using sample data.
- Updated canonical documentation and any known limitations that remain.

Review your complete diff before requesting review. Exclude credentials, private
content, uploads, logs, caches, and unrelated changes. Generated `bindings.rs` and
WASM files are ignored, with Data Table's existing checked-in bindings snapshot
and Cargo lockfile retained explicitly. Keep those files aligned with its WIT
and manifest. Build external components from their checked-in source.
Inspect `.gitignore` and explain intentional generated-file or lockfile changes
instead of force-adding ignored files.

Maintainers may request changes or ask for a smaller scope. Reply with what changed
and link the new verification evidence. Do not push directly to `main`, publish,
or deploy as part of an ordinary contribution.

## Keep documentation aligned

Update behavior and its documentation in the same contribution. Each topic has
one canonical guide in [the documentation index](docs/README.md); link to it
instead of copying a second version. Keep implementation limits and design
proposals distinct. Historical plans are context, not evidence that a feature
exists or that runtime acceptance passed.

## Licensing and attribution

The repository uses [GPL-3.0-only](LICENSE). Keep existing notices and license
identifiers. Identify the origin and license of third-party code, dependencies,
fonts, icons, and images, and contribute work you have permission to share.
Licensing changes need maintainer discussion.
Update [third-party notices](THIRD_PARTY_NOTICES.md) and its lockfile inventory
when dependency or asset provenance changes.

AI assistance is welcome under the same review and verification standards. You
remain responsible for understanding submitted code, its provenance, compatibility,
and test evidence. See [the AI development guide](docs/ai-development.md) and
[repository instructions](AGENTS.md) for project-specific guidance.
