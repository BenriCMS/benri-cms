# Cookie Consent: reconciled design history

Deferred ideas are tracked for a scope decision in
[advanced consent proposal triage](https://github.com/BenriCMS/benri-cms/issues/19).
See [specifications and issue backlog](specifications.md) for all planned work.

**Status: historical proposal, reconciled against the current source.** This
filename is retained for existing links. Use the
[current Cookie Consent guide](../plugins/cookie-consent/README.md) for behavior,
configuration, builds and testing. This document summarizes the earlier implementation proposal; its
future-tense requirements are not a second runtime contract.

## What the proposal became

| Original idea | Current implementation |
| --- | --- |
| Optional installation and enable/disable state | Local package catalog and settings-backed state in `core/src/api.rs`; no remote package download/build service |
| Global banner | An ordinary WASM UI component plus explicit Core banner/bootstrap integration, not a new `global-ui` WIT world |
| Separate head/body/settings exports | Existing `render(data, context)` export plus host-owned settings/placement logic; these proposed exports were not added |
| Consent choices and revisions | Browser consent cookie plus revisioned administrative settings/integrations and stale-write conflicts |
| Hold optional scripts until consent | Inert categorized scripts, a Core integration registry, and warn/block policy for unclassified plugin scripts |
| Google Consent Mode as later work | GA4 preset and Consent Mode behavior are now implemented; see the current guide for its limits |
| Builder plugin management placeholder | Optional local catalog and dedicated Cookie Consent settings screen are implemented |

Source boundaries are the [manifest](../plugins/cookie-consent/plugin.json),
[banner/runtime](../plugins/cookie-consent/src/lib.rs),
[Core renderer](../core/src/renderer.rs), [settings APIs](../core/src/api.rs),
and [Builder settings](../builder/src/components/screens/CookieConsentSettings.tsx).

## Ideas not established by this implementation

There is no region/geo-selection service, IAB TCF vendor platform, automatic
cookie/script scanner, server-side visitor consent receipt service, or general
legal-compliance guarantee. Category text and third-party integrations remain
site-owner decisions. Revocation can stop future categorized loads and invoke
cleanup hooks; it cannot recall data already sent.

The manifest's `metadata.global` flag alone does not register arbitrary global
host behavior. SEO's typed document metadata/public-route provider is a separate
Core extension path. Use [feature development](feature-development.md),
[plugin development](../plugins/README.md), and [WIT](../wit/README.md) before
extending either system.
