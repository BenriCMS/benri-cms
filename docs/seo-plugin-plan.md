# SEO: reconciled design history

Deferred ideas are tracked for a scope decision in
[SEO proposal triage](https://github.com/BenriCMS/benri-cms/issues/18).
See [specifications and issue backlog](specifications.md) for all planned work.

**Status: historical proposal, reconciled against the current source.** This
filename is retained for existing links. The maintenance reference is now the
[current SEO guide](../plugins/seo/README.md). This document summarizes the earlier
proposal; its proposed types and future releases are not implemented APIs.

## What was implemented

- An optional `seo` package with local install/enable/disable/update/uninstall
  state. The manifest declares `document-head` and `public-routes` capabilities
  in metadata; its empty WASM renderer is not the metadata engine.
- Compiled Core `GlobalExtensionProvider` and `ContentMetadataProvider`
  interfaces. `SeoExtension` supplies typed metadata and public routes;
  the bundled blog adapter resolves content metadata and sitemap records.
- Site defaults, page search/social metadata controls, validation and preview,
  canonical URL policy, robots output, sitemap/index/shards, response caching,
  ETags, and invalidation on relevant changes.
- Host-owned rendering of website identity and content/browser titles, which
  also work without SEO. The current [authoring guide](authoring.md) explains
  title precedence; the original `layout.title`-only description is obsolete.

See the [manifest](../plugins/seo/plugin.json),
[Core provider implementation](../core/src/global_extensions.rs),
[settings APIs](../core/src/api.rs), and
[startup registration](../core/src/main.rs). A manifest declaration alone does
not implement/register a new compiled provider or public route.

## Still outside the current contract

The proposed general Schema.org JSON-LD content types, redirects/broken-link
management, search-console services, keyword/readability suggestions,
`hreflang`, media/news-specific sitemap extensions, and SEO import/export are
not established by the current implementation. Sitemap indexes/shards and
pluggable Core content metadata interfaces, originally listed as future work,
already exist.

Cookie Consent remains explicitly integrated in Core rather than migrated into
SEO's provider interface. Do not copy proposed structs or placement contracts
from the old plan into a new plugin. Start with [architecture](ARCHITECTURE.md),
[plugin development](../plugins/README.md), and
[feature development](feature-development.md).
