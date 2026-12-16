# Local isolated BenriCMS demos

The [local visitor trial app](../../docs/trying-benri.md) now uses this manager
for its loopback development flow. The app prepares spare workspaces and
handles automatic editor sign-in; the CLI itself remains an operator tool.

This is the provisioning foundation for the demo work in the
[launch plan](../../docs/benri-launch-plan.md). It prepares isolated local CMS
fixtures; it is **not a public Cloud service**. The visitor app owns local
onboarding and starter seeding; public account claiming, payment verification
and publication remain separate work. Self-hosted CMS features remain free;
this tool has no license check or billing dependency.

## Prepare without starting anything

Run from the repository root with Python 3 on Linux. Preparation requires
neither Docker nor network access:

```bash
python3 scripts/manage-demo.py prepare \
  --root /tmp/benri-local-demos \
  --image benri-cms:local \
  --port 18080 \
  --ttl-hours 24
python3 scripts/manage-demo.py status --root /tmp/benri-local-demos
```

Use a dedicated absolute root path without symlinks. The manager creates it
with mode `0700`. An existing root must already be private and owned by the
current user; a nonempty directory without its manager key is not adopted.
Store this directory outside the repository. Preparation reserves the selected
port within that root; it does not bind or test the host port. Use a different
port for each project. TTL starts at preparation and can range from one minute
to seven days.

Output includes a generated project ID and its local preview address. Each
project gets a private directory containing:

| File | Purpose |
| --- | --- |
| `project.json` | Manager marker, ID, image, port, URL, creation/expiry and state |
| `compose.json` | Fixed, project-scoped CMS/PostgreSQL runtime configuration |
| `.env` | Independent random database password and setup token |
| `.integrity` | HMAC over the generated metadata, Compose file and environment |

The root's `.manager-key` authenticates generated files and must remain private.
All these files have mode `0600`; project directories have mode `0700`. Status
does not print secrets. Do not edit the generated files or lose the key: later
operations reject integrity failures. This protects operational consistency;
it is not a security boundary against an attacker running as the same host user
who can read the key or access Docker.

## Start explicitly

First build or load the trusted CMS image specified during preparation. For
example, the repository [Dockerfile](../../Dockerfile) can build the local image:

```bash
docker build -t benri-cms:local .
```

The build needs its normal toolchain downloads. The manager never automatically
builds the CMS image, and its Compose configuration uses `pull_policy: never`
for it. Docker may pull `postgres:19-alpine` if that base image is absent.

Copy the ID from preparation into this command:

```bash
python3 scripts/manage-demo.py start \
  --root /tmp/benri-local-demos \
  --id YOUR_GENERATED_PROJECT_ID
```

`start` explicitly invokes Docker Compose with the generated file, environment
and project name, then waits for service health. It returns an editor URL and
the private environment-file path. Open that URL and use the setup token from
that project's `.env` for first administrator setup. Keep the token local; this
manual step is for an operator fixture and is not the eventual visitor flow.
Starting an expired or non-demo project is refused. Repeating start targets the
same generated project; it does not prepare a new one.

Docker Compose receives the project's generated environment file. Inherited
`COMPOSE_*`, `POSTGRES_PASSWORD` and `CMS_SETUP_TOKEN` variables are removed from
the subprocess environment so ambient shell values cannot replace its selected
configuration or generated credentials.

Each project uses its own `demo-ID.localhost` hostname and loopback-bound port.
Distinct hostnames matter because browser cookies are scoped by hostname,
not by port: two installations accessed only through `127.0.0.1` would overwrite
one another's `cms_session` cookie. Use the generated hostname consistently.
Browsers commonly resolve `.localhost` locally; if the host resolver does not,
configure local resolution to `127.0.0.1` before opening the fixture. The app
allows only its generated origin. No database port is published.

Compose creates a project-specific PostgreSQL server/volume, uploads volume
and internal network. The CMS receives a dedicated database password; no existing
development database, directory or account is reused. The app has a read-only
root filesystem, writable uploads and temporary storage, dropped capabilities,
no-new-privileges and CPU/memory/PID limits. PostgreSQL runs as its image's
unprivileged user with a dedicated data volume and limits. Both have automatic
restart disabled. Configuration inspection alone does not establish that a
particular image boots or supports every editor operation under these limits.

## PostgreSQL rollback

Keep this version of the manager and its signing key available before a code
rollback. Older managers reject PostgreSQL 19 projects and abort cleanup for
the entire root. Stop Trial and other writers first. Use the compatible manager
for status, expiry dry runs and scheduled applied expiry on the original root
(`<trial-state>/projects` for Trial). Follow the commands below with that root.
Repeat until all PostgreSQL 19 projects have expired and been cleaned up.
Protected projects require separate operator handling. Do not edit signed files
or force early deletion. Keep the compatible Trial and manager together until
then, or use a separate empty state directory for the older version. Never
point an older worker at a mixed root.

Before starting the older Trial with separate state, stop every running
PostgreSQL 19 demo to release its loopback port. After validating the original
root with the compatible manager's `status`, set `PROJECT_ID` to each such
demo's verified ID and `PROJECTS` to the absolute original projects directory.
Run the following once per demo and check that all affected ports are free.
Omit `--volumes` so normal expiry can remove the volumes later.

```bash
docker compose --project-name "benri-demo-$PROJECT_ID" \
  --project-directory "$PROJECTS/$PROJECT_ID" \
  --env-file "$PROJECTS/$PROJECT_ID/.env" \
  --file "$PROJECTS/$PROJECT_ID/compose.json" down
```

## Inspect expiry before deleting

```bash
python3 scripts/manage-demo.py expire --root /tmp/benri-local-demos
```

This is always a dry run unless `--apply` is present. It prints only expired
projects whose state is `demo`. It does not invoke Docker or delete files.
Status metadata describes managed project state, not observed container health.

To stop and remove those expired local demos **and their database/uploads**:

```bash
python3 scripts/manage-demo.py expire --root /tmp/benri-local-demos --apply
```

Applied expiry invokes `docker compose down --volumes` for each checked project,
then removes only that project's generated files. If Docker fails, those files
and secrets remain for inspection/retry. All matching project directories are
validated before the first deletion. Invalid signatures, symlinks, extra files
or unexpected Compose settings fail closed. Unrelated directory names are
ignored. A root lock serializes manager operations, including Docker calls.

Claimed, checkout-pending, paid, provisioning, published and suspended states
are never expired by this tool. There is deliberately no command to mark a
project paid, claim it or publish it: the authenticated control service and
verified payment integration must own those future transitions. Do not edit
metadata to simulate a customer purchase. Cleanup is explicit; there is no
background expiry scheduler yet.

## Offline regression checks

```bash
python3 scripts/test-demo-manager.py
```

Tests use temporary directories and mock Docker invocation. They cover separate
secrets/volumes/hostnames, private permissions, traversal/symlink rejection,
configuration integrity, expiry dry runs, protected states, scoped deletion and
retry after Docker failure. They do not prove container startup, browser editing,
cross-instance runtime isolation or persistence after a Docker restart.

## Limits before public use

- This is a trusted local operator CLI using Docker access. It must not be
  exposed as an unauthenticated HTTP wrapper or given to customer code.
- The development configuration publishes only to loopback over HTTP. It has no
  production TLS, domain routing, customer identity or automatic editor login.
- Current CMS images run the app with their existing image user; capability
  dropping/read-only mounts do not turn this into a certified hostile-code
  sandbox. Complete the [operational release work](../../docs/status.md) before
  running anonymous customer workloads.
- Read-only application assets and an internal network deliberately limit
  filesystem mutations and outbound integrations in this local fixture.
- The supplied image is trusted operator input. Pin vetted image digests for a
  deployed service and scope the Docker context deliberately. Commands respect
  the operator's selected Docker context; keep local fixtures on a local engine.
- Browser previews for public user-authored sites need a separate registrable
  domain from BenriCMS accounts/product/docs, plus project ownership and quotas.
- Docker resource limits do not enforce disk quotas on the named volumes.
  Public service needs storage metering, create-rate limits, disk quotas, audit
  and expiry workers. Host disk space remains an operator responsibility here.
- There is no customer backup/export, billing, renewal, suspension or durable
  hosting service in this script. These remain explicit launch-plan actions.
