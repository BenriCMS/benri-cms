# Builder UI

For component editing workflows, follow the
[plugin UI guidelines](../../../../docs/plugin-ui-guidelines.md).
That guide defines tabs, element lists, ordering and review expectations; this
file covers the shared controls and styling used to implement them.

The Builder uses a manually integrated shadcn/ui foundation (Tailwind, CVA and
`cn`) with the existing palette. `shadcn.css` maps semantic tokens to `ui.css`
colors, including the existing dark theme and destructive foreground. Shared
primitive appearance rules live in `primitive-controls.css`; canvas toolbars can
reuse them inside Shadow DOM, scoped to their editor controls.

Use `ActionButton`, `Input`, `Textarea` and `NativeSelect` from `primitives` for
native controls. Always specify `type="submit"` for a form submission; other
buttons default to `button`. File, checkbox, radio, color, range and hidden inputs
retain their native/custom presentation.

Use `Tabs`, `TabsList`, `TabsTrigger` and `TabsContent` from `tabs.tsx` for sidebar
tabs. This adapts the upstream shadcn React Aria component to our Tailwind 3
configuration and existing semantic palette. It supplies tab selection,
keyboard behavior and tab/panel associations through React Aria.

The foundation is shared infrastructure; older screens still need migration.
New and changed ordinary controls must use these components. Add missing shared
components here from the appropriate shadcn implementation, rather than copying
native markup and restyling it inside a plugin. Plugin CSS should own layout,
with control appearance left to the shared components.

The existing `Button`, `TextField`, `ModalDialog`, sliders and pickers retain
React Aria behavior and API contracts. Shared buttons use the same CVA variants;
shared text fields use the same appearance tokens. Keep React Aria controls where
triggers, focus management or press handling rely on them.

Do not add global element styles or redefine shared `.ui-field-*` classes in
feature CSS. Attribute-scoped compatibility styles keep legacy route styles from
overriding migrated primitives. Bespoke font choices, status controls, authored
content previews and plugin-specific controls retain their own presentation.

`components.json` and the `@/` aliases support adding further shadcn components.
Review generated colors against these semantic tokens and preserve React Aria
adapters where they are already used. Avoid Tailwind Preflight: the Builder also
hosts authored content previews that must retain their own CSS.
