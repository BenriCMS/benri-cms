# Slider implementation reference

Follow-up work: [live acceptance and legacy content](https://github.com/BenriCMS/benri-cms/issues/13)
and [responsive counts/vertical orientation design](https://github.com/BenriCMS/benri-cms/issues/20).
See [specifications and issue backlog](specifications.md) for the full work queue.

**Status: current source-backed behavior, not a completed manual sign-off.**
The stable component ID is `slider`; it remains an external WASM UI component.
This replaces the earlier draft/checklist at the same path. It corrects the old
"one dot per child" claim for multi-visible slides and avoids presenting checked
boxes as proof that the current Builder/public system was exercised.

## Source map

| Concern | Source |
| --- | --- |
| Schema/defaults and UI definition | [plugin.json](../plugins/slider/plugin.json) |
| Markup, sizing, controller and Rust tests | [Rust renderer](../plugins/slider/src/lib.rs) |
| Default theme and nested image/caption styling | [slider.css](../themes/default/plugin_styles/slider.css) |
| General/Slides/Elements settings | [SliderSettingsEditor](../builder/src/components/editor/pageEditor/editors/SliderSettingsEditor.tsx) |
| Canvas dimensions/presets | [sliderLayout.ts](../builder/src/components/editor/pageEditor/sliderLayout.ts) |
| Saved-data migration and tree moves | [layoutTree.ts](../builder/src/components/editor/pageEditor/layoutTree.ts) |
| Breadcrumb/selection actions | [sliderInteractions.ts](../builder/src/components/editor/pageEditor/sliderInteractions.ts) |
| Isolated browser journey | [slider-browser-e2e.mjs](../builder/scripts/slider-browser-e2e.mjs) |

## Content and editor model

Each direct child of the Slider is a slide. A child can be a supported block or
layout container. Core renders children into `_cell_html`; the Slider consumes
that list, rather than maintaining an independent text/image/card record model.
Add content by dragging an element into the Slider. Selection/reorder/delete use
the layout tree and the component's Elements list. Text slides use Text Block.

Settings have General, Slides and Elements views. General owns outer spacing,
navigation, playback and animation; Slides owns shared sizing/surface settings;
Elements exposes nested content. Child navigation uses Slider / Slide / Element
breadcrumbs. Editing borders belong to the editor and should remain independent
of authored corner radius.

Legacy `slides` content is not rendered as a second slide model. The Builder
migration removes that field without converting its content. Do not rely on it
for preserving old text slides; convert content explicitly before using the
current model if necessary.

## Sizing and controls

| Field | Implemented range/default/behavior |
| --- | --- |
| `preset` | Classic, Cards, Filmstrip, Custom; default Classic |
| `height` | 160–800px, default 450px |
| `slides_visible` | 1–6, default 1; directly configurable for Custom |
| Preset counts | Classic 1, Filmstrip 2, Cards 3; renderer caps the effective count at the number of children (minimum 1 for an empty list) |
| `gap` | Theme spacing token, default `md`; included in slide-width calculation |
| `border_radius` | 0–64px, default 16px |
| `seamless` | Default false; removes slide surface treatment |
| Outer spacing | Separate `padding_horizontal`, `padding_top`, `padding_bottom`; default `sm` |
| `show_arrows`, `show_dots` | Both default true; no controls are emitted when every child fits in one viewport |
| Arrow presentation | Bordered/plain, arrow/chevron, over/beside, 12–36px icon and 1–4 stroke thickness |
| `autoplay` | Default false |
| `autoplay_interval` | 2–15 seconds, default 5 |
| `loop` | Default true; otherwise arrows disable at the start/end |
| `pause_on_hover` | Default true; pauses on pointer hover and focus within the Slider |

For `N` children and effective visible count `V`, there are `N - V + 1` valid
starting positions when `N > V`. Controls/dots use those positions, not one dot
per child when multiple children are visible. Arrows move by one starting
position. When `N <= V`, there is no navigable empty space and no controls.

Slide width subtracts the `V - 1` gaps before dividing available width by `V`.
The configured count is not automatically reduced by mobile breakpoints, though
it is capped by actual child count. Nested images use cover cropping within the
slide surface; caption CSS reserves space and allows long captions to scroll.
Theme CSS styles the authored image radius separately from editor outlines.

## Animation, accessibility and fallback

`animation_css` is a declaration list applied to every slide. The renderer
allows animation/transition/transform/opacity/filter-related declarations and
rejects unrelated/unsafe declarations; it is not a general stylesheet editor.
`animate`, `animation_style` and `custom_animation_css` instead control
scroll-triggered section animation. Custom section CSS uses `&` as the root and
is scoped through shared rendering helpers. These are separate controls.

The controller supports buttons, dots, left/right arrow keys, loop behavior,
manual scroll synchronization and autoplay restart after manual navigation.
Reduced-motion preference suppresses animated scrolling/autoplay. Hover/focus
pause follows its setting. Markup labels the carousel and numbered slide groups;
arrows/dots have accessible names and current/disabled state. Verify keyboard
behavior with interactive children as part of live acceptance, not only markup.

Without JavaScript the viewport stays manually scrollable and content remains
visible. Theme CSS hides controls until the controller marks the component
ready. The theme includes reduced-motion and focus-within styles. Script delivery
also depends on `capabilities.js` and active consent policy; strict unclassified
script blocking can remove the controller, so verify that configuration.

## Backward-compatible values

The Builder's `SLIDER_DATA_VERSION` is currently `1`. Its migration normalizes
legacy padding to independent spacing fields, clamps numeric ranges, maps
Showcase to Classic, removes the old `padding`/`slides` fields, and records
`_slider_data_version`. Already-versioned data bypasses that migration.

The Rust renderer independently accepts legacy named heights: compact 288,
medium 450, large 608, viewport 720. It accepts legacy radius tokens and uses
old numeric padding as a fallback for missing independent spacing. This
compatibility is not a general database migration for arbitrary historical
layout formats. Missing data and invalid enum values use renderer defaults.

## Verification

Build/copy the component before running native tests in a clean checkout:

```bash
CARGO_TARGET_DIR="$PWD/target/plugins" cargo component build \
  --manifest-path plugins/slider/Cargo.toml --target wasm32-wasip2 --release
cp target/plugins/wasm32-wasip1/release/slider.wasm plugins/slider/slider.wasm
cargo test --manifest-path plugins/slider/Cargo.toml
npm run test:builder
npm --prefix builder run build
npm --prefix builder run test:slider-e2e
```

Slider's WASM artifact is generated from source and ignored by Git. Rebuild and
copy it to the manifest-declared runtime path before checking the running site.
The browser script needs the browser/runtime described in [testing](TESTING.md).
Its isolated fixture covers supplied data, not a configured live Builder.

For actual acceptance, restart Core with the rebuilt artifact, reload Builder,
then record results for:

1. Add nested Image, Text, Card, Row and Column elements; select/reorder/delete
   through canvas/tree/Elements and verify breadcrumbs.
2. Save/reload; confirm order and every changed setting persists.
3. Test one/fewer/more children than the configured visible count, nonzero gaps,
   independent arrows/dots, endpoints/loop and all presets.
4. Check outer spacing, fixed height, crop, image/surface radius, captions and
   focus outlines at desktop/mobile widths.
5. Test keyboard interaction, autoplay, focus/hover pause, reduced motion and
   no-JavaScript behavior, including the site's actual consent policy.
6. Compare the saved public page against the editor and full preview.

Report passed, failed, skipped and blocked checks separately. Vertical
orientation remains a separate future design, not an implemented setting.
