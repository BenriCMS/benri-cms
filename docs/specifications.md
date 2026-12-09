# Specifications and contributor backlog

Reviewed: 2026-12-09. The [contributor index](https://github.com/BenriCMS/benri-cms/issues/1)
links 19 scoped issues in this independent repository: nine bounded code/test
tasks, four tasks requiring scope decisions, and six proposals. GitHub issues
own their acceptance criteria, dependencies, and implementation discussion.
[Current status](status.md) describes implemented behavior and known limits.

## Choose a contribution

Start with [Contributing](../CONTRIBUTING.md) and the task's source references.
Work in a fork with documented local tools, isolated disposable resources, and
generated sample content. Contributors do not need production access, customer
data, official provider accounts, payment credentials, or publication authority.
Self-hosted CMS features remain free and independent of managed-hosting accounts.

The `verification` label identifies evidence still needed for behavior that
already exists. A build or an isolated fixture does not establish real
Builder/public-page, packaged-install, restore, or production acceptance.

Bounded tasks have an observable code/test scope. Only tasks with clear setup
and prerequisites receive recruitment labels. A `needs scope` task starts with
a maintainer decision; proposals are design discussions, not approved feature
commitments or release promises. Owner administration, service operations, and
commercial/publication decisions are tracked separately in the
[maintainer checklist](maintainer-release.md).

## Bounded code and fixture tasks

These nine tasks concern reusable behavior and repeatable local verification.

| Issue | Work | Starting guide |
| --- | --- | --- |
| [#2](https://github.com/BenriCMS/benri-cms/issues/2) | Generate invitation and recovery links with the Builder /admin basename | [docs/email-delivery.md](email-delivery.md) |
| [#3](https://github.com/BenriCMS/benri-cms/issues/3) | Report the actual Core executable produced by build.sh | [docs/development.md](development.md) |
| [#4](https://github.com/BenriCMS/benri-cms/issues/4) | Run the packaged CMS as a non-root user and scope local service bindings | [docs/production-security.md](production-security.md) |
| [#5](https://github.com/BenriCMS/benri-cms/issues/5) | Add a repeatable packaged-install acceptance test with generated content | [docs/alpha-implementation-plan.md](alpha-implementation-plan.md) |
| [#6](https://github.com/BenriCMS/benri-cms/issues/6) | Isolate local website Compose projects across state directories | [docs/documentation-sites.md](documentation-sites.md) |
| [#7](https://github.com/BenriCMS/benri-cms/issues/7) | Resolve the duplicated blog text-alignment dropdown TODO | [builder/src/components/ui/README.md](../builder/src/components/ui/README.md) |
| [#8](https://github.com/BenriCMS/benri-cms/issues/8) | Wire optional mail settings into packaged deployments and test local delivery | [docs/email-delivery.md](email-delivery.md) |
| [#9](https://github.com/BenriCMS/benri-cms/issues/9) | Automate database-plus-uploads restore checks in a disposable stack | [docs/postgresql-operations.md](postgresql-operations.md) |
| [#10](https://github.com/BenriCMS/benri-cms/issues/10) | Verify generated documentation in a packaged local website | [docs/documentation-sites.md](documentation-sites.md) |

## Tasks requiring scope decisions

Agree the supported contract and acceptance before implementing these four tasks.

| Issue | Work | Starting guide |
| --- | --- | --- |
| [#11](https://github.com/BenriCMS/benri-cms/issues/11) | Define the database-password URL and retained-volume configuration contract | [docs/postgresql.md](postgresql.md) |
| [#12](https://github.com/BenriCMS/benri-cms/issues/12) | Agree bounded retention and uploaded-font cleanup policies | [docs/audit-logging.md](audit-logging.md) |
| [#13](https://github.com/BenriCMS/benri-cms/issues/13) | Define supported legacy Slider handling and complete sample-content acceptance | [docs/slider-element-spec.md](slider-element-spec.md) |
| [#14](https://github.com/BenriCMS/benri-cms/issues/14) | Design portable content and media export for self-hosted migration | [docs/benri-launch-plan.md](benri-launch-plan.md) |

## Proposals

Discuss these six ideas before creating implementation commitments.

| Issue | Work | Starting guide |
| --- | --- | --- |
| [#15](https://github.com/BenriCMS/benri-cms/issues/15) | Design browser isolation for untrusted authored previews | [docs/production-security.md](production-security.md) |
| [#16](https://github.com/BenriCMS/benri-cms/issues/16) | Design page drafts, publishing, and version recovery | [docs/status.md](status.md) |
| [#17](https://github.com/BenriCMS/benri-cms/issues/17) | Decide the remote plugin registry and lifecycle contract | [docs/status.md](status.md) |
| [#18](https://github.com/BenriCMS/benri-cms/issues/18) | Triage deferred SEO extensions as separate proposals | [docs/seo-plugin-plan.md](seo-plugin-plan.md) |
| [#19](https://github.com/BenriCMS/benri-cms/issues/19) | Triage advanced consent features as separate proposals | [docs/cookie-plugin-plan.md](cookie-plugin-plan.md) |
| [#20](https://github.com/BenriCMS/benri-cms/issues/20) | Evaluate responsive slide counts and vertical Slider orientation | [docs/slider-element-spec.md](slider-element-spec.md) |

## Keep the index useful

Search existing issues before starting or adding work. Coordinate in the scoped
issue and keep each change focused. Use generated fixtures for account,
retention, migration, backup, and recovery checks; private historical data or
artifacts are not prerequisites for a contribution.

Record exact revisions, commands, environments, and actual results in the issue
or implementing pull request. Keep blocked/skipped acceptance explicit and
update canonical guides when behavior changes. Historical design documents are
context, not evidence that a feature is missing or that acceptance has passed.

Keep this index and the contributor index aligned when issues are split or
resolved. Add `help wanted` or `good first issue` only after scope, prerequisites,
and verification are ready. Keep recruitment labels off policy decisions and
unapproved proposals. Completion needs implementation evidence or an explicit
maintainer scope decision; moving responsibility does not complete the work.

## Website internationalization plugin — deferred from launch

Website language versions are outside the launch scope. Define them as an
optional plugin in a separate PR, rather than core page settings. That PR should
cover linked author-managed translations, routing and missing-version behavior,
an addable navigation language switcher, alternate-language metadata, and a
compatibility plan for previously saved experimental metadata. Include actual
Builder save/reopen and published-page acceptance across supported languages.
Builder interface localization and bilingual documentation are independent.
