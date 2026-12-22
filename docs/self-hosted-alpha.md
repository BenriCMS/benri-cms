# Self-hosted installation (alpha)

> Existing PostgreSQL 17 installations must [migrate the database](postgresql-operations.md#upgrading-from-postgresql-17)
> before starting the PostgreSQL 19 stack.

Run **BenriCMS** on your own Linux server with PostgreSQL and automatic HTTPS.
All self-hosted CMS features are free; no BenriCMS Cloud account or software
subscription is required. BenriCMS is alpha software: use a test domain first,
keep backups, and do not rely on it as the only copy of important content.

For source development, use [development.md](development.md). For a transferable
image built from a committed source snapshot, use
[docker-image-install.md](docker-image-install.md). Packaging scripts do not
establish that an image is published in a registry or that a deployment has
passed the release checks below. See the [documentation index](README.md).

## Choose an installation path

| Goal | Follow |
| --- | --- |
| Evaluate the packaged CMS on your computer | [Local Docker test](#test-locally-with-docker), without a domain or HTTPS |
| Build and run your own public server | [Server installation](#install) below, using the source checkout |
| Build elsewhere and transfer an image to a smaller server | [Docker image installation](docker-image-install.md) |
| Change Core or Builder with local development tooling | [Development setup](development.md) |

The server path runs three services: **Caddy** accepts public HTTPS requests,
**CMS** serves the website and `/admin/`, and **PostgreSQL 19** stores accounts,
pages, and settings. Compose creates the database and login role, both named
`cms`, when its database volume is first initialized. Core applies schema
migrations before accepting requests. You do not need to install PostgreSQL,
Rust, or Node.js on the host for this Docker workflow. Uploads have a separate
persistent volume.

## Host requirements

- A Linux server with a public IP. Budget at least 2 CPU cores, 4 GB RAM, and
  20 GB free disk space as a starting point for building on the host; these are
  planning estimates, not measured minimum requirements. Rust/WASM compilation
  can require more memory and disk than running a transferred image.
- Docker Engine with the Compose plugin, Git, curl, and OpenSSL.
- A domain with an A/AAAA record pointing to the server.
- Inbound TCP ports 80 and 443 open.

Only Caddy is exposed publicly. PostgreSQL and the CMS core remain on the
private Compose network. Caddy obtains and renews TLS certificates.

Install Docker using its distribution-specific instructions, for example
[Docker Engine on Ubuntu](https://docs.docker.com/engine/install/ubuntu/), and
the [Compose plugin](https://docs.docker.com/compose/install/linux/). From the
deployment user's shell, confirm access before continuing:

```bash
docker info > /dev/null
docker compose version
```

Check free space in Docker's storage location as well as the checkout. The
server needs outbound access to download build dependencies and container
images. If it has limited resources, build on another machine and use the
transferred-image path instead.

Use a hostname you control, such as `cms.example.com`. Its A record must point
to the server's IPv4 address. If you publish an AAAA record, it must point to
working IPv6 on the same server; remove stale records. Allow TCP 80/443 in both
the server firewall and your provider's network rules. Another web server must
not already occupy those ports. This guide gives Caddy direct access to them;
using an existing reverse proxy requires separate configuration. See
[Caddy's automatic HTTPS requirements](https://caddyserver.com/docs/automatic-https).

## Test locally with Docker

You can exercise the packaged application on your own computer without a
domain, Caddy, or HTTPS. This uses development-mode cookie settings and must
not be exposed to the internet.

Requirements are Docker Engine (or Docker Desktop) and the Docker Compose
plugin. From the repository root run:

```bash
docker compose -f docker-compose.local.yml up --build
```

The first build compiles Rust, the React Builder, and every WASM plugin, so it
can take several minutes. Basic built-in blocks compile with Core; only external
plugins have separate WASM builds. When `cms` reports healthy, open:

```text
http://localhost:8080/admin/
```

Use `local-alpha-setup-token-change-me` as the initial setup token unless you
provided a different `CMS_SETUP_TOKEN` environment variable. This predictable
default is only for local testing. The Compose file publishes `8080:8080` on
all host interfaces; use a trusted host/firewall and do not expose this mode
publicly. This workflow does not start Vite or provide source hot reload.

Test the WordPress-like workflow:

1. Create the first administrator and sign in.
2. Create and publish a page, then open its public URL.
3. Upload an image and use it on the page.
4. Restart with `docker compose -f docker-compose.local.yml restart`.
5. Confirm the account, page, and image still exist.

View status and logs with:

```bash
docker compose -f docker-compose.local.yml ps
docker compose -f docker-compose.local.yml logs -f cms
```

Stop the containers while retaining local content:

```bash
docker compose -f docker-compose.local.yml down
```

To deliberately erase this local test installation, including its database
and uploads, run `docker compose -f docker-compose.local.yml down --volumes`.
That command is destructive and should never be used for a server deployment.

## Install

Run the following on the server. These steps are for a **fresh installation**.
If an installation already has `.env` and persistent volumes, preserve them
and follow [Update](#update) instead.

### 1. Get the source

Choose a permanent deployment directory owned by your deployment user. The
example creates `benri-cms` in the current directory:

```bash
git clone https://github.com/BenriCMS/benri-cms.git benri-cms
cd benri-cms
git rev-parse HEAD
```

Record the revision you install. Use a reviewed commit or immutable release tag
when selecting a deployment version; a clone of `main` is a source snapshot,
not a claim that a packaged release exists. Keep this directory and the Compose
project name stable across restarts and updates: changing either can select
different volumes and make an existing installation appear empty.

All remaining commands run from this directory. The explicit `-f` selects the
production configuration; do not substitute `docker-compose.local.yml` on a
public server.

Commands below show the supplied base configuration. If you add private Compose
overrides, include the same additional `-f` arguments in subsequent commands,
especially those that create or recreate services. For example, with the mail
override, use `docker compose -f docker-compose.postgres.yml -f compose.mail.yml`
as the command prefix for startup, token removal, updates, and recovery. A
base-only recreation can remove settings supplied by an omitted override.

### 2. Configure the domain and secrets

For this new installation only:

```bash
cp .env.example .env
chmod 600 .env
openssl rand -hex 32
openssl rand -hex 32
```

Edit `.env` locally. Use the first generated value for the database password
and the second for the setup token. Replace all placeholders and use your own
hostname consistently:

```dotenv
POSTGRES_PASSWORD=PASTE_FIRST_RANDOM_VALUE_HERE
CMS_SETUP_TOKEN=PASTE_SECOND_RANDOM_VALUE_HERE
CMS_DOMAIN=cms.example.com
CMS_PUBLIC_URL=https://cms.example.com
CMS_ALLOWED_ORIGINS=https://cms.example.com
```

`CMS_DOMAIN` is a hostname without a scheme or path. The public URL is the
HTTPS domain root; the allowed origin has no `/admin/` path or trailing slash.
The generated setup token is 64 characters, exceeding the initial production
setup requirement of 32. Hexadecimal secrets avoid URL-encoding issues in the
supplied Compose database URL. Keep the optional pool defaults from the
template unless you need to tune them.

Keep both secrets private and do not commit `.env` or paste it into issues.
Do not regenerate the database password on later starts: an initialized volume
retains its original credentials. Compose reads `.env` for interpolation; only
settings referenced in its YAML reach the containers. Adding arbitrary
`CMS_*` lines alone does not configure Core.

### 3. Build and start the services

```bash
docker compose -f docker-compose.postgres.yml config --quiet
docker compose -f docker-compose.postgres.yml up -d --build
docker compose -f docker-compose.postgres.yml ps
docker compose -f docker-compose.postgres.yml logs --tail=100 cms caddy
```

The configuration check validates interpolation without printing rendered
secrets. The first build compiles Core, Builder, external WASM plugins, and
documentation, and can take several minutes. No prebuilt registry image is
assumed. PostgreSQL initializes its persistent volume, then Core connects and
runs migrations. Wait for `postgres` and `cms` to report healthy in `ps`.

Check HTTPS through the real domain, replacing the example hostname:

```bash
curl --fail https://cms.example.com/api/health/ready
```

Expect HTTP 200 without bypassing certificate verification. Container health
alone does not prove DNS, public HTTPS, or browser access works. If this fails,
use [Troubleshooting](#troubleshooting) before creating content.

### 4. Create the first administrator

Open `https://cms.example.com/admin/`. Use `CMS_SETUP_TOKEN` from your private
`.env` to create the first administrator with your own email and password.
There is no default administrator account. Once setup succeeds, remove the
`CMS_SETUP_TOKEN=...` line from `.env` and recreate the CMS container:

```bash
docker compose -f docker-compose.postgres.yml up -d --force-recreate cms
```

The database records setup completion; removing the token does not reset
accounts or reopen first-admin creation. The public site is served at the
domain root, and the administration application is served below `/admin/`.

### 5. Verify the installation

1. Sign in, create and save a page, and open its public URL.
2. Upload an image and place it on that page.
3. Restart the stack and recheck readiness:

   ```bash
   docker compose -f docker-compose.postgres.yml restart
   curl --fail https://cms.example.com/api/health/ready
   ```

   Allow services time to become ready after the restart before retrying curl.
4. Confirm the account, page, and image persist, and that editing still works.
5. Set up coordinated database/uploads backups and verify a restore into a
   separate installation before relying on this server.

Read [the trusted-content boundary](production-security.md#trusted-content-and-upload-boundary)
before inviting editors or installing third-party components. SMTP is optional;
email recovery requires the [mail configuration](email-delivery.md), including
its Compose override and current account-link path correction. When email is
unavailable, the [host recovery command](email-delivery.md#host-recovery-command)
can generate a one-time link using shell access. For this source installation,
use `docker compose -f docker-compose.postgres.yml exec cms ./benri-core recovery-link administrator@example.com`
with the actual administrator email, and keep the resulting link private.

## Stop and restart

Stop containers while retaining database records, uploads, and Caddy state:

```bash
docker compose -f docker-compose.postgres.yml down
```

Start the same installation again from the same directory with its original
`.env`:

```bash
docker compose -f docker-compose.postgres.yml up -d
```

Do not add `--volumes` or remove the deployment's Docker volumes unless you
intend to erase the installation. Container recreation and application rebuilds
normally retain content; volume deletion does not.

## Update

Read the release notes or revision changes and take a backup before every update. For an alpha,
pin deployments to a reviewed immutable tag or commit rather than tracking a
moving branch. The commands below assume a suitable tag exists; they do not
claim a release has been published.

Keep the original `.env`, database password, deployment directory, Compose
project name, and any private overrides. Do not copy `.env.example` over an
existing installation. The following commands update the application image;
they do not describe a PostgreSQL major-version upgrade. If the selected
revision changes the database image major version, plan that migration
separately before starting it.

```bash
BENRI_RELEASE_REF='replace-with-reviewed-tag-or-commit'
git fetch --tags
git checkout --detach "$BENRI_RELEASE_REF"
docker compose -f docker-compose.postgres.yml build
docker compose -f docker-compose.postgres.yml up -d
```

Database migrations run on core startup. Verify the readiness endpoint and a
representative public page after the update:

```bash
curl --fail https://your-domain.example/api/health/ready
```

## Backup and restore boundary

Two Compose volume keys contain installation state (Docker prefixes actual
volume names with the Compose project name):

- `cms-postgres-data` contains the PostgreSQL database.
- `cms-uploads` contains uploaded images and custom fonts.

A usable backup must include both at approximately the same point in time.
Follow [PostgreSQL operations](postgresql-operations.md) for logical database
backup and restore. Also back up the uploads volume with your host's volume
backup mechanism. Periodically restore both into a separate test installation;
a backup that has not been restored is unverified.

Retain `.env`, private Compose overrides, and the installed source revision
securely with the backup. Coordinate writes while capturing the database and
uploads, and store a copy away from the server. Restoring database records
alone does not restore uploaded files. Application rollback may require
restoring both pre-update backups; checking out older code does not reverse
schema migrations.

Section appearance overrides also require a compatible content writer. After
saving `_dark_colors`, older Builders can discard those choices when editing
comparison options/values or additional navigation buttons. Deploy matching
Builder and Core versions; do not treat an older Builder as a compatible writer.
To roll back both applications, stop administrative writes and restore the
coordinated pre-update database/uploads backup. To retain newer content, keep a
compatible writer available or block mutating `/api/` requests at ingress,
including direct origin access, until the compatible Builder is restored.
The older Core does not enforce this restriction itself. A source checkout or
public-page smoke test alone does not establish safe writable rollback.

The Caddy volumes contain certificates and state but are not content backups;
Caddy can recreate them when DNS and ports are correct.

## Troubleshooting

Start with `docker compose -f docker-compose.postgres.yml ps` and
`docker compose -f docker-compose.postgres.yml logs --tail=100 postgres cms caddy`.
Sanitize diagnostic output before sharing it; do not share `.env` or a rendered
Compose configuration containing secrets.

| Symptom | Check |
| --- | --- |
| Docker command cannot reach the daemon | Docker Engine must be running and accessible to the deployment user |
| Build stops or runs out of space/memory | Check build output and Docker's storage disk; consider building and transferring an image from another machine |
| Caddy cannot bind port 80 or 443 | Stop or reconfigure the service already using that port; keep the intended public proxy path |
| HTTPS or certificate issuance fails | Check public A and AAAA records, provider and host firewalls, reachable ports 80/443, and Caddy logs |
| PostgreSQL is healthy but CMS reports password authentication failure | An existing volume may use an older password; restore the matching `.env` or deliberately align the database role credentials without deleting data |
| CMS exits before becoming healthy | Check its database connection, migration errors, HTTPS public URL, allowed origin, and initial setup token |
| Site appears empty after moving the checkout | Check the Compose project identity and original volumes before initializing another database |
| SMTP settings in `.env` have no effect | Apply the explicit environment override in [Email delivery](email-delivery.md#passing-configuration-to-core) |

## Alpha limitations

- There is no one-click updater or web installer yet; installation and updates
  require terminal access.
- Rollback is an operator procedure and may require restoring the pre-update
  database and uploads backup.
- SMTP is optional, but password recovery email is unavailable until it is
  configured. See [Email delivery](email-delivery.md).
- Built-in block code, external plugins, and themes ship with the image. Editing
  them requires rebuilding and redeploying the image.
- Generated invitation and recovery links currently omit the Builder `/admin`
  prefix when `CMS_PUBLIC_URL` is the domain root. See the documented
  [account-link workaround](email-delivery.md#current-account-link-path-limitation).
- Adding optional environment variables to `.env` alone does not pass them to
  the container. Add a Compose service environment override for mail/session
  configuration absent from the supplied YAML.
- Operational compatibility is currently limited to the supplied Compose
  topology and PostgreSQL 19.

Operational commands here were checked against the source configuration; this
document is not evidence that local containers, public HTTPS, persistence, or a
restore were exercised in the current environment.

## Release gate

Before distributing an alpha tag:

1. Confirm every dependency and bundled asset is compatible with GPL-3.0-only.
2. Build the image from a clean clone, not from a developer working tree.
3. Install it on a clean server and complete first-admin setup through
   `/admin/`.
4. Create a page, upload an image, restart every container, and confirm both
   persist.
5. Exercise backup and restore on a separate installation.
6. Run the automated test suite and record known failures in the release notes.
7. Tag an immutable alpha version and publish checksums for release artifacts.

## License

The project is licensed under GNU GPL version 3 only (`GPL-3.0-only`); see the
root [LICENSE](../LICENSE). Users may run, inspect, modify, and redistribute the
software under GPLv3's terms. GPLv3 also permits selling copies. A distributor
must satisfy GPLv3 obligations, including preserving recipients' freedoms and
providing corresponding source when required. GPLv3 therefore does not enforce
a “may not be sold” restriction.

Before publishing the first release, audit bundled code, fonts, images, themes,
and JavaScript/Rust dependencies for GPL compatibility and record copyright
holders. This documentation is operational guidance, not legal advice.
