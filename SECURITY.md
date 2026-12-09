# Security

BenriCMS is under active development. The repository does not currently declare
an LTS release line or a guaranteed security-support schedule. Read
[current status](docs/status.md), [HTTP security configuration](docs/production-security.md),
and [authorization](docs/authorization.md) before operating a public server.

## Report a suspected vulnerability

Do not publish an exploit, secret, token, personal data, or sensitive server log
in an ordinary issue. Email [contact@benricms.com](mailto:contact@benricms.com)
for a private vulnerability report. The maintainers also receive private conduct
reports at this address; identify a security report in the subject. If the
repository's GitHub **Security → Report a vulnerability** action is available,
you may use it instead. This project does not promise a response time.

Include the affected commit/version, deployment configuration with secrets
removed, prerequisites, impact, and a minimal reproduction using sample data.
Identify whether the issue concerns API authorization, authored content, plugin
host access, uploaded assets, or deployment boundaries. Avoid testing against
other people's installations.

## Current boundaries

Sessions and CSRF checks protect the administration API, with administrator and
editor roles enforced server-side. This does not make authored content safe to
accept from untrusted users. Raw HTML can emit scripts, script stripping is not
full HTML sanitization, and uploaded SVG is currently served from the same
origin without a general SVG sanitizer. The current CSP does not define a
restrictive `script-src`. Details and operational constraints are in the
[security guide](docs/production-security.md).

Production Core expects TLS termination at a trusted reverse proxy and a private
PostgreSQL connection. Development defaults and local Compose are not public
production configurations. Dependencies, bundled assets, container hardening,
restore behavior, and release artifacts need review as part of the
[release-readiness checklist](docs/alpha-implementation-plan.md).
