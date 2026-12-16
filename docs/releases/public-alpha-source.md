# Public source preview

Status: independent source baseline prepared for review. The repository remains
private until the owner manually makes it public. This document does not create
a tag, publish a release, change visibility, deploy a website, or launch hosting.
Follow the [maintainer checklist](../maintainer-release.md).

BenriCMS is an alpha visual CMS with Rust, React, PostgreSQL, and WebAssembly
extensions. All self-hosted CMS features are free. Paid managed hosting is a
separate future service; this source preview does not open paid signup or make
a production-support promise.

## Independent source baseline

This repository begins with a fresh single-root source history and is independent
of the previous private archive. Historical Git objects, pull requests,
attachments, runtime uploads, build caches, and operations records are outside
this baseline. Existing package names, environment variables, cookies, storage
keys, component identifiers, and authored-content contracts are preserved.

The source includes:

- Contributor setup, contribution/commit conventions, English and Polish guides,
  issue/PR templates, community standards, and a private reporting address:
  [contact@benricms.com](mailto:contact@benricms.com).
- Canonical `BenriCMS/benri-cms` source links and BenriCMS display branding.
- A [contributor backlog](../specifications.md) with nine bounded tasks, four
  tasks requiring scope decisions, and six proposals. Owner administration,
  publication, and commercial operations are tracked separately.
- Read-only CI workflows for contribution rules, Builder, documentation, PostgreSQL, and a pinned,
  checksum-verified Gitleaks scanner.
- [Dependency and artwork attribution](../../THIRD_PARTY_NOTICES.md), exact
  lockfile inventory, and preserved upstream notice texts. Generated WASM files
  are built from source.
- Environment/cache ignore rules and exclusion of local credentials from Docker
  build context.

## Environments and verification evidence

Source development targets Linux, Rust 1.88.0, Node.js 22+, and PostgreSQL 18 or 19.
Documentation tooling supports Python 3.10+; the attribution inventory
uses Python 3.12. See [testing](../TESTING.md) for exact commands and workflow
coverage.

Hosted CI evidence must identify the exact revision in this repository and links
to its Builder, Documentation, Secrets, Contribution rules, and the PostgreSQL 18 and 19 results.
Record those results only after the runs complete successfully. Checks from a
different history or repository do not certify this baseline, and later edits
require their own relevant checks.

Default Core tests skip opt-in PostgreSQL and external-component acceptance
tests. Builder unit tests/builds do not establish browser acceptance. Local
checks, fixture interaction, real Builder/public behavior, clean Docker startup,
and restore/rollback acceptance are separate evidence.

## Alpha limits

APIs, saved-data formats, and installation workflows may change incompatibly.
Saving a page updates the live site; generic page drafts, version history, and
rollback UI are not available. Back up PostgreSQL and uploads together before
updates. Existing operational/security limits are listed in
[current status](../status.md), including trusted-author HTML/SVG, account-link
routing, and container hardening.

The source preview is licensed under [GPL-3.0-only](../../LICENSE). A future
binary/container release additionally needs its actual dependency resolution,
corresponding source, and remaining binary-notice gaps reviewed; this source
inventory does not certify every future artifact or platform.

Product-site screenshots, external demo addresses, DNS, production hosting, and
Cloud billing are outside the source-publication decision. Do not announce a
working public hosting service from local prototype templates.
