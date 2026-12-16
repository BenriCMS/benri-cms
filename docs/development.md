# Develop BenriCMS from source

> Existing PostgreSQL 17 installations must [migrate the database](postgresql-operations.md#upgrading-from-postgresql-17)
> before starting the PostgreSQL 19 stack.

The project and application are called **BenriCMS**. Technical package names
such as `benri-cms` remain unchanged.
The checkout may still be named `cms`. Commands below run from the repository
root unless a different directory is stated. Start with the
[documentation index](README.md) for user and deployment guides.

This guide describes the checked-in scripts and configuration. It does not
assert that a local server, browser, container image, or production installation
has been tested merely because a build or unit test passes.

For responsive uploaded image delivery, install ImageMagick 6 with WebP support
(`convert` and `identify`). Decoder processes require a privilege boundary:
root Core uses `setpriv` from util-linux to drop to UID/GID 65534; unprivileged
Core requires working Bubblewrap (`bwrap`) namespace isolation. The standard
container includes all three packages. Missing or unavailable isolation serves
original images. See [public page performance](public-performance.md) for exact
requirements, limits and fallback behaviour.

## Choose a workflow

| Workflow | Core | Builder | Database |
| --- | --- | --- | --- |
| Source development, recommended for changes | Cargo process on port 8080 | Vite on port 3000, `/admin/` | Local Compose PostgreSQL or an explicit `DATABASE_URL` |
| Local packaged application | Docker image on port 8080 | Static production build at `/admin/` on the same port | Local Compose PostgreSQL |
| Source-built server deployment | Docker image behind Caddy | Static build at `/admin/` | Private PostgreSQL container |
| Transferred release bundle | Locally loaded image behind Caddy | Static build at `/admin/` | Private PostgreSQL container |

Use [self-hosted alpha](self-hosted-alpha.md) for the two Compose source-image
workflows and [Docker image installation](docker-image-install.md) for a
transferred bundle. Neither Docker workflow provides live source reloading.

## Prerequisites

- Git and a POSIX shell. Build/start scripts require Bash.
- Python 3.10+ for documentation checks and the Python HTTP test harnesses.
- Rustup. `rust-toolchain.toml` pins Rust **1.88.0** with the minimal profile;
  the Core package also declares Rust 1.88 as its minimum.
- A native compiler/linker and build dependencies. On Debian/Ubuntu, a typical
  starting set is `build-essential`, `pkg-config`, and `libssl-dev`.
- Node.js **22 or newer** and npm. Docker builds use Node 22; browser scripts
  use global `fetch` and `WebSocket`. The repository does not pin a host Node
  version through an `.nvmrc`.
- PostgreSQL **18 or 19**, or Docker Engine with the Compose plugin for the
  local PostgreSQL shortcut. PostgreSQL client tools (`psql`, `pg_dump`,
  `pg_restore`) are needed for database tests and operations.
- `cargo-component` **0.21.1** and WASI targets for external plugin builds.
  Native built-in blocks alone do not require these tools.
- Google Chrome for browser checks; some scripts accept `CHROME_BIN`, while
  others expect `/usr/bin/google-chrome`. See [testing](TESTING.md).

Install the pinned Rust tooling from the checkout:

```bash
rustup toolchain install 1.88.0 --profile minimal
rustup component add --toolchain 1.88.0 rustfmt clippy
rustup target add --toolchain 1.88.0 wasm32-wasip1 wasm32-wasip2
cargo install cargo-component --version 0.21.1 --locked
```

The optional formatter and linter are absent from Rust's minimal profile until
installed. The Docker and CI plugin builds use the same component-tool version.

Install JavaScript dependencies:

```bash
npm ci
npm --prefix builder ci
```

The root package and Builder have separate dependency trees and npm lockfiles.
Builder also has `pnpm-lock.yaml`; Docker uses pnpm 10.33.2 with a frozen lockfile.
Avoid switching package managers or changing lockfiles incidentally during a
feature edit.

## Build the complete application

```bash
./build.sh
```

The script builds every external `plugins/*/plugin.json` package, copies the
result to the manifest's `wasm` filename, builds Core in release mode, and builds
Builder. It prefers pnpm when installed and falls back to npm. Its install
steps use `install`, so inspect generated files and lockfile diffs afterward.
Internet access may be required for toolchains and dependencies.

Six basic blocks are compiled directly into Core: `raw-html`, `button`,
`text-block`, `separator`, `badge`, and `image-block`. They have embedded
schemas under `core/src/blocks/definitions/` and no plugin directory or WASM
artifact. Shared Rust helpers live in `crates/render-utils/`. Existing saved
`plugin` IDs, theme CSS filenames, and editor hooks remain valid. See
[built-in blocks](builtin-blocks.md).

External renderers remain separate WASM components under `plugins/`. Most
artifacts and generated `src/bindings.rs` files are ignored; a clean source
checkout needs plugin compilation before using those components. A missing
external artifact appears as an error in the component catalog. Core can still
render built-ins without external plugin artifacts.

Current full-build output details:

- Builder: `builder/dist/`.
- Plugin runtime artifacts: the `wasm` filename inside each plugin directory.
- Shared plugin compilation directory: `target/plugins/`.
- `build.sh` currently leaves `CARGO_TARGET_DIR` set for its Core build, placing
  that binary at `target/plugins/release/benri-core`. Its final printed
  `core/target/release/benri-core` path is inaccurate.

To build Core independently at its normal path, without that script's target
setting:

```bash
cargo build --release --locked --manifest-path core/Cargo.toml
```

With no separately exported `CARGO_TARGET_DIR`, this produces
`core/target/release/benri-core`. `cargo build --manifest-path core/Cargo.toml`
produces the debug binary under `core/target/debug/`.

## Prepare the development database

**PostgreSQL is required to run Core.** PostgreSQL 18 and 19 are supported.
There is no embedded database fallback. Core needs an existing database and a
login role with permission to create and update its schema. Core connects,
applies pending migrations, and checks database health before opening its HTTP
listener. A build alone does not require a running database.

Choose the local Docker shortcut or an existing PostgreSQL server below. Use a
dedicated development database with generated content. The destructive database
checks in [testing](TESTING.md) require a separate disposable test database.

### Use the local Docker database

Start Docker Engine and make sure `docker compose version` works. In the
terminal where you will run Core, leave `DATABASE_URL` unset so the helper can
configure the database:

```bash
unset DATABASE_URL
```

`npm run core` resolves `docker-compose.local.yml` plus
`docker-compose.dev.yml`, starts only PostgreSQL, waits for its healthcheck, and
derives the host connection URL. You do not need to start the containerized CMS
alongside the Cargo process.

| Local setting | Default |
| --- | --- |
| PostgreSQL image | `postgres:19-alpine` |
| Database / login role | `cms` / `cms` |
| Host and port | `127.0.0.1:5432` |
| Password | `cms-local-password`, overridden by `POSTGRES_PASSWORD` through Compose interpolation |
| Persistent storage | Named volume `cms-local-postgres-data`, scoped to the Compose project |

These credentials are for trusted local development. If port 5432 is occupied,
export `CMS_POSTGRES_PORT=5433` in the Core terminal before starting it; the
helper derives the matching URL. `POSTGRES_PASSWORD` may also come from the
checkout's `.env`, which Compose reads for interpolation.

To start or inspect just the database explicitly, run from the repository root
with the same environment overrides:

```bash
docker compose -f docker-compose.local.yml -f docker-compose.dev.yml up -d --wait postgres
docker compose -f docker-compose.local.yml -f docker-compose.dev.yml ps postgres
```

Stopping Core with Ctrl+C leaves PostgreSQL running. To stop the database while
retaining its volume and data:

```bash
docker compose -f docker-compose.local.yml -f docker-compose.dev.yml stop postgres
```

Existing database volumes retain the password used when initialized. Changing
`POSTGRES_PASSWORD` does not reset that password. Restore the matching secret
or change credentials deliberately through PostgreSQL; do not delete the volume
to troubleshoot authentication when it contains content you need.

### Use an existing PostgreSQL server

With a running PostgreSQL 18 or 19 server, create a dedicated database and
login role. For a native Debian/Ubuntu installation with the usual `postgres`
administrator account, these commands prompt for a new role password and make
that role the database owner:

```bash
sudo -u postgres createuser --pwprompt cms
sudo -u postgres createdb --owner=cms cms
```

For other installations, use the equivalent database-administrator tools.
If the role/database already exist, reuse their credentials rather than
recreating them. Core should connect as this dedicated role, not the database
administrator.

In the Core terminal, replace the password placeholder with your password,
percent-encoding reserved characters in the URL, and adjust the host/port if
needed:

```bash
export DATABASE_URL='postgres://cms:YOUR_URL_ENCODED_PASSWORD@127.0.0.1:5432/cms'
psql "$DATABASE_URL" -c 'SELECT current_database(), current_user;'
```

The connection check should report database `cms` and user `cms`. It requires
the PostgreSQL client tools. Keep this URL out of shared terminal captures and
committed files. With `DATABASE_URL` exported, `npm run core` skips Docker
entirely, so it is your responsibility to start the server and create the
database. Core applies its migrations when you start it; no schema import is
needed. See [PostgreSQL](postgresql.md) for pool settings and the optional
standalone migration command.

## Run source development

Use two terminals. Run Core as your normal user. The shortcut may request sudo
only for starting Docker when the Docker socket is otherwise unavailable.

After [preparing the database](#prepare-the-development-database), in terminal 1:

```bash
CMS_ENV=development \
CMS_PUBLIC_URL=http://localhost:3000 \
CMS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000 \
CMS_SETUP_TOKEN=local-development-setup-token-change-me \
npm run core
```

Core reads process environment variables; it does **not** load `.env` itself.
Copying `.env.example` does not export production, mail, port, or setup settings
into a Cargo process. Compose loads `.env` only for interpolation into fields
explicitly present in its YAML.

In terminal 2:

```bash
npm --prefix builder run dev
```

Open `http://localhost:3000/admin/`. Core's public site is
`http://localhost:8080/`; `/api/health/ready` should return HTTP 200 before testing
editing. Vite proxies `/api`, `/uploads`, `/themes`, and preview-frame page
requests to Core. Normal public-page navigation redirects to port 8080.

From another terminal, confirm Core can query PostgreSQL:

```bash
curl --fail http://localhost:8080/api/health/ready
```

Expect HTTP 200. If Core exits before listening, check the database connection
and migration errors in its terminal. If the running server loses database
access, readiness returns HTTP 503. See [troubleshooting](#checks-and-troubleshooting).

The Vite proxy target is hardcoded in `builder/vite.config.ts`. Changing only
`CMS_PORT` does not update it. Keep ports 8080/3000 for the standard workflow,
or change the proxy and allowed origins together. Vite can choose another port
when 3000 is occupied; check its terminal output instead of assuming the URL.

Core opens its HTTP listener on all interfaces. Development cookies and the
local Compose defaults are for trusted local development; do not expose this
workflow publicly.

### First administrator

A fresh database shows initial setup in Builder. Use the `CMS_SETUP_TOKEN`
passed to Core and choose an administrator email and strong password. There
are no seeded accounts or default login credentials. Setup creates the first
administrator atomically and records completion; it cannot be repeated by
removing the token or deleting the last account.

Development mode allows setup without a token if none was configured;
production requires a token of at least 32 bytes until setup is complete.
After production setup, remove it from the deployment environment and recreate
Core. See [production security](production-security.md) and
[authorization](authorization.md).

## Edit, rebuild, and debug

| Change | Required action |
| --- | --- |
| Builder React, TypeScript, or CSS | Vite hot reload; inspect the actual editor after updating |
| Native block Rust or embedded definition JSON | Rebuild and restart Core; reload Builder to fetch the catalog |
| External plugin Rust/schema | Rebuild its WASM when Rust changes, restart Core, reload Builder |
| Shared Rust rendering helpers | Rebuild Core and every affected external plugin |
| Theme CSS/config/templates | Theme watcher reloads supported files; verify preview and published output after reloading |
| Database migration | Restart Core or run `postgres-migrate` against the intended database |

Core and WASM components do not recompile automatically during `cargo run`.
Stop the active Core terminal with Ctrl+C, then rerun the same command with the
same environment. Builder's terminal remains separate. To inspect logs, set
`RUST_LOG=info` or a targeted filter such as `RUST_LOG=benri_core=debug,tower_http=debug`
on the Core command. The default filter is debug with Cranelift logging disabled.

To rebuild one extension, for example Counter:

```bash
cd plugins/counter
cargo component build --target wasm32-wasip2 --release
cp target/wasm32-wasip1/release/counter.wasm counter.wasm
cd ../..
```

This assumes no `CARGO_TARGET_DIR` override; use the manifest's library name and
`wasm` filename for other plugins. cargo-component currently places the adapted
component under `wasm32-wasip1/release/` even though the requested target is
`wasm32-wasip2`. Confirm the emitted path rather than copying an older artifact.
Do not use plain `cargo build --target ...` as a replacement for producing a
WIT-compatible external component.

To test the static Builder served by Core, build it first:

```bash
npm --prefix builder run build
```

Then use `http://localhost:8080/admin/`. Core resolves the checkout's
`builder/dist/` automatically in the usual working directories; set
`CMS_ADMIN_DIR` explicitly for another arrangement. Static assets need a browser
reload after rebuilding; Vite is a different server.

The legacy `run.sh` wrapper is not the recommended workflow. It requires an
already configured database and pnpm for starting Builder, builds plugins on
startup, and its stop path uses broad process-name matches. The two-terminal
commands above avoid stopping an unrelated checkout's Core or Vite process.

## Runtime paths and configuration

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Required PostgreSQL URL; the npm Core helper derives it only when unset |
| `CMS_PLUGINS_DIR` | External plugin root; helper sets the checkout's `plugins/` |
| `CMS_THEMES_DIR` | Theme root; usual checkout fallback is `themes/` or `../themes/` |
| `CMS_UPLOADS_DIR` | Persistent uploads; usual checkout fallback is `uploads/` or `../uploads/` |
| `CMS_ADMIN_DIR` | Compiled Builder directory, containing `index.html` |
| `CMS_PORT` | Core listener port, default 8080 |
| `CMS_ENV` | Only `production` enables production transport checks |
| `CMS_PUBLIC_URL` | Public application base used for account links; see current link limitation in [email delivery](email-delivery.md#current-account-link-path-limitation) |
| `CMS_ALLOWED_ORIGINS` | Comma-separated browser origins, without `/admin/` paths |
| `CMS_SETUP_TOKEN` | Optional local / mandatory initial production setup token |
| `RUST_LOG` | Rust tracing filter |

Pool, sessions, proxy trust, and mail configuration are described in
[PostgreSQL](postgresql.md), [production security](production-security.md), and
[email delivery](email-delivery.md). Keep credentials out of committed files,
shared logs, screenshots, and command output.

## Checks and troubleshooting

Run `npm test` for Builder and Core tests, then
`npm --prefix builder run build` for TypeScript checking and production bundling.
See [testing](TESTING.md) for focused Rust, plugin, browser, and destructive
isolated-database checks, including the exact CI workflow.

| Symptom | Check |
| --- | --- |
| Core exits before listening | `DATABASE_URL`, database credentials/connectivity, migration errors, and production security requirements |
| Connection refused on 5432 | Local Compose `postgres` health, port override, or your explicitly configured database |
| Authentication fails after changing the local DB password | Existing volume still has its initialization password; restore the correct secret rather than deleting data |
| Builder opens but APIs fail | Core readiness at 8080 and the Vite proxy target; a running Vite process does not prove Core is ready |
| Production requests return “HTTPS is required” | Trusted proxy must set `X-Forwarded-Proto: https`; use the supplied production healthcheck header for an internal probe |
| Extension reports missing WASM | Build it with cargo-component, copy to the manifest filename, check `CMS_PLUGINS_DIR`, restart Core |
| Native block output appears stale | Rebuild the correct Core checkout/binary, restart it, then reload Builder |
| Browser or integration test fails with socket `EPERM` | Execution environment lacks socket permissions; build/unit results do not prove live behavior |
| Image uses stale source | Release bundles archive committed `HEAD` only; rebuild/export after committing the intended changes |

A final UI check uses the real Builder and a saved published page: edit a block,
save, reload, open its public address, and check its appearance and interaction.
An isolated browser fixture or generated HTML comparison is useful but does not
substitute for this acceptance check.
