# Built-in visual blocks

The project and application are called **BenriCMS**.
Use this guide for basic components that ship with every installation. For
independently packaged functionality, see [WASM plugins](../plugins/README.md).
See also [development setup](development.md), [feature development](feature-development.md),
[testing](TESTING.md), [the documentation index](README.md), and
[contributing](../CONTRIBUTING.md).

The [plugin UI guidelines](plugin-ui-guidelines.md) also apply to built-in
components: the renderer backend does not change the expected editing workflow.

## Existing blocks and source map

Raw HTML (`raw-html`), Button (`button`), Text Block (`text-block`), Separator
(`separator`), Badge (`badge`) and Image (`image-block`) compile directly into
Core. Headings remain rich text inside Text Block, or fields inside larger
components. There is no separate Headline package.

| Concern | Source |
| --- | --- |
| Native renderer per block | `core/src/blocks/<name>.rs` |
| Embedded editor definition | `core/src/blocks/definitions/<id>.json` |
| Definition list, ID reservation and renderer dispatch | `core/src/blocks/mod.rs` |
| Native/WASM catalog and loading | `core/src/plugin.rs` |
| Shared output policy, nested layout and preview wrappers | `core/src/renderer.rs` |
| Native rendering with empty plugin directory | `core/src/builtin_tests.rs` |
| Theme CSS | `themes/default/plugin_styles/<id>.css` |
| Palette grouping and small palette previews | `builder/src/components/editor/BlockPalette.tsx` |
| Settings and canvas integration | `PageEditor.tsx`, `LayoutCanvas.tsx`, `pageEditor/` |
| Shared rendering utilities | `crates/render-utils` (`cms-plugin-utils`) |

Built-ins have no separate Cargo package, WIT bindings, WASM build, installation
step or runtime file dependency. Editing a renderer **or its embedded JSON
definition** requires rebuilding and restarting Core.

## Catalog and rendering contract

The existing plugin API is the combined component catalog for Builder. Entries
expose `runtime: "builtin"` or `runtime: "wasm"`; rendering backend is independent
of the UI/DB/lifecycle plugin classification. Built-ins are always available and
nonoptional. External manifests cannot claim a reserved built-in ID. Optional
extensions retain their install/version behavior; only WASM entries require an
artifact on disk.

`Renderer::render_block` dispatches built-ins to Rust functions. External
components retain Wasmtime loading, preinstantiation and capability-limited DB
access. Both paths converge before script capability handling, consent policy
and preview wrappers. Do not return built-in HTML early from the shared renderer
or bypass those policies. Built-ins never enter WASM compilation/instance caches.

The general native dispatch receives a parsed `serde_json::Value` and
`PluginContext`; current simple renderers only need the data. A renderer should
handle old/missing values deliberately and escape text/attributes using the
shared helpers. Its definition is editor metadata, not proof that all incoming
JSON or embedded HTML is valid. `capabilities.js` is script-tag handling, not a
complete HTML sanitizer.

## Add a built-in block

This example adds a simple Notice block. All commands are from the repository
root. Use a unique stable ID; do not rename a saved ID to change its display name.
The Notice examples here and in the WASM guide are alternative implementations.
Do not register both as `notice` in one checkout; use another ID if trying both.

### 1. Add the renderer and embedded definition

Create `core/src/blocks/notice.rs`:

```rust
use cms_plugin_utils::escape_html;
use serde::Deserialize;
use serde_json::Value;

#[derive(Default, Deserialize)]
#[serde(default)]
struct NoticeData {
    message: String,
}

pub(super) fn render(data: Value) -> String {
    let notice: NoticeData = serde_json::from_value(data).unwrap_or_default();
    format!(r#"<aside class="notice">{}</aside>"#, escape_html(&notice.message))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_author_text() {
        let html = render(serde_json::json!({"message": "<b>Message</b>"}));
        assert_eq!(html, "<aside class=\"notice\">&lt;b&gt;Message&lt;/b&gt;</aside>");
    }
}
```

Create `core/src/blocks/definitions/notice.json`:

```json
{
  "id": "notice",
  "name": "Notice",
  "version": "1.0.0",
  "type": "ui",
  "capabilities": {
    "ui": true,
    "db": [],
    "http": false,
    "fs": false,
    "js": false
  },
  "dependencies": { "plugins": [] },
  "metadata": {
    "description": "A short highlighted message",
    "icon": "ⓘ",
    "ui-category": "Content"
  },
  "schema": {
    "type": "object",
    "properties": {
      "message": { "type": "string", "default": "A useful message" }
    }
  },
  "ui_config": {
    "order": ["message"],
    "fields": { "message": { "label": "Message" } }
  }
}
```

Do not add `wasm`, an optional install requirement, or a duplicate manifest under
`plugins/`. The internal definition is embedded into the Core binary.

### 2. Register all native paths

Update **each** relevant registration in `core/src/blocks/mod.rs`:

1. Declare `mod notice;`.
2. Add `include_str!("definitions/notice.json")` to `definitions()`.
3. Add `"notice"` to `contains()`; this reserves the ID against external manifests.
4. Add `"notice" => notice::render(data)` to `render()`.

These are currently separate explicit lists; adding only the definition will
not create dispatch or reserve an ID. Update the count assertion in the
embedded-definition test and the registry count assertions in
`core/src/plugin.rs::backend_tests` when extending the set. Extend
`core/src/builtin_tests.rs` to exercise the block through the shared renderer,
including preview/published output and an empty external plugin directory.

A block requiring context may accept it from the central dispatch; there is no
need for JSON serialization and WIT conversion. Keep each block in its own
module rather than expanding `renderer.rs` with its HTML implementation.

### 3. Add styles and editor behavior

Create `themes/default/plugin_styles/notice.css` with styles scoped to `.notice`.
The theme loader discovers this path by ID; custom themes can supply the same
style entry. Reuse shared theme colors, spacing and font variables.

The schema is enough for a basic `DynamicForm` settings editor. Builder takes
initial defaults from the definition, while the renderer must handle older data.
For palette grouping, add the ID to `PLUGIN_CATEGORIES` in
`builder/src/components/editor/BlockPalette.tsx`; unknown IDs fall into Advanced.
`metadata.ui-category` alone does not set that grouping. Add a description and
palette preview if useful, plus English/Polish translations in the appropriate
locale maps. Follow [feature development](feature-development.md) for the full
UI path.

A custom settings editor, direct canvas editing, selection outlines, element
breadcrumbs or nested blocks require explicit Builder support. Preserve
selectors consumed by those behaviors: existing examples include
`data-button-element-key="label"`, `.button__text`, and
`data-text-block-editable="content"`.

Core renders a block's children and injects their HTML as `_cell_html`, but
the block renderer must explicitly consume it. Builder's ability to create,
select and move those children is component-specific. Adding another
container-like block requires checking renderer output, layout tree utilities,
drag/drop and editor interactions together.

### 4. Rebuild and verify

```bash
cargo test --manifest-path core/Cargo.toml blocks::
cargo test --manifest-path core/Cargo.toml builtin_tests::
cargo test --manifest-path crates/render-utils/Cargo.toml
npm run test:builder
npm --prefix builder run build
cargo build --manifest-path core/Cargo.toml
```

Restart Core (`npm run core` from the repository root) and reload Builder. Check
that `/api/plugins` returns the new block with `runtime: "builtin"`, then verify
palette insertion, settings changes, preview, save/reload and published output
at desktop/mobile widths. A no-WASM assertion belongs in automated tests; live
verification should use the actual editor and saved page configuration. Record
any unavailable service/browser/login that prevents it.

The core suite currently compares 35 outputs captured from the previous
renderer bodies and exercises native rendering without external artifacts,
nested layouts, themes, capabilities/consent and continued WASM rendering.
The image browser fixture uses `core/examples/render_image_fixture.rs` and the
production image module. See [testing](TESTING.md) for the rest of the checks.
These fixtures supplement actual editor/site verification.

## Change or migrate an existing component

Keep existing `plugin` IDs, data fields, defaults, schemas, UI configuration, CSS
classes and inline-editing attributes compatible. A display-name change does
not require a content migration. Theme styles continue to use
`themes/<theme>/plugin_styles/<id>.css`, including Builder's Shadow DOM; retain
this compatibility path for custom themes.

For a WASM-to-native migration, capture representative renderer outputs before
moving code, move the definition without `wasm`, implement native dispatch and
update the registrations above. Run parity fixtures and shared-renderer tests.
Remove the old package/WIT/artifact and update all fixture/build/documentation
references. Do not leave an external manifest with the now-reserved ID.

Existing migrated blocks need no saved-page or database migration. Installation
settings and technical package/service/environment/cookie identifiers retain
their names. Shared helpers are available to both backends from
`crates/render-utils`; native Core uses `../crates/render-utils` and plugin
packages use `../../crates/render-utils` as their Cargo dependency path.

Existing build loops visit only remaining `plugins/*/plugin.json` manifests.
Docker copies the shared helper crate into both Rust build stages. A new native
block therefore adds no per-block Cargo package, component compiler job, or
runtime artifact copying step.

Larger components and data/global extensions remain external components or host
providers. Counter, Steps and Content Grid can be considered for later migration
with explicit coverage for their behavior and nested children; they are not
already built-ins merely because their names appear in layout code.
