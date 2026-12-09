# SEO extension

SEO is an optional, site-wide extension for **BenriCMS** (project: BenriCMS).
It adds server-rendered search/social metadata and discovery routes. It is not
a visual page block and is excluded from the normal block palette.

## Implementation boundary

The manifest declares `type: "ui"` with `capabilities.ui: false`, no DB/network/
filesystem/JavaScript permissions, `metadata.optional: true`,
`metadata.global: true`, and the `document-head`/`public-routes` extensions.
Its WASM `render` export intentionally returns an empty string.

The actual implementation is the **Core Rust** `SeoExtension` in
[`core/src/global_extensions.rs`](../../core/src/global_extensions.rs), registered
at startup in [`main.rs`](../../core/src/main.rs). It implements
`GlobalExtensionProvider`; the manifest declarations and installed/enabled state
gate its output. These are host interfaces, not SEO WIT exports. Adding extension
names to another plugin manifest does not create an equivalent provider.

Core serializes typed metadata and validates public URL policy. The bundled
content metadata adapter supplies blog metadata/sitemap entries without a DB
import in the SEO WASM package. A new content type should implement Core's
`ContentMetadataProvider` rather than querying its data from this empty renderer.

## Configuration and behavior

Build/deploy the manifest and `seo.wasm`, then install SEO from **Plugins** and
open **Configure**. Set the public site URL and metadata defaults. Page SEO
controls appear in the page editor when the extension is installed/enabled.
Site Identity remains a separate Core feature: website title, favicon and base
browser-title behavior do not require SEO.

Implemented SEO contributions include description, canonical URL, robots flags,
Open Graph/Twitter metadata, `/robots.txt`, and `/sitemap.xml`. Large sitemaps can
use an index and `/sitemap-*.xml` shards. The route provider claims the two fixed
paths plus the `/sitemap-` prefix; conflicting pages/extensions are rejected at
provider registration. Only eligible published content is included according to
the page/content policy in Core.

Sitemap output needs an enabled sitemap and a valid configured public site URL.
An enabled sitemap without a usable URL returns `503` with a configuration
message; a disabled sitemap returns `404`. The provider supplies response cache
headers and ETags and invalidates its cache after relevant settings/content
changes. URL generation uses configured site policy rather than trusting request
Host headers.

Disabling/uninstalling SEO gates off its metadata and virtual-route output while
preserving settings. These UI actions update installation settings; they do not
remove deployed files or execute WASM lifecycle hooks. Updating the recorded
version does not download/rebuild or replace a cached component. Redeploy a
rebuilt artifact and restart Core when changing package code. Check
[`api.rs`](../../core/src/api.rs) for the actual settings/validation/preview APIs
and [`global_extensions.rs`](../../core/src/global_extensions.rs) for current
metadata and sitemap behavior. The older
[SEO product plan](../../docs/seo-plugin-plan.md) contains historical/future scope
and should not be read as a list of implemented features.

## Build and verification

From the repository root:

```bash
CARGO_TARGET_DIR="$PWD/target/plugins" cargo component build \
  --manifest-path plugins/seo/Cargo.toml --target wasm32-wasip2 --release
cp target/plugins/wasm32-wasip1/release/seo.wasm plugins/seo/seo.wasm
cargo test --manifest-path plugins/seo/Cargo.toml
cargo test --manifest-path core/Cargo.toml
```

Use the repository's `cargo-component` 0.21.1 toolchain. The adapted output is
under `wasm32-wasip1` despite the requested `wasm32-wasip2` target. Core still
expects the deployed artifact for catalog installation even though SEO's visitor
features are host-provided. Generated bindings and WASM follow the ignore rules.

Restart Core with the intended plugin directory and reload Builder. Verify
installation/settings, per-page inheritance, source HTML and the public routes.
With a real configured published page, Chrome and a Node runtime supporting
global `WebSocket`, run:

```bash
SEO_E2E_URL='http://127.0.0.1:8080/your-published-page' npm run test:seo-e2e
```

Set `SEO_E2E_CANONICAL` when the expected canonical differs from that local test
URL, and `CHROME_BIN` when Chrome is elsewhere. The harness inspects source and
browser canonical metadata, Host-header spoofing, robots/sitemap headers and XML.
It requires the running site already to have SEO installed, enabled and configured.
It does not provision that configuration for you. Also test disable/uninstall
and a process restart for lifecycle changes.

For shared contracts and development paths, see
[plugin development](../README.md), [WIT](../../wit/README.md),
[feature development](../../docs/feature-development.md),
[setup](../../docs/development.md), [testing](../../docs/TESTING.md),
[the documentation index](../../docs/README.md), and
[contributing](../../CONTRIBUTING.md).
