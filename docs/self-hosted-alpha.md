# Self-hosted installation (alpha)

The current BenriCMS source and packaging target invited testers who operate
their own server. The displayed product name is **BenriCMS**. This is a private
alpha: use a test domain, keep backups, and do not rely on it as the only copy of
important content.

For source development, use [development.md](development.md). For a transferable
image built from a committed source snapshot, use
[docker-image-install.md](docker-image-install.md). Packaging scripts do not
establish that an image is published in a registry or that a deployment has
passed the release checks below. See the [documentation index](README.md).

## Host requirements

- A Linux server with a public IP. Budget at least 2 CPU cores, 4 GB RAM, and
  20 GB free disk space as a starting point for building on the host; these are
  planning estimates, not measured minimum requirements. Rust/WASM compilation
  can require more memory and disk than running a transferred image.
- Docker Engine with the Compose plugin.
- A domain with an A/AAAA record pointing to the server.
- Inbound TCP ports 80 and 443 open.

Only Caddy is exposed publicly. PostgreSQL and the CMS core remain on the
private Compose network. Caddy obtains and renews TLS certificates.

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

Replace `REPOSITORY_URL` with the source repository you intend to deploy.

```bash
git clone REPOSITORY_URL benri-cms
cd benri-cms
cp .env.example .env
```

Edit `.env`. Generate independent secrets, for example with
`openssl rand -hex 32`, for `POSTGRES_PASSWORD` and `CMS_SETUP_TOKEN`. Do
not reuse either value or commit `.env`. Hexadecimal secrets avoid characters
that need URL encoding in the Compose database connection string. Replace the
example domain and both public origins as well. `.env.example` is a production
Compose template; it is not automatically loaded by a native Cargo process.

Start the installation:

```bash
docker compose -f docker-compose.postgres.yml up -d --build
docker compose -f docker-compose.postgres.yml ps
```

Wait until the `cms` service is healthy, then open
`https://your-domain.example/admin/`. Create the first administrator using the
setup token from `.env`. Once setup succeeds, remove `CMS_SETUP_TOKEN` from
`.env` and recreate the CMS container; the token cannot initialize another
administrator after setup is complete.

```bash
docker compose -f docker-compose.postgres.yml up -d --force-recreate cms
```

The public site is served at the domain root. The administration application
is served below `/admin/`.

## Update

Read the release notes and take a backup before every update. For an alpha,
pin deployments to a reviewed immutable tag or commit rather than tracking a
moving branch. The commands below assume a suitable tag exists; they do not
claim a release has been published.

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

The Caddy volumes contain certificates and state but are not content backups;
Caddy can recreate them when DNS and ports are correct.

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
  topology and PostgreSQL 15-17.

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
