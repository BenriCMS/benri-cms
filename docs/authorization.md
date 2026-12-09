# Authorization matrix

Current policy is implemented in `core/src/auth.rs` and enforced on the server.
See the [documentation index](README.md), [API reference](API.md), and
[development guide](development.md). Hiding a Builder screen is not the
authorization boundary.

The CMS has two authenticated roles:

- **Administrator** — full CMS access, including users, plugins, themes, and
  global website configuration.
- **Editor** — creates and edits site content without changing CMS-wide
  administration or presentation settings.

All state-changing authenticated requests also require a valid CSRF token.
Routes not explicitly public or administrator-only default to authenticated
access so future APIs are never accidentally exposed anonymously.

| API area | Anonymous | Editor | Administrator |
| --- | --- | --- | --- |
| Published pages, theme assets, uploads | Read | Read | Read |
| Login, initial setup, invitations, password recovery | Use flow | Use flow | Use flow |
| Public theme CSS/config and page plugin CSS | Read | Read | Read |
| Pages, previews, block rendering | — | Read/write | Read/write |
| Collections and collection items | — | Read/write | Read/write |
| Media | — | Read/upload/delete unused images | Read/upload/delete unused images |
| Templates | — | Read | Read |
| Component definitions (built-ins and external plugins) | — | Read | Read |
| Optional plugin lifecycle/settings mutations | — | — | Use supported operations |
| Theme definitions | — | Read | Read |
| Theme activation and global theme settings | — | — | Read/write |
| Site navigation and footer | — | Read | Read/write |
| User accounts, roles, invitations, password resets | — | — | Read/write |
| Audit log | — | — | Read |
| Current session and logout | — | Own session | Own session |
| Password changes and session management | — | Own account | Own account |

Account security behavior:

- Password changes require the current password and revoke every other session.
- Administrators may reset another user's password; resets revoke all of that
  user's sessions.
- Users can review and individually revoke their own sessions or log out every
  device at once.
- Five failed sign-in attempts lock the email address for 15 minutes.
- Password recovery responses do not disclose whether an account exists.
- Recovery tokens expire after one hour, are single-use, and revoke all sessions
  when consumed.
- Password validation currently measures UTF-8 bytes: 12–256 bytes, with at
  least 16 bytes or three character classes. Four explicitly listed weak
  passwords are rejected; there is no general breached-password database check.

Production transport, proxy, CORS, cookie, header, and session-expiration
requirements are documented in [production-security.md](production-security.md).
Audit event coverage and storage behavior are documented in
[audit-logging.md](audit-logging.md).

Run the real HTTP security flows against an isolated PostgreSQL database with:

```text
DATABASE_URL=postgres://cms:password@localhost:5432/cms_test \
python3 scripts/test-auth-security.py
```

The harness erases every CMS table in the configured database. It verifies
atomic setup, CSRF enforcement, invitation expiry semantics, role boundaries,
session revocation, password rotation, login lockout, recovery-token single
use, disabled-account enforcement, and audit visibility. Never point it at a
development or production database. It requires `psql`, Python 3, Rust tooling,
and permission to bind a local port (18083 by default; override with
`CMS_AUTH_TEST_PORT`). Clear production HTTP settings before this local test.
See [testing](TESTING.md) for database isolation and the CI sequence.

The builder mirrors this policy:

- Editors do not see or enter Plugins or Website Settings.
- Administrators see all navigation.
- Admin Settings remains available to both roles for personal preferences;
  its User Accounts section is administrator-only.

## Policy boundaries and current limitations

Built-ins are always available and cannot be installed/uninstalled as optional
plugins. The catalog retains `/api/plugins` naming for saved-layout/editor
compatibility. `POST /api/plugins` is guarded as an administrator operation but
its handler returns `501 Not Implemented`; a route or role rule does not imply
that arbitrary plugin upload/registration exists.

An editor can author Raw HTML and upload SVG assets. Raw HTML intentionally
permits JavaScript, and uploads are not SVG-sanitized. The two roles separate
administration from content work; they do not sandbox untrusted content authors.
See [production security](production-security.md#trusted-content-and-upload-boundary).

Account invitations and recovery links have a known `/admin` path limitation;
see [email delivery](email-delivery.md#current-account-link-path-limitation).
