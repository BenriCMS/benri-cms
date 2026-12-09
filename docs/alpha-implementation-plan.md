# Release-readiness checklist

Scoped work and acceptance evidence are tracked in
[specifications and issue backlog](specifications.md). The public-alpha source
release and later managed-hosting service are separate tracks; this checklist
does not make every Cloud feature a requirement for publishing the source.

**Status: open acceptance work, not a release certification.** This filename
retains links from the original private-alpha work queue. The list below is
reconciled with current source; completing documentation does not mark its
runtime/security requirements as done. See [status](status.md) and
[self-hosting](self-hosted-alpha.md).

## Existing functionality to preserve

The system already has PostgreSQL migrations, first-administrator setup,
sessions/CSRF/roles, account recovery/invitations, audit events, native blocks,
WASM components, optional local extensions, and source/image deployment scripts.
Those are not future features. Backups and SMTP have documented operational
recipes; a recipe is not evidence that a clean installation/restore passed.

## Before calling a public installation ready

| Work | Current evidence / acceptance still needed |
| --- | --- |
| Content-author trust boundary | Raw HTML/scripts and same-origin unsanitized SVG remain available to trusted authors; CSP lacks restrictive `script-src`. Define/enforce a stronger untrusted-author boundary if required, with direct API and actual browser checks. See [security](production-security.md). |
| Account link routing | Generated invitation/recovery links from a domain-root public URL omit Builder's `/admin` basename. The [operator workaround](email-delivery.md#current-account-link-path-limitation) documents present behavior; fix and test mailed/host-generated links before presenting seamless recovery. |
| Configuration wiring | Production Compose passes required transport/DB settings, but optional SMTP settings need explicit environment overrides. Validate actual setup, sign-in, invitation, recovery and mail delivery on the packaged image. |
| Database secret contract | Production Compose interpolates the password into `DATABASE_URL`; guides use hexadecimal secrets to avoid reserved URL characters. Either retain/document that contract or implement/test correct encoding. Reusing an existing volume must retain its original password. |
| Runtime hardening | Local Compose publishes plain HTTP on all host interfaces; the runtime Docker stage has no dedicated `USER`. Validate loopback/local isolation, non-root persistent uploads and version-pinned release images before claiming these protections. |
| Build artifact contract | `build.sh`'s printed Core path disagrees with its inherited shared target directory. The [build guide](development.md#build-the-complete-application) documents the actual output; repair/verify the script in a separate code change. |
| Packaged clean-install gate | Current PostgreSQL and documentation workflows do not build/boot the full Docker release stack. Test first setup, login, page save, media, optional components, process/container restart and persistence from a clean source snapshot. |
| Restore and rollback gate | Back up PostgreSQL and uploads consistently, restore into a fresh isolated Compose project, and verify accounts, layouts, images and plugin records. Rehearse rollback with the prior image/source and matching data snapshot. |
| Retention/storage consistency | Session cleanup exists; expired invitations/recovery/login-attempt/audit retention and uploaded-font cleanup need explicit policy and bounded maintenance. Confirm behavior under settings/file-write failure. |
| Release provenance | Source attribution and a verified private reporting address are recorded in [third-party notices](../THIRD_PARTY_NOTICES.md) and [SECURITY.md](../SECURITY.md). Resolve notice gaps for the actual built distribution, document tested environments/failures, tag only reviewed source, and publish checksums for artifacts actually produced. Source-publication execution remains in the [maintainer checklist](maintainer-release.md). |

## Evidence required for sign-off

Record the commit/image checksum, toolchain and PostgreSQL versions, actual
commands, and results. Cover the real Builder and saved public pages at desktop
and mobile widths, keyboard interaction, EN/PL administration, HTTPS cookies,
role/CSRF denial paths, and recovery links. Separate isolated fixtures from live
acceptance and local checks from hosted CI.

Use a disposable installation and generated content. Do not run destructive
contract/restore tests on a production database. Track discovered defects in
scoped issues/PRs; update [status](status.md), deployment guides and release notes
when a limitation is actually fixed and verified. Do not mark the checklist
complete on the strength of a code audit, a running container, or unit tests.
