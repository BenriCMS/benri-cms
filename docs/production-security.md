# Production HTTP security

See the [documentation index](README.md) for deployment paths and
[development](development.md) for the separate local workflow. This describes
current enforcement, not a penetration-test or production-readiness guarantee.

Set the following environment variables for a production deployment:

```text
CMS_ENV=production
CMS_PUBLIC_URL=https://cms.example.com
CMS_ALLOWED_ORIGINS=https://cms.example.com
CMS_TRUST_PROXY=true
CMS_SETUP_TOKEN=<random deployment secret of at least 32 bytes>
```

Configure the required PostgreSQL connection:

```text
DATABASE_URL=postgres://cms:<password>@postgres:5432/cms
```

The server refuses to start without `DATABASE_URL`. PostgreSQL deployment
details are documented in [postgresql.md](postgresql.md).

`CMS_ALLOWED_ORIGINS` accepts a comma-separated list when the builder is hosted
on more than one trusted origin. Use exact origins such as `https://cms.example.com`, without paths or trailing
slashes; do not use `*` for credentialed CORS. This is an operator requirement,
not a claim that the configuration parser performs comprehensive URL validation.

The core listens with HTTP and expects TLS termination at a reverse proxy.
`CMS_TRUST_PROXY=true` means that proxy must:

- be the only network path to the core;
- remove client-supplied forwarding headers;
- set `X-Forwarded-Proto: https`;
- redirect public HTTP traffic to HTTPS.

Production startup fails if the public URL is not HTTPS, the proxy is not
trusted, the origin allowlist is missing, or an uninitialized deployment has no
valid setup token. Requests without the trusted HTTPS forwarding signal are
rejected.

Generate the setup token with a cryptographically secure secret generator, keep
it outside source control, and provide it to the person creating the initial
administrator. The server stores neither this token nor its plaintext in the
database. Once setup succeeds, the database records a permanent completion flag
and the setup endpoint cannot create another administrator. The environment
token may be removed after the first successful initialization.

Optional session configuration:

```text
CMS_SESSION_DAYS=7
CMS_SESSION_IDLE_MINUTES=60
```

Sessions expire at the first of:

- the absolute lifetime (`CMS_SESSION_DAYS`);
- the inactivity limit (`CMS_SESSION_IDLE_MINUTES`);
- explicit revocation, password reset, role/status change, or global logout.

The isolated [visitor demo](trying-benri.md) (`CMS_TRIAL_MODE=true`) uses the
absolute session lifetime as its idle window, so inactivity does not log visitors
out before absolute expiry. Regular installations keep the inactivity limit above.

Session tokens are carried in an HTTP cookie and stored only as SHA-256 hashes. Upgrading an existing
database from plaintext token storage performs a one-time revocation of all
sessions, so users must sign in again. Changing a password rotates both the
current session token and its CSRF token, while administrator resets revoke
every session for the affected account.

Expired and idle sessions are removed by an hourly background cleanup task as
well as opportunistically during new session creation.

Production cookies are always `Secure`, `HttpOnly`, `SameSite=Strict`, and
scoped to `/`. Authentication responses are marked `no-store`.

Responses also include:

- `Strict-Transport-Security` in production;
- `X-Content-Type-Options: nosniff`;
- `X-Frame-Options: SAMEORIGIN`;
- `Referrer-Policy: strict-origin-when-cross-origin`;
- a restrictive Permissions Policy;
- CSP protection against objects, base-tag injection, and cross-origin framing.

Local development defaults to `http://localhost:3000` and
`http://127.0.0.1:3000` as permitted builder origins. Additional local origins
can be supplied through `CMS_ALLOWED_ORIGINS`.

Email can remain disabled in production. When SMTP is enabled, it must use an
authenticated, encrypted connection.
See [email-delivery.md](email-delivery.md) for configuration and local preview
options.

## Trusted content and upload boundary

The HTTP security middleware sets CSP to `object-src 'none'; base-uri 'self';
frame-ancestors 'self'`. It does not impose a restrictive `script-src` policy or
sanitize every authored HTML attribute, URL, or SVG element.

Raw HTML is a built-in block with `js: true` and emits authored HTML. Button
also retains JavaScript action support. A component without `js` capability has
`<script>` tags removed, which is not general HTML sanitization. Cookie-consent
script classification controls script delivery, not whether arbitrary authored
content is safe. Treat authoring accounts and plugin/theme code as trusted;
this release is not an isolation boundary for untrusted authors.

Image upload accepts SVG and stores its bytes without SVG sanitization. Uploads
are served from the same origin. Use trusted assets and assess this boundary
before sharing authoring access. These behaviors are visible in
`core/src/blocks/raw_html.rs`, `core/src/blocks/definitions/raw-html.json`,
`core/src/renderer.rs`, `core/src/api.rs`, and `core/src/http_security.rs`.

## Environment and health checks

The supplied production Compose files wire the required HTTP security settings,
but not every optional `CMS_*` setting. An entry in `.env` only takes effect if
referenced in the service's `environment`/`env_file` configuration. Recreate
Core after changing its environment. Do not mount a development `.env` or expose
Core's HTTP port as an alternative public route around Caddy.

For an internal production health probe, include the proxy signal:

```bash
curl --fail --header 'X-Forwarded-Proto: https' http://localhost:8080/api/health/ready
```

This header is appropriate only on the private host/container path. A public
probe should use the real HTTPS domain without spoofed forwarding headers.
Public health endpoints still pass through production HTTPS enforcement.

The account-email `/admin` path mismatch and manual correction are documented
in [email delivery](email-delivery.md#current-account-link-path-limitation).
