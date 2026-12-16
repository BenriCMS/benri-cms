# PostgreSQL operations

See [PostgreSQL configuration](postgresql.md),
[self-hosted deployment](self-hosted-alpha.md), and the
[documentation index](README.md). Run source commands from the repository root and bundle commands from the
installation directory. Host commands require PostgreSQL client tools.

CI runs repository contracts on PostgreSQL 18 and 19. PostgreSQL 19 also runs
coverage, HTTP/restart smoke tests, security checks and cookie consent tests.

## Upgrading from PostgreSQL 17

Upgrade each site separately before starting the updated Compose stack.
Changing the image tag alone cannot upgrade a database. The official PostgreSQL
18 and 19 images mount the volume at `/var/lib/postgresql` and use a versioned
data directory. The old 17 mount was `/var/lib/postgresql/data`.

1. Keep the old Compose configuration, credentials and volume for rollback.
   Rehearse the [backup and restore](#backup-and-restore) below with an isolated,
   empty PostgreSQL 19 database. Provision the
   CMS role and any required extensions first. Use a fresh named volume for the
   target and ensure the final Compose configuration references that volume.
2. Test the restored site with a copy of its uploads. Check login, editing,
   saving, public rendering and persistence after restarting Core.
3. For cutover, stop all application writes, take a final dump and matching
   uploads snapshot, and restore into a fresh target. Keep the old server
   offline. Start Core against the restored database and repeat the checks
   before reopening traffic.
4. If checks fail, stop the new stack and return to the old configuration,
   volume and matching uploads. Reconcile any writes accepted after cutover
   before rolling back. Never run `down -v` on the original stack.

## Transport security and managed services

Use a TLS-enforcing connection string whenever PostgreSQL is outside the
private application network:

```text
DATABASE_URL=postgres://cms:<password>@db.example.com:5432/cms?sslmode=require
```

Prefer `sslmode=verify-full` when the provider supplies a trusted server CA and
hostname-valid certificate. Keep credentials in the deployment secret store,
not Compose files or source control. The runtime uses ordinary PostgreSQL
protocol features and ordered migrations, making it suitable for managed
services that permit schema creation in the application database. The CMS role
needs permission to connect and create/alter its own tables, indexes, and
migration metadata; it does not require superuser or database-creation rights.

## Backup and restore

### Private Compose databases

The production stacks do not publish PostgreSQL on the host. Run the client
inside each database container via its local socket. These examples use the
bundle defaults. Set `SOURCE_PROJECT` to the actual running project name,
`SOURCE_FILE` to its original PostgreSQL 17 Compose file and `TARGET_FILE` to
the new PostgreSQL 19 file. Use absolute paths, each with its own adjacent
`.env`. Run from a neutral directory without a local `.env` or exported Compose
overrides so each stack uses its own credentials.
Choose an unused `TARGET_PROJECT` for each rehearsal and final restore. Verify
with `docker compose -p "$TARGET_PROJECT" -f "$TARGET_FILE" config --volumes`
and the resolved volume names in the full config that the target is separate.
Keep full config output private because it contains credentials.
Keep the target CMS stopped until restoration and migration finish.

```bash
umask 077
backup_file="cms-$(date +%Y%m%d-%H%M%S).dump"
docker compose -p "$SOURCE_PROJECT" -f "$SOURCE_FILE" exec -T postgres \
  pg_dump -U cms -d cms --format=custom --no-owner --no-acl > "$backup_file"
```

Check the dump command succeeded. On a fresh volume the supplied image creates
the `cms` login and its empty `cms` database via `POSTGRES_USER` and `POSTGRES_DB`.
Use the following for both rehearsal and cutover with separate fresh projects.

```bash
docker compose -p "$TARGET_PROJECT" -f "$TARGET_FILE" up -d --wait postgres
docker compose -p "$TARGET_PROJECT" -f "$TARGET_FILE" exec -T postgres \
  pg_restore -U cms -d cms --exit-on-error --no-owner --no-acl < "$backup_file"
```

Keep using the selected target project name for subsequent commands, including
startup, and restore the matching uploads into its uploads volume. Persist
`COMPOSE_PROJECT_NAME` in the target bundle's `.env` before using commands
without `-p`. Confirm that the resolved project and volumes still match.

### Host-accessible databases

Use PostgreSQL 19 clients with the source `DATABASE_URL` to create a logical backup:

```text
backup_file="cms-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --no-acl \
  --file="$backup_file" "$DATABASE_URL"
```

On the target, provision the `cms` login first. Set `PGHOST` and `PGPORT` to
the target hostname and port, and configure separate operator and CMS
credentials (for example via a private password file for PostgreSQL tools).
Use an operator able to create databases owned by `cms`. Require TLS for
both creation and restore. Set `PGSSLMODE` to `verify-full` instead when the
provider supplies a trusted CA and the hostname matches the certificate. For a fresh
cutover database use the same `--owner=cms` and substitute the final database
name in both commands.

```text
export PGSSLMODE=require
createdb --owner=cms cms_restore_test
export RESTORE_DATABASE_URL="postgresql://cms@${PGHOST}:${PGPORT}/cms_restore_test?sslmode=${PGSSLMODE}"
pg_restore --exit-on-error --clean --if-exists --no-owner --no-acl \
  --dbname="$RESTORE_DATABASE_URL" "$backup_file"
```

### Verification and migration

A logical database dump is transactionally consistent for that database. For
a coordinated content backup or cutover, stop application writes while capturing
the dump and uploads, or use an equivalent coordinated snapshot procedure. Keep
both on the same retention schedule; a database restore does not restore files.
Also retain the deployment configuration and original database credentials.
Container Compose volume names are project-prefixed; inspect the actual
installation rather than assuming a source checkout and an image bundle use
the same project or volume names.

Before promotion, run migrations against the restored target. For an image
bundle, verify and load the supplied image. Set `CMS_IMAGE` in the target
`.env` to the exact tag in the new bundle's `IMAGE` file. Loading the archive
does not change Compose settings. Check the resolved target configuration
privately and stop if the `cms` image differs from that tag. Verify it sets
`DATABASE_URL` to the restored `cms` database at `postgres:5432` on its own
network. This one-off container inherits that setting from Compose.

```bash
docker compose -p "$TARGET_PROJECT" -f "$TARGET_FILE" run --rm --no-deps cms \
  /app/benri-core postgres-migrate
```

For a source checkout with a host-accessible target, use the Rust toolchain
from the [development guide](development.md). Supply the CMS password in the
restored connection URL from your secret store if required. For a private source Compose
target, build the target CMS image and use the same Compose command above.

```text
DATABASE_URL="$RESTORE_DATABASE_URL" \
cargo run --manifest-path core/Cargo.toml -- postgres-migrate
```

Start the target CMS with traffic restricted. Check `/api/health/ready`, sign
in, compare known page content and plugin records with the source, and open
representative uploaded files. Readiness alone cannot confirm site identity.

## Monitoring

Alert on:

- repeated `Could not connect to PostgreSQL`, migration, or readiness errors;
- `/api/health/ready` returning HTTP 503;
- connections approaching `CMS_DB_POOL_MAX`;
- PostgreSQL `max_connections`, disk, WAL, replication lag, and transaction-ID
  age;
- slow statements and lock waits involving CMS tables;
- unusual growth in `sessions`, `audit_log`, `plugin_records`, and uploads.

Use `pg_stat_activity`, `pg_stat_database`, the managed-provider metrics, and
centralized CMS logs. Pool defaults are documented in
[postgresql.md](postgresql.md); size the CMS pool alongside all other clients
rather than setting it near PostgreSQL's entire connection limit.

## Legacy SQLite installations

The current source tree does not include an automated SQLite-to-PostgreSQL
importer. Do not discard an existing
SQLite database. Keep the application version that can read it, export pages,
collections, settings, users, and plugin data through that version, and import
them into a separately tested PostgreSQL deployment.

Any future automated importer must preserve password hashes, invalidate old sessions,
map dynamically created plugin tables into `plugin_records`, and verify record
counts before cutover. It will be versioned against a concrete released SQLite
schema rather than guessing across development databases. Until that importer
exists, treat migration as an operator-assisted export/import and retain the
original database as a rollback artifact.

The examples describe procedures to validate on a separate installation. A
successful Core build or container healthcheck does not verify backup recovery.
