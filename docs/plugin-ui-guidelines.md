# Plugin UI guidelines

Use this guide when adding or changing a visual component in BenriCMS. It defines
how contributors should build the editor experience, regardless of whether the
renderer is a built-in block or a WASM plugin. Read it alongside
[plugin development](../plugins/README.md), [built-in blocks](builtin-blocks.md),
and the [shared Builder controls](../builder/src/components/ui/README.md).

These are requirements for new UI and the parts of existing UI changed by a
contribution. Existing components may have gaps; their presence is not permission
to repeat an inconsistent pattern. Keep unrelated legacy changes out of a focused
PR. Nonvisual plugins and site-wide settings should use their existing settings
flows; they do not need an empty Elements tab.

## Start with the editing flow

A person should be able to select a component, find its overall settings, open
one of its visible elements, change its content or position, save, and reopen it
without learning a different sidebar for each plugin.

For components with separately editable parts, use the shared two-tab structure:

| View | General | Elements |
| --- | --- | --- |
| Whole component | Layout, columns, spacing, background, borders, responsive behavior and component-wide settings | Visible parts and repeated items, such as a badge, heading, image, button or card |
| Selected card, slide or other repeated item | That item's appearance and behavior | Its own visible parts, in their saved render order |
| Selected element | General returns to its owning component or item | Elements returns to that owner's element list; the element editor contains its content and relevant styles |

Section title/description fields may remain in General when the component does
not support selecting them as separate elements. When a field is independently
selectable in the canvas, provide a corresponding element editor. Do not duplicate
its controls across several sidebar screens.

Use **General** and **Elements** as the default labels. An established contextual
label such as **Grid** or **Card** may identify the General view, as Feature Grid
already does. Keep the same navigation model; do not introduce a separate menu of
Options, Content and Design screens to reach ordinary settings or reordering.
A simple component with one content field can use the schema-driven form without
inventing an element tree or a custom React editor.

### Navigation and selection

- Keep both tabs available while editing an element. Elements must return to the
  list for the current card or component, without losing that selection.
- Show a clickable breadcrumb for the hierarchy, for example
  `Comparison Table / Self-hosted / Highlight badge`. Each ancestor returns to
  that context. A card breadcrumb must not unexpectedly return to the whole list
  of options.
- Put the list directly under Elements. Do not wrap the selected card in another
  accordion just to reveal its element list.
- Do not repeat “General” or “Elements” as headings below their tabs. Specific
  headings such as “Button” can identify an element being edited.
- Keep canvas and sidebar selection connected. Selecting a card opens that card;
  selecting its editable text opens the matching content controls. Reset stale
  element selection when its owner changes or is removed.
- Keep controls usable in the narrow sidebar. Respect its existing scrolling;
  check that add menus, pickers and focus indicators are not clipped.

## Element lists and reordering

Use [EditorElementRow](../builder/src/components/editor/pageEditor/EditorElementRow.tsx)
and [PluginElementTree](../builder/src/components/editor/pageEditor/PluginElementTree.tsx)
for element rows, text previews, drag handles, editing and removal. Reuse
[layoutElements.ts](../builder/src/components/editor/pageEditor/layoutElements.ts)
where the component already supports rows, columns or separators. A new component
does not need to implement arbitrary nested layouts to satisfy this guide.

1. List visible parts using recognizable names and an authored-text preview.
   Badge, heading and button must be as easy to find and move as other elements.
2. Use the existing add-element menu and explicit remove action for optional
   parts. Keep mandatory parts only when the component has a real requirement
   for them. Explain a disabled action when its reason is not apparent.
3. Provide drag reordering and a keyboard alternative, such as **Move earlier**
   and **Move later** in the element editor. Disable moves at list boundaries.
4. Persist the order in the component's existing saved order field. Sidebar,
   canvas preview and public renderer must use the same effective order,
   including compatible defaults for older pages. Do not implement cosmetic
   sidebar reordering that disappears after saving or only changes CSS order.
5. Preserve every item's content, styling, links and nested data when moving it.
   Move associated data too: reordering a comparison option must also move its
   values in every comparison row. Keep selection attached to the moved item.
6. Respect each item's saved order. Reordering one card must not silently reorder
   every other card. Do not sort elements back into a preferred order during
   rendering.
7. Omitted elements and empty lists must remain omitted after save/reload. Keep
   missing data distinct from an explicitly empty value where the contract
   distinguishes them. Removing the last optional comparison row must not
   recreate a sample row.

For example, a card saved as `name → badge → heading → list → button → note`
must reopen in that order. Moving Button above Heading changes that card's saved
order and both rendered views; it must not reset its URL or translate its text.
The labels in this example are conceptual: preserve the plugin's actual saved
keys, such as Comparison Table's `value` and `cta`.

## General and element controls

### Use the shared shadcn components

Shadcn is the sidebar's component foundation. Use the components in
`builder/src/components/ui` rather than reproducing their appearance in plugin
CSS. Shared tokens and a `components.json` configuration alone do not complete
a component's migration; its actual controls must use the shared implementation.

| Sidebar control | Shared implementation |
| --- | --- |
| Ordinary action button | `ActionButton` from `ui/primitives` (or the existing React Aria `Button` adapter) |
| Text/number input, textarea, native select | `Input`, `Textarea`, `NativeSelect` from `ui/primitives` |
| General / Elements tabs | `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` from [ui/tabs.tsx](../builder/src/components/ui/tabs.tsx) |
| Schema-driven controls | `DynamicForm`, which composes the shared controls |
| Specialized color, icon, media and spacing interactions | Existing shared pickers and `SliderControl` |

When a needed component is missing, add a reusable component under `ui/` using
the appropriate shadcn implementation and existing accessibility dependencies.
Adapt it to the current Tailwind version and palette; retain upstream notices.
Do not introduce a plugin-local replacement. Keep specialized drag interactions
and native file/checkbox/color/range behavior where needed, while ordinary
actions and fields use the components above.

Plugin CSS owns layout and component-specific structure. Control borders,
backgrounds, typography, focus and disabled states belong to the shared UI
components. Review contributions for both component usage and competing CSS
overrides, including in light and dark themes.

Use [DynamicForm](../builder/src/components/form/DynamicForm.tsx) with the owning
schema and `ui_config` where it expresses the interaction. Use
[schemaUtils.ts](../builder/src/components/editor/pageEditor/schemaUtils.ts) to
select fields and obtain defaults, and reuse
[fieldSets.ts](../builder/src/components/editor/pageEditor/fieldSets.ts) for
existing groups of button, badge, image and text controls. Custom editors should
compose these building blocks for specialized interactions.

A WASM manifest's `ui_config` configures supported form fields; it does not
register a custom React editor, create the two-tab workflow, or connect canvas
selection automatically. Those behaviors require Builder integration. Trace
that integration through PageEditor and LayoutCanvas as described in
[feature development](feature-development.md#builder-editing-and-localization).

Follow the [Builder UI conventions](../builder/src/components/ui/README.md):

- Use the shared primitives for ordinary buttons, inputs, textareas and selects.
  Retain React Aria controls where their focus or interaction behavior is used.
- Use existing sliders, visual selects, color controls, font controls, media and
  icon pickers. Use consistent labels, units and inherited/theme-default states.
  Do not build a second picker for the same task.
- Keep badge text, badge appearance and icons in the badge editor; button text,
  destination and appearance in the button editor. General contains properties
  of their owner, rather than a second copy of every element's fields.
- Show relevant controls for the selected element. Use supported conditional
  fields instead of asking the user to navigate irrelevant settings.
- Apply form changes to the latest owner data. DynamicForm supplies a `changes`
  argument; use that patch when merging into current data so an older form
  snapshot cannot overwrite newer canvas text.
- Use concise labels and actionable validation near the affected controls.
  Do not put Rust, WASM, schema keys or other implementation details into normal
  authoring instructions.

## Public layout and theme behavior

Admin controls use the existing Builder palette and semantic tokens. Public
components use site-theme tokens and their documented authored overrides. Changing
one component must not introduce a new admin color system or silently replace a
site's chosen colors and fonts.

Scope public selectors to the component root in
`themes/<theme>/plugin_styles/<id>.css`, or the existing theme asset that owns the
styling. Scope editor-specific styles to their feature. Do not redefine shared
`.ui-field-*` classes or add global input/heading resets. Verify canvas Shadow DOM
and saved public output: a selector depending on an ancestor outside the shadow
root may require explicit canvas integration.

### Repeated cards and optional elements

Cards displayed in the same row must stretch to equal outer heights. When a
badge exists in one card and is absent from another, reserve matching space at
its corresponding logical position so the following content stays aligned.
Account for actual badge typography, icons and wrapping; do not assume one
hard-coded pixel height fits every theme or language.

A layout spacer is generated presentation, not an authored badge. It must not
appear in the element list, expose an inline-edit target, receive focus, or be
announced by assistive technology. Remove unnecessary alignment space when cards
stack on mobile. Preserve deliberate differences in authored element order.

Use responsive layouts and natural text wrapping. Check long headings, unequal
list lengths, missing images, one or several cards, and translated labels.
Do not truncate essential text or use a fixed card height to conceal overflow.
Equal outer heights alone do not prove that content below an optional badge is
aligned.

## Content, accessibility and localization

Standard content must use editable component fields and appropriate rich-text
controls. Do not ship an ordinary card, plan or feature section as one Raw HTML
field merely to obtain a layout. Raw HTML remains an explicit tool for authored
custom markup, with the [existing trust limits](production-security.md).

Preserve renderer classes and inline-editing `data-*` attributes consumed by the
canvas. Add explicit selection/editing support for new content fields; do not
claim that HTML `contenteditable` alone provides persistence, undo or correct
selection. Keep text editing separate from activating links and buttons.

Use semantic headings, real buttons for actions and links for destinations.
Give icon-only controls accessible names. Keep keyboard operation and visible
focus for tabs, breadcrumbs, menus, element actions and any custom interaction.
Hidden optional UI must not leave focusable or announced content behind.

Keep English and Polish interface text paired using the existing translation
mechanisms, including element labels, actions, tooltips, validation and accessible
names. Localize newly inserted sample content through the schema/sample helpers.
Do not translate saved authored content, URLs, IDs, enum values or CSS values
when changing the editor language.

Schema defaults, editor normalization and renderer defaults must agree. Preserve
saved IDs, field meanings, explicit empty values and authored overrides; a new
schema default does not migrate stored pages. Document deliberate compatibility
changes and test an older layout. New controls must not discard unknown or
unrelated saved fields during an update.

## Reference implementations

These files illustrate particular patterns; they are not a claim that every
existing editor already meets every requirement above.

| Pattern | Starting point |
| --- | --- |
| Component tabs, element selection and shared tree | [HeroSettingsEditor.tsx](../builder/src/components/editor/pageEditor/editors/HeroSettingsEditor.tsx) |
| Grid → card → element navigation | [FeatureGridSettingsEditor.tsx](../builder/src/components/editor/pageEditor/editors/FeatureGridSettingsEditor.tsx) |
| Comparison/card tabs and related row values | [DataTableSettingsEditor.tsx](../builder/src/components/editor/pageEditor/editors/DataTableSettingsEditor.tsx) and [dataTableUtils.ts](../builder/src/components/editor/pageEditor/dataTableUtils.ts) |
| Direct reorderable card element list | [ComparisonOptionElements.tsx](../builder/src/components/editor/pageEditor/editors/ComparisonOptionElements.tsx) |
| Equal-height cards and missing-badge space | [Comparison renderer](../plugins/data-table/src/lib.rs) and [theme CSS](../themes/default/plugin_styles/data-table.css) |

Prefer the shared abstraction over copying a whole editor. Keep focused widgets
and helpers with their feature. If a necessary interaction cannot fit the
standard, describe the reason and the user-visible difference in the PR and
follow the existing contribution process for substantial design changes.

## Verification and review

Use [TESTING.md](TESTING.md) for commands, runtime preparation and test boundaries.
Rebuild/copy changed WASM and restart Core, or rebuild/restart Core for native
changes, before checking the live editor. Reload the appropriate Builder bundle.
Do not treat an old cached component as proof of the new code.

For UI changes, include evidence for this checklist in the PR. Mark an item not
applicable with a reason when the component does not have that behavior.

- [ ] General and Elements, breadcrumbs and canvas selection lead to the same
      component/item; tabs remain available inside element editing.
- [ ] Add, edit, remove and reorder work for each supported element. Test a drag
      and a keyboard move, plus preservation of related data and current selection.
- [ ] Save Page, reopen the editor and open the saved public route. Confirm the
      same content, order, appearance and working links. Use disposable content.
- [ ] Check desktop and mobile widths, long/empty content, badges present/absent,
      and equal card heights/aligned content where applicable.
- [ ] Check both editor languages, light/dark presentation, applicable site-theme
      behavior, focus visibility and keyboard access.
- [ ] Run affected unit/render tests and the Builder build. Test older saved data
      when defaults, fields or ordering change.

State exact outcomes and separate static checks, isolated fixtures and real
Builder/public-page evidence. Report unavailable browsers, services or credentials
and the unverified behavior explicitly. Documentation requirements and tests help
reviewers apply this standard; they are not an automatic conformance guarantee.
