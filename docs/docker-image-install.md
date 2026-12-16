# Install the BenriCMS Docker image

> Existing PostgreSQL 17 installations must [migrate the database](https://github.com/BenriCMS/benri-cms/blob/main/docs/postgresql-operations.md#upgrading-from-postgresql-17)
> before starting the PostgreSQL 19 stack.

This bundle is for a **fresh installation on Intel/AMD 64-bit Linux**. It
uses one application image containing Core, the **BenriCMS** admin interface,
built-in blocks, external plugins, and themes.
PostgreSQL and Caddy run as separate containers. No existing accounts,
pages, uploads, or developer secrets are included by the source-archive build.
This describes how to produce an image locally; it does not identify a published
registry image or certify an existing release artifact. Repository readers can
start at the [documentation index](README.md); see
[self-hosted alpha](self-hosted-alpha.md) for building directly on a server.

## Build and export (on the build machine)

From a clean, committed BenriCMS checkout, run:

```bash
bash scripts/build-release.sh
```

The resulting directory under `../benri-cms-release-artifacts/` contains
`image.tar.gz`, its SHA256 checksum, image identity, corresponding source,
Compose configuration, and installer. The first build compiles Core (including native basic blocks), Builder, and
external WASM plugins and needs several GB of available RAM and disk space.

To prepare source and installer files without invoking Docker, use:

```bash
bash scripts/build-release.sh --prepare-only
```

This also requires a clean committed checkout. It **does not contain an image**,
`IMAGE_ID`, or image checksum until the next step completes. Copy the complete
prepared directory to a machine with Docker access and run:

```bash
./build-image.sh
```

The application image is exported for transfer; no registry account or Rust/Node
installation is needed on the target server. Build and runtime machines need
internet access to download base images and dependencies. This is not an
offline installation bundle.

## Install (on the new server)

1. Install Docker Engine and its Compose plugin. Ensure the deployment user can
   run Docker. Use an Intel/AMD 64-bit Linux server with at least 2 CPU cores,
   2 GB RAM, and 20 GB free disk space as a planning baseline for the transferred
   application. These figures are not measured minimum requirements.
2. Point your domain's A record (and AAAA record, if used) to this server. Allow
   inbound TCP 80 and 443 and ensure those ports are available.
3. Copy the **entire generated release directory** to the server, for example
   `/opt/benri-cms`. Do not copy your development `.env` or database.
4. Inside that directory, run:

```bash
./install.sh cms.example.com
docker compose ps
docker compose logs --tail=100 cms caddy
curl --fail https://cms.example.com/api/health/ready
```

Use your own domain in every command. The installer verifies and loads the
image, generates independent random database and setup secrets in `.env`, and
starts the stack. It preserves `.env` on reruns. Keep this directory private;
`.env` contains credentials. Only Caddy exposes ports publicly; it obtains and
renews HTTPS certificates. Public HTTPS also depends on correct DNS and open
ports; container health alone does not prove it works.

Open `https://cms.example.com/admin/`. Read `CMS_SETUP_TOKEN` in `.env` locally,
and use it to create the first administrator. After successful setup, delete
the `CMS_SETUP_TOKEN=...` line from `.env`, then run:

```bash
docker compose up -d --no-build --force-recreate cms
```

Publish a test page, upload an image, restart with `docker compose restart`,
and verify the page, account, and image persist. SMTP is optional and is not
configured by this installer; email password recovery requires SMTP settings
as described in `docs/email-delivery.md` in the included source archive. Mail
settings require a Compose environment override; `.env` entries alone are not
passed to Core. Generated account links also currently need the `/admin` path
correction described there.

## Storage, updates, and removal

The default Compose project is `cms`. Do not reuse a running project's name.
After cutover the original `cms` volumes may contain only the old site. Before
each backup, use `docker compose ls` to identify the active project and its
Compose file. From its installation directory, set `ACTIVE_PROJECT` to that
name and check the mounts of the running services.

```bash
docker compose -p "$ACTIVE_PROJECT" ps
docker inspect --format '{{range .Mounts}}{{println .Destination .Name}}{{end}}' \
  "$(docker compose -p "$ACTIVE_PROJECT" ps -q postgres)" \
  "$(docker compose -p "$ACTIVE_PROJECT" ps -q cms)"
```

Confirm the running site and use the volume names shown for
`/var/lib/postgresql` and `/app/uploads`. Back up both,
plus `.env` and deployment configuration, and verify a restore on a separate
installation. PostgreSQL backup procedures are in
`docs/postgresql-operations.md` in `source.tar.gz`.

To stop while retaining data, use `docker compose down`. **Do not add
`--volumes`** unless deliberately erasing this installation.

For PostgreSQL 17, stop here and follow the migration procedure in
`docs/postgresql-operations.md` in the new source archive before replacing
Compose files. Verify restored content and matching uploads before cutover.

For a CMS-only update with the same database major and volume layout, confirm
PostgreSQL is already running, back up, verify/load the new image archive, update
`CMS_IMAGE` in the existing `.env`, and recreate only CMS with
`docker compose up -d --no-deps --no-build cms`. Preserve the original database password
and volumes. Migrations run at startup; rollback may require restoring the
database and uploads backup. Check readiness and a public page after updating.

The packaging remains under active development. This bundle is not proof of
a successful server installation. Keep build logs and complete the setup,
persistence, HTTPS, and restore checks before relying on it. `REVISION` records
the source commit and `IMAGE_ID` records the built Docker image identity.
The included source and LICENSE accompany the GPL-3.0-only application.

## Read the included source documentation

`INSTALL.md` is copied from this repository document. Relative Markdown links
are intended for the source tree. To read all referenced guides in a generated
bundle, extract its source archive into a separate directory:

```bash
mkdir source
tar -xzf source.tar.gz -C source
```

Start with `source/docs/README.md` and `source/docs/status.md`. The archive
contains committed source, not a development `.env`, dependency caches, or
most generated plugin artifacts. `build-image.sh` verifies the source checksum
and builds all image artifacts from that snapshot.

## Operational checks still required

The installer checks archive checksum and image identity, refuses mismatched
existing domain/image settings, and waits for Compose health. It does not
perform DNS/HTTPS, browser editing, content/upload persistence, SMTP delivery,
or backup-restore acceptance checks for you. Run those checks and retain the
results for the installed revision. A source-only prepared bundle is not a
ready-to-run image installation.
