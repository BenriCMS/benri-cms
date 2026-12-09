# Email delivery

See [development](development.md), [production security](production-security.md),
and the [documentation index](README.md) for the corresponding runtime setup.

BenriCMS keeps email delivery provider-neutral. Self-hosted installations can
use any SMTP-compatible service or server without changing application code.
Email is disabled by default, so a new installation remains usable before a
mail server is configured.

## SMTP (production)

```text
CMS_MAIL_TRANSPORT=smtp
CMS_MAIL_FROM=BenriCMS <no-reply@example.com>
CMS_PUBLIC_URL=https://cms.example.com
CMS_SMTP_HOST=smtp.example.com
CMS_SMTP_PORT=587
CMS_SMTP_SECURITY=starttls
CMS_SMTP_USERNAME=<smtp username>
CMS_SMTP_PASSWORD=<smtp password>
```

`CMS_SMTP_SECURITY` accepts:

- `starttls` for explicit TLS, normally on port 587;
- `tls` for implicit TLS, normally on port 465;
- `none` only during local development.

SMTP credentials are required in production. The username and password must
always be configured together. `CMS_PUBLIC_URL` is used to build account links. Supplied Compose files set it
to the public domain root. The current `/admin` path mismatch is described
below; an SMTP connection test does not prove that the account links are usable.

The Email Delivery/SMTP section is temporarily removed from Admin Settings.
Administrators can still inspect the active transport using `GET /api/auth/mail`
and send a test through `POST /api/auth/mail/test` with the normal session and
CSRF token. Secrets are never returned by these APIs.

## Local preview

During development, messages can be written as `.eml` files:

```text
CMS_MAIL_TRANSPORT=file
CMS_MAIL_FILE_DIR=mail-preview
CMS_MAIL_FROM=BenriCMS <no-reply@example.test>
```

The file transport is rejected in production. It is intended for viewing
generated messages without contacting an external service. Set an absolute
`CMS_MAIL_FILE_DIR` if you need a predictable location: `npm run core` changes
its working directory to `core/`, so the relative example writes to
`core/mail-preview/`. Those messages contain secret invitation/reset links; do
not commit or publish the directory.

## Disabled delivery and invitations

```text
CMS_MAIL_TRANSPORT=disabled
```

When delivery is disabled or an invitation cannot be sent, administrators still
receive a one-time setup link in the user-management screen and can transfer it
to the invited user through a trusted channel. SMTP delivery failures do not
discard the invitation.

This manual fallback is suitable for initial self-hosted setup. Public password
recovery requires a configured mail transport: the endpoint always returns the
same response, but no token is created while delivery is disabled.

Recovery links expire after one hour, can be used only once, and are stored in
the database only as SHA-256 hashes. Requests for the same eligible account are
limited to one token per minute. Completing recovery revokes all of the
account's sessions and clears its login lockout.

Future hosted deployments can add a managed transport behind the same mailer
interface without changing the account flows.

## Host recovery command

An operator with shell and database access can generate a recovery link when
mail is unavailable:

```text
DATABASE_URL='postgres://cms:password@localhost:5432/cms' \
CMS_PUBLIC_URL=https://cms.example.com \
cargo run --manifest-path core/Cargo.toml -- recovery-link administrator@example.com
```

Run this from the source repository root. In a packaged deployment, the
equivalent inside its private application container is
`docker compose exec cms ./benri-core recovery-link administrator@example.com`.
The binary inherits the configured database and public URL.

The command prints the link to standard output. It replaces any earlier reset
token for that account and does not send email. Transfer it to the account owner
through a trusted channel and treat command output as a secret. The link still
expires after one hour, is single-use, and revokes all sessions when consumed.

## Passing configuration to Core

Native Core reads process environment variables; it does not read `.env`.
Export the values before running `npm run core`, or supply them through your
process manager. The supplied production Compose files do not currently pass
`CMS_MAIL_*` or `CMS_SMTP_*` into the application container. Adding these values
to the project's `.env` alone does not enable SMTP.

For example, create a private Compose override that references your secret
configuration:

```yaml
services:
  cms:
    environment:
      CMS_MAIL_TRANSPORT: smtp
      CMS_MAIL_FROM: ${CMS_MAIL_FROM:?Set CMS_MAIL_FROM}
      CMS_SMTP_HOST: ${CMS_SMTP_HOST:?Set CMS_SMTP_HOST}
      CMS_SMTP_PORT: ${CMS_SMTP_PORT:-587}
      CMS_SMTP_SECURITY: ${CMS_SMTP_SECURITY:-starttls}
      CMS_SMTP_USERNAME: ${CMS_SMTP_USERNAME:?Set CMS_SMTP_USERNAME}
      CMS_SMTP_PASSWORD: ${CMS_SMTP_PASSWORD:?Set CMS_SMTP_PASSWORD}
```

Save this as `compose.mail.yml` beside the appropriate Compose file and put the
referenced values in its private `.env`. For a source deployment:

```bash
docker compose -f docker-compose.postgres.yml -f compose.mail.yml up -d --force-recreate cms
```

For an installed image bundle, use `-f compose.yaml -f compose.mail.yml` instead.
Keep using the same override during later recreations. Do not copy SMTP secrets
into committed YAML. Inspect the active transport and send an authenticated
API test as described above, then separately complete an invitation/recovery flow with the path correction
below. Mail delivery depends on external DNS, credentials, network access, and
the recipient's service; this guide has not verified a provider connection.

## Current account-link path limitation

`core/src/mailer.rs` appends `/accept-invite?token=...` and
`/reset-password?token=...` directly to `CMS_PUBLIC_URL`. Builder is mounted at
`/admin` (`builder/src/App.tsx`). With the domain-root value used by the supplied
Compose configuration, returned links and account emails therefore omit a
required path segment.

Until the link builder is corrected, add `/admin` before the account route,
preserving the entire token and query string. For example:

```text
Generated: https://cms.example.com/reset-password?token=TOKEN
Use:       https://cms.example.com/admin/reset-password?token=TOKEN

Generated: https://cms.example.com/accept-invite?token=TOKEN
Use:       https://cms.example.com/admin/accept-invite?token=TOKEN
```

The local Vite equivalents use `http://localhost:3000/admin/...`. Do not change
the deployment's public URL globally merely to hide this mismatch: it is shared
configuration. Treat this as a known workflow limitation, including for manual
links returned when mail is disabled. Share corrected links only with their
intended recipient.
