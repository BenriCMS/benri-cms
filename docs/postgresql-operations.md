# PostgreSQL operations

See [PostgreSQL configuration](postgresql.md),
[self-hosted deployment](self-hosted-alpha.md), and the
[documentation index](README.md). All repository commands below run from the
root; PostgreSQL client tools must be installed separately on the operator host.

CI runs repository contracts on PostgreSQL 18 and 19. PostgreSQL 19 also runs
coverage, HTTP/restart smoke tests, security checks and cookie consent tests.

## Upgrading from PostgreSQL 17

Upgrade each site separately before starting the updated Compose stack.
Changing the image tag alone cannot upgrade a database. The official PostgreSQL
18 and 19 images mount the volume at `/var/lib/postgresql` and use a versioned
data directory. The old 17 mount was `/var/lib/postgresql/data`.

1. Keep the old Compose configuration, credentials and volume for rollback.
   Rehearse the [backup and restore](#backup-and-restore) below using PostgreSQL
   19 client tools and an isolated, empty PostgreSQL 19 database. Provision the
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

Create a compressed logical backup:

```text
backup_file="cms-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --no-acl \
  --file="$backup_file" "$DATABASE_URL"
```

Test backups regularly by restoring into a separate empty database:

```text
# An operator role with database-creation permission creates the empty target.
createdb cms_restore_test
export RESTORE_DATABASE_URL='postgres://cms:password@localhost:5432/cms_restore_test'
pg_restore --exit-on-error --clean --if-exists --no-owner --no-acl \
  --dbname="$RESTORE_DATABASE_URL" "$backup_file"
```

A logical database dump is transactionally consistent for that database. For
a coordinated content backup or cutover, stop application writes while capturing
the dump and uploads, or use an equivalent coordinated snapshot procedure. Keep
both on the same retention schedule; a database restore does not restore files.
Also retain the deployment configuration and original database credentials.
Container Compose volume names are project-prefixed; inspect the actual
installation rather than assuming a source checkout and an image bundle use
the same project or volume names.

Before promoting a restored database, run:

```text
DATABASE_URL="$RESTORE_DATABASE_URL" \
cargo run --manifest-path core/Cargo.toml -- postgres-migrate
```

Then check `/api/health/ready`, sign in, load representative pages, and verify
plugin-owned collections.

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
