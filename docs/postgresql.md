# PostgreSQL

Use [development.md](development.md) for local setup,
[self-hosted-alpha.md](self-hosted-alpha.md) for source-built Compose, and the
[documentation index](README.md) for the other supported workflows. Commands
below run from the repository root.

PostgreSQL can be used for both self-hosted and hosted BenriCMS
installations. A self-hosted operator may run PostgreSQL as a native service, a
separate container, or a managed database reachable from the CMS host.
BenriCMS supports PostgreSQL 18 and 19. Compose defaults to PostgreSQL 19.
[Upgrade existing databases](postgresql-operations.md#upgrading-from-postgresql-17) before switching images.

The PostgreSQL implementation uses `DATABASE_URL`:

```text
DATABASE_URL=postgres://cms:password@postgres:5432/cms
```

`DATABASE_URL` is mandatory. The server rejects missing, empty, or
non-PostgreSQL URLs; there is no implicit local database fallback.

Startup logs identify the selected backend but never print the PostgreSQL URL,
because it can contain credentials. At startup, connectivity
and migrations are checked before CMS repositories or the HTTP listener start.

`docker-compose.postgres.yml` provides a self-hosted starting point with
PostgreSQL, BenriCMS, and Caddy for automatic HTTPS. Keep
`POSTGRES_PASSWORD` outside source control, point `CMS_DOMAIN` at the host, put
PostgreSQL on the private network, and expose only Caddy on ports 80 and 443.

The schema is managed by ordered migrations under
`core/migrations/postgres/`. Plugin-defined records use a shared JSONB table
rather than runtime-created PostgreSQL tables. This retains plugin ownership and
schema validation while avoiding arbitrary DDL at runtime.

To verify connectivity and apply pending migrations:

```bash
DATABASE_URL='postgres://cms:password@localhost:5432/cms' \
cargo run --manifest-path core/Cargo.toml -- postgres-migrate
```

The command uses a bounded connection pool, applies each migration
transactionally, and exits non-zero if connectivity, migration, or the final
health check fails.

The PostgreSQL pool defaults to 2 minimum and 16 maximum connections with a
30-second acquisition timeout. Override these with `CMS_DB_POOL_MIN`,
`CMS_DB_POOL_MAX`, and `CMS_DB_ACQUIRE_TIMEOUT_SECONDS`. All values must be
positive, and the minimum cannot exceed the maximum.

`GET /api/health/live` reports that the HTTP process is running.
`GET /api/health/ready` also performs a database query and returns HTTP 503
when the selected database is unavailable. Both endpoints are intentionally
public so container orchestrators can use them without CMS credentials.

Run the PostgreSQL security repository contract against an isolated database:

```text
CMS_TEST_POSTGRES_URL=postgres://cms:password@localhost:5432/cms_test \
cargo test --manifest-path core/Cargo.toml postgres_security_contract -- --ignored
```

These contracts truncate their test tables in the configured database. Never
point them at the database used for editing or at production. Use the sequential
wrapper below when running the complete set.

Run the page and collection contract against the same isolated test database:

```text
CMS_TEST_POSTGRES_URL=postgres://cms:password@localhost:5432/cms_test \
cargo test --manifest-path core/Cargo.toml postgres_content_contract -- --ignored
```

Run the plugin registry and JSONB record contract:

```text
CMS_TEST_POSTGRES_URL=postgres://cms:password@localhost:5432/cms_test \
cargo test --manifest-path core/Cargo.toml postgres_plugin_contract -- --ignored --test-threads=1
```

Run the settings contract with:

```text
CMS_TEST_POSTGRES_URL=postgres://cms:password@localhost:5432/cms_test \
cargo test --manifest-path core/Cargo.toml postgres_settings_contract -- --ignored
```

Run all contracts sequentially against an isolated database:

```text
CMS_TEST_POSTGRES_URL=postgres://cms:password@localhost:5432/cms_test \
bash scripts/test-postgres.sh
```

Run the authenticated HTTP and restart-persistence smoke test (requires `psql`,
`curl`, Python 3, and permission to bind a local port):

```text
DATABASE_URL=postgres://cms:password@localhost:5432/cms_test \
bash scripts/smoke-postgres.sh
```

The smoke test erases all CMS tables in `DATABASE_URL`, starts its own Core on
port 18082 (`CMS_SMOKE_PORT` overrides it), and restarts it. Clear production
HTTP environment settings for this local test. Do not run these destructive
checks concurrently against the same database. `npm test` does not run them.

Backup, restore, TLS, managed-service, monitoring, and legacy migration
guidance is in [postgresql-operations.md](postgresql-operations.md).

## Support status

Runtime selection and repositories for security, content, collections, plugin
registry data, plugin-owned records, and general CMS settings are implemented.
The HTTP runtime is constructed entirely through these repository interfaces
and PostgreSQL is the only supported backend. Before a production release, run
all ignored PostgreSQL contracts and the deployment smoke test against an
isolated PostgreSQL instance. The existence of these commands and CI jobs is
not proof that they passed for a particular checkout; record actual results.
