# Cookie Consent plugin

This optional plugin renders one consent banner on every public page after it is installed from the BenriCMS Plugins screen. Its settings are available through the Configure action.

Consent is stored in a first-party browser cookie. The value contains schema version `1`, the configured consent version, an update timestamp, and the category decisions. The default cookie is host-only, uses path `/`, `SameSite=Lax`, expires after 180 days, and receives the `Secure` attribute automatically on HTTPS. Changing the configured consent version invalidates older choices and displays the banner again.

Administrative settings carry a revision number. Updates use an atomic compare-and-set operation; a stale editor receives HTTP `409 Conflict` and must reload instead of overwriting newer changes. The builder also marks unsaved changes and confirms before link navigation or closing/reloading the browser tab.

If JavaScript is unavailable, the plugin shows a policy notice and link while optional scripts remain inert. Closing the preferences dialog never records consent. When closing is disabled, the close button, backdrop-close action, and Escape shortcut are all disabled.

Stored timestamps are checked independently of the browser cookie lifetime. Invalid timestamps, timestamps more than five minutes in the future, and choices older than the configured expiry are rejected.

## Gate an optional script

Scripts that require consent must be inert until the plugin activates them. Use `type="text/plain"` and assign one supported category:

```html
<script type="text/plain" data-consent-category="analytics" src="https://example.com/analytics.js"></script>
```

Supported categories are `analytics`, `marketing`, and `preferences`. Necessary scripts should remain normal scripts. Raw executable third-party scripts are not automatically blocked; integrations must use this contract.

The **Unclassified script policy** can remain at `Warn only` for compatibility or be changed to `Block unclassified scripts` for strict enforcement. Strict mode removes executable plugin scripts that do not declare `data-consent-category`; test interactive site functionality before enabling it.

Site administrators can register these external scripts without editing HTML in **Plugins → Cookie Consent → Consent-aware integrations**. Each integration has a stable identifier, label, category, head/body-end placement, HTTPS or site-relative script URL, enabled state, and an optional global cleanup function called when consent is revoked.

Necessary integrations execute normally after the early consent bootstrap. Analytics, Marketing, and Preferences integrations are emitted as inert scripts and activated only after their category is granted. Integration settings use their own revision number; stale saves return HTTP `409 Conflict`. Existing installations that stored the earlier plain integration array are migrated transparently when next saved.

### Google Analytics 4

Use **Add Google Analytics 4** and enter the `G-...` Measurement ID. The preset validates the identifier, loads `gtag.js` only after Analytics consent, and initializes Google Consent Mode v2 with all storage and advertising signals denied before a visitor makes a choice.

Analytics consent grants `analytics_storage`. Marketing consent controls `ad_storage`, `ad_user_data`, and `ad_personalization`. Rejecting or withdrawing Analytics consent sends a denied update, removes managed GA scripts, and expires readable `_ga*`, `_gid`, and `_gat` first-party cookies. Consent Mode cannot recall events that were already transmitted before consent was withdrawn.

Browser integrations can also use:

```js
window.cmsConsent.has('analytics');
window.cmsConsent.get();
window.cmsConsent.open();
window.addEventListener('cms:consent-ready', (event) => {});
window.addEventListener('cms:consent-changed', (event) => {});
```

Add `data-cms-cookie-settings` to any link or button that should reopen preferences:

```html
<a href="/cookie-policy" data-cms-cookie-settings>Cookie settings</a>
```

Disabling or uninstalling the plugin removes its visitor runtime but retains settings for a future reinstall. Consent revocation prevents future categorized loads and invokes a configured cleanup hook where available; it cannot recall data that an integration already transmitted.

This plugin is a consent-management tool, not a guarantee of legal compliance. Site owners remain responsible for reviewing copy, categories, retention, integrations, and regional requirements.

## Development boundary

Cookie Consent remains a WASM UI component with `capabilities.js: true`; it is
not one of the native basic blocks. `metadata.optional` and `metadata.global`
expose its installation controls and exclude it from the normal page palette.
Those flags do not automatically render any plugin globally: Core has explicit
Cookie Consent integration for banner injection, settings, early consent
bootstrap, consent-aware integrations and output policy. The visitor banner and
browser consent runtime are implemented in `src/lib.rs`; shared host behavior
lives in `core/src/renderer.rs` and settings/API validation in `core/src/api.rs`.
The dedicated settings screen is in Builder.

Unlike SEO, this manifest does not declare `document-head` or `public-routes`
and does not implement a Core `GlobalExtensionProvider`. WIT provides its
`render` export; it does not expose a generic banner-registration or settings
route API. Preserve these distinctions when creating another site-wide plugin.

Installing/updating in the UI manages settings and recorded versions. It does
not fetch packages, compile WASM, run `on-init` or delete persisted configuration.
Deploy the manifest/artifact first. Restart Core after rebuilding to replace the
cached component. Native basic blocks, including Raw HTML and Button, pass
through the same script/consent output stage as external renderers.

## Build

From the repository root, with `cargo-component` 0.21.1 installed:

```bash
CARGO_TARGET_DIR="$PWD/target/plugins" cargo component build \
  --manifest-path plugins/cookie-consent/Cargo.toml --target wasm32-wasip2 --release
cp target/plugins/wasm32-wasip1/release/cookie_consent.wasm \
  plugins/cookie-consent/cookie_consent.wasm
cargo test --manifest-path plugins/cookie-consent/Cargo.toml
```

The adapted output is under `wasm32-wasip1` despite the requested
`wasm32-wasip2` target. Build once before native tests to generate bindings.
The repository `build.sh` also builds and copies the component. Generated
bindings, plugin lockfiles, targets and this WASM artifact follow repository
ignore rules. Restart Core with the rebuilt `CMS_PLUGINS_DIR` and reload Builder
before checking runtime behavior.

## Browser tests

With Core serving a published page, Cookie Consent installed/enabled, and the banner configured on `http://127.0.0.1:8080/`, run:

```sh
npm --prefix builder run test:cookie-e2e
```

The dependency-free harness launches local headless Chrome and verifies first-visit display, pre-consent script blocking, accept/reject choices, cookie persistence, malformed/expired/version-mismatched reprompting, the public reopen API, granular category saving, focus restoration, Escape behavior, mobile full-width actions, and the no-JavaScript fallback. Set `COOKIE_E2E_URL` or `CHROME_BIN` when the site URL or Chrome binary differs.


The browser harness needs Chrome and a Node runtime with global `WebSocket`.
It operates on an already configured site and does not establish authenticated
Builder settings behavior. For host installation/settings persistence coverage,
see `scripts/test-cookie-consent.py` and the PostgreSQL CI workflow; use an
isolated test database/site because the lifecycle harness creates and modifies
test configuration. Also exercise the actual settings screen, save conflict
handling, disable/re-enable, uninstall/reinstall and Core restart when changing
those paths.

Development references: [plugin guide](../README.md),
[WIT contract](../../wit/README.md),
[feature development](../../docs/feature-development.md),
[setup](../../docs/development.md), [testing](../../docs/TESTING.md),
[documentation index](../../docs/README.md), and
[contributing](../../CONTRIBUTING.md).

When theme inheritance is disabled, Accept and Save labels automatically use
black or white text for contrast against the configured primary button color.
This also keeps light site palettes readable after Apply or Reset.

Policy links keep the primary color when it contrasts with the banner background
at 4.5:1 or better; otherwise they use black or white text for readability.

With theme inheritance enabled, the browser checks the rendered primary and banner
colors and maintains readable policy-link and primary-button text as appearance
or theme styles change. This necessary UI code does not grant optional consent.

Consent policy links and primary buttons disable inherited theme transitions so
contrast corrections take effect immediately, including during appearance changes.
