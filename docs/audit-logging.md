# Audit logging

See [authorization](authorization.md), [PostgreSQL operations](postgresql-operations.md),
and the [documentation index](README.md). The implementation lives in
`core/src/audit.rs`, the auth middleware, and PostgreSQL security repositories.

BenriCMS stores security and state-changing activity in the PostgreSQL
`audit_log` table. The application exposes audit entries through an
administrator-only, read-only API. The Audit Log section is temporarily removed
from Admin Settings; backend recording and authorized API access remain active.
There are no application routes for changing or deleting entries.

Each entry includes:

- timestamp, action, outcome, and target identifiers;
- the authenticated user's immutable ID and email snapshot when available;
- the attempted email for failed sign-ins;
- user-agent information;
- the first `X-Forwarded-For` address only when `CMS_TRUST_PROXY=true`;
- limited event metadata such as HTTP method, path, and response status.

Passwords, password hashes, invitation and recovery tokens, session tokens,
cookies, CSRF tokens, request bodies, and SMTP credentials are never recorded.

## Recorded events

The current implementation records:

- successful initial administrator setup;
- successful and failed sign-in attempts, including lockouts;
- every authenticated state-changing API request;
- rejected state-changing requests caused by invalid CSRF tokens;
- rejected administrator-only changes attempted by editors.

This middleware coverage includes user administration, password and session operations, plugins,
themes, site settings, pages, collections, media, and other write APIs without
requiring each new endpoint to remember to add its own audit call.

## Storage and retention

Entries are retained indefinitely by default. Back up the audit table with the
main PostgreSQL database and restrict database credentials: an operator with
direct database access can alter it even though the application API is
append-only.

Use normal PostgreSQL backup tooling for archival or external retention policies.
Automatic retention and external log forwarding can be added later without
changing the event schema.

## Access, filtering, and delivery limits

`GET /api/auth/audit-log` requires an administrator session. It supports `action`,
`outcome` (`success` or `failure`), `actor`, `before_id`, and `limit`; the default
limit is 50 and the server clamps it to 1–100. The API has no update/delete
operations. See the [API reference](API.md) for request conventions and
[testing](TESTING.md) for the isolated-database security harness.

Logging is best-effort: if `append_audit_entry` fails, the code emits an error
and does not roll back an otherwise successful request. Monitor these errors.
This is not a tamper-proof external audit service or a guarantee of complete
transactional event capture. Public page reads and routine anonymous requests
are not all recorded. Requests rejected before an authenticated actor is loaded
are not covered by the authenticated-write middleware.

Proxy-derived IP addresses are reliable only when the trusted proxy removes
client-supplied forwarding headers and is the sole route to Core. Database
backups include audit data, which may contain personal information such as
email, IP, and user-agent snapshots; apply the installation's access and
retention policy when archiving it.
