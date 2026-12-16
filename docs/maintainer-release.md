# Maintainer checklist for public source

Reviewed: 2026-12-09. Publication uses a fresh, independent
`BenriCMS/benri-cms` repository with a single-root source baseline. The previous
repository remains a private archive; its history, pull requests, comments,
attachments, and operations records are not imported. This repository is not a
fork of that archive.

Contributors choose reusable code and fixture work from the
[contributor backlog](specifications.md). Repository administration, official
service accounts, production data, legal/commercial decisions, and publication
approval remain maintainer responsibilities. Opening the source does not launch
Cloud or declare the alpha production-ready.

## Before the owner makes the repository public

This is a reusable maintainer checklist. The initial baseline's exact revision,
completed checks, and launch evidence are recorded in the
[contributor index](https://github.com/BenriCMS/benri-cms/issues/1). A blank box in
this template is not a request for volunteer work; use the recorded evidence
and current commit checks for the publication decision.

- [ ] Verify the fresh repository is private and independent: GitHub reports
  `fork: false`, with no parent/source repository relationship. Confirm the
  previous archive remains private.
- [ ] Commit and push only the reviewed source baseline. Verify its single root
  and intended file list; exclude runtime data, uploads, credentials, build
  caches, generated WASM, private audit records, and original Git objects.
- [ ] Review the fresh repository's issues and metadata. The
  [contributor index](https://github.com/BenriCMS/benri-cms/issues/1) lists
  19 scoped tasks/proposals. Check that their source and dependency links refer
  only to this repository and that they contain no private history or customer
  data. Keep owner operations out of contributor recruitment.
- [ ] Scan every fresh published Git ref and review source-distribution
  attribution. Run the pinned Secrets workflow and the offline
  [notice-inventory check](../THIRD_PARTY_NOTICES.md#reproduce-and-verify).
  Record exact revisions, scanner versions, results, and reviewed exceptions.
  Check the fresh object store and refs for excluded historical objects; an
  unauthenticated 404 while the repository is private is not sufficient proof
  that an object was excluded.
- [ ] Require passing hosted checks for the exact final source revision:
  Builder, Documentation, Secrets, Contribution rules, and PostgreSQL 18 and 19. Record workflow links
  and that revision in the [source-preview notes](releases/public-alpha-source.md).
  Earlier runs and checks on another repository are separate evidence.
- [ ] Verify administrator/recovery access, read-only Actions token defaults,
  workflow settings, and the absence of unintended secrets, webhooks, or
  integrations. Do not copy private service credentials into this repository.
- [x] Publish a private reporting address in [SECURITY.md](../SECURITY.md) and
  [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md). The owner confirmed that
  `contact@benricms.com` receives both security and conduct reports. This source
  preparation did not send a test message or enable GitHub private reporting.
- [ ] Review source/license/status messaging, the final file list, and evidence,
  then let the owner manually change repository visibility. Do not publish,
  deploy, or announce an official hosting service as a side effect of this
  preparation.

## Immediately after the manual visibility change

Some GitHub controls depend on public visibility and must be applied and read
back after the owner's manual change.

- [ ] Activate and verify the [main protection policy](../deploy/github-main-protection.json):
  require pull requests, one maintainer approval, all seven CI job checks including
  `contribution-rules`, resolved conversations, and restrictions on force
  pushes/deletion. In repository settings, enable squash merging and disable
  merge commits and rebase merging; GitHub's branch-protection API does not
  control the repository's available merge methods.
- [ ] Set and verify the public-fork workflow approval policy. Keep workflow
  tokens read-only and review external contributions before granting workflow
  execution where approval is required.
- [ ] Optionally enable GitHub private vulnerability reporting and verify its
  availability; retain the working email reporting route.
- [ ] Verify anonymous access to the intended source, contributor issues, and
  documentation links. Confirm excluded historical object/file URLs return 404
  from the fresh repository, and confirm the archive remains private.
- [ ] Record the final visibility/settings readback and publication evidence
  before announcing the public source preview.

## Source and binary release boundaries

[Third-party notices](../THIRD_PARTY_NOTICES.md) preserve incorporated icon/UI
notices and inventory all five tracked dependency lockfiles. The source check
validates lockfile and preserved-notice integrity offline. Binary-distribution
notice gaps remain recorded separately; a source-publication check does not
certify a built image, every platform, or untracked plugin resolutions.

Use the [installation release gate](alpha-implementation-plan.md) for packaged
installation, browser, restore, and rollback acceptance. Production backups,
official mail/DNS/provider configuration, payment accounts, and service sign-off
remain owner work. Public contributors can improve reusable tools using
disposable stacks and generated content.

## Maintaining the backlog

The [contributor index](https://github.com/BenriCMS/benri-cms/issues/1) links nine
bounded code/test tasks, four tasks requiring scope decisions, and six proposals.
Only label a task `help wanted` or `good first issue` when its prerequisites,
scope, and acceptance can be completed in a fork with documented local tools.
Keep proposals visible without presenting them as accepted implementation
commitments.

Keep private operational evidence outside the public source. Record actual
command outcomes and exact source revisions in release evidence; distinguish
local checks, hosted CI, real editor/public behavior, and installation acceptance.
