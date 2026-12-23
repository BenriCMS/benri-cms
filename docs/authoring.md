# Authoring a site

New to editing a website? Open the separate [User guides](user-guides/en/index.md)
section and choose English or Polish. This page is the technical editing reference.

This guide describes the existing Builder workflow. Install/start the system
using [development](development.md) or [self-hosting](self-hosted-alpha.md), then
open `/admin/`. See [authorization](authorization.md) for administrator/editor
permissions and [status](status.md) for limits.

## Accounts and navigation

On a new database, complete first-administrator setup. If the server requires a
setup token, supply the operator's token. Existing installations show sign-in.
Administrators can manage accounts and site-wide configuration; editors manage
content within the server's role policy. For invitations and password recovery,
read the current [email configuration and link caveat](email-delivery.md).

The administration UI supports English and Polish, light/dark presentation, and
user preferences. Changing the editor language does not translate page content.

## Pages and components

Create a page with a working name and public path. Add blocks from the palette
and arrange them using the canvas and element tree. Rows/columns and nested
components carry their children in the saved layout. Text Block includes rich
text headings; there is no separate Headline plugin.

Select a component to change its settings. Supported text/image controls can be
edited from the canvas; the settings panel covers the remaining schema fields.
Use component-specific controls for nested slides, cards, and grids. The same
stable component ID identifies its renderer, defaults, styles, and editing hooks.

Sections in free page layouts can be duplicated immediately after their source,
or copied and pasted onto another page. Each copy receives fresh layout IDs and
retains its own nested content/styles. Paste uses the system clipboard when
available, with a same-tab session fallback. Shared navigation/footer and
plugin-owned slots use their existing dedicated controls.

Section and Text Block background pickers expose opacity. The rich-text
**Highlight color** picker also supports opacity for selected words. Background
transparency does not change text opacity. Older opaque colors remain valid.

Choose **Save Page**, reload the editor to verify persistence, and open the
configured path on Core's public origin. A page save updates the live stored
layout; the project has no separate page draft/publish stage or page-version
history. Use a disposable page/site when experimenting with a public installation.

The website demo is different: Save is disabled, edits are not persisted, and
Preview displays unsaved changes only inside its popup. The top bar identifies
the demo and provides a return link to BenriCMS. See [trying BenriCMS](trying-benri.md).

The canvas and full preview serve different purposes. Verify the actual public
page for links, responsive layout, and interactive behavior. A working canvas
alone does not prove a plugin artifact or public stylesheet is current.

Navigation and footer are shared site elements. Builder and the public renderer
fill missing settings from component defaults; saved values override those
defaults, including an intentionally empty menu. Page visibility controls can
hide either shared element on an individual page.

## Media and themes

Upload media through the media library, choose it with the relevant picker, and
set meaningful alternate text for images. Public media URLs are served under
`/uploads/`. Uploaded files and PostgreSQL metadata are separate persistence
stores and both need backups. Deleting content is not a backup strategy; see
[PostgreSQL operations](postgresql-operations.md).

Themes supply shared tokens, CSS, component styles, assets, and starter templates.
Website controls include theme colors and site fonts. Existing block styles live
under the theme's `plugin_styles` directory for both native and WASM components.
Template selection supplies a starting layout, not a separate runtime application.

Changing site colors applies the palette to saved visual elements on every page,
including shared navigation/footer, consent colors, nested blocks and rich-text
color formatting. This replaces earlier element color choices; text, links and
media remain intact. You can choose custom element colors afterward. The color
picker opens with the saved site palette; the **+** tile opens custom colors.
Site palette values must parse as individual CSS colors (hex, named colors, or
color functions); arbitrary CSS and unresolved `var(...)` references are rejected.
Raw HTML source and custom stylesheets remain authored code and are not rewritten.
Backgrounds containing image URLs or quoted `image-set(...)` layers stay intact.
Gradient backgrounds use the primary and secondary palette colors after applying
a palette. Back up the database before applying a palette to a site whose earlier
color choices you may want to recover.

If site colors change while a page or shared navigation/footer draft is open,
Builder keeps the draft but refuses to save it over the new palette. Copy any
unsaved changes before reloading the editor, then reapply them to the new colors.
Colors copied into saved Cookie Consent settings are normalized to six-digit hex
values. Invalid consent settings reject the palette change without changing saved
content or settings.

Published pages request Google Fonts only for selected theme/site fonts and
font choices found in rendered content, including rich text and shared site
elements. Their stylesheet loads without blocking the initial render, uses
`font-display: swap`, and retains full Unicode coverage for Polish and other
supported text. A JavaScript-free fallback loads the stylesheet normally.
Uploaded custom fonts remain self-hosted; Google selections still contact Google.
Builder retains the full font catalogue so authors can try other choices.

Only trusted authors should use Raw HTML and arbitrary script-capable content.
WASM component isolation does not sanitize the HTML a visitor receives. Read the
[current content trust limits](production-security.md) before granting accounts.

## Website title and favicon

Open **Website settings → Website identity** to set the website's default
browser title and favicon. These settings work without installing SEO. A favicon
can use an uploaded asset or supported URL.

A page's working name organizes it in Builder. Public title precedence is:
dynamic content title, explicit **Browser title**, an enabled SEO **Search
title**, website default, then the working-name fallback (optionally formatted with
SEO's site/title template). Dynamic blog
content can therefore override the page's Browser title. The optional SEO
provider adds search metadata; see [SEO](../plugins/seo/README.md).

When you select a new favicon image and save Website identity, Builder converts
it to an ICO containing 16, 32 and 48 pixel icons and uploads the result to the
media library. Rectangular images fit inside the square with transparent padding;
the image is not stretched or cropped. Existing saved favicons are retained when
only the title changes. External image URLs must allow browser cross-origin
image access; if conversion fails, upload the image to the media library first.
The saved identity stays unchanged if conversion or upload fails.

## Page not found

For administrators with no existing not-found selection, use
**Pages → Create page → Create not found** to create the supplied starter,
edit its design, then save. The page list's not-found row provides a test action.
Use **Website settings → Page not found** to choose an existing page or restore
the default response.

The renderer keeps the visitor's requested URL and returns HTTP 404. It does
not redirect the missing address to the design page. Check a deliberately
missing path after saving; a page's configured valid path should still return
its ordinary response.

## Optional extensions and blog content

The Plugins screen manages optional components already bundled on the server.
Its Marketplace is a catalog of local packages, not an external download
service. An operator must build/deploy artifacts before they can be used.
Install/enable optional SEO and cookie-consent features before configuring them.
See [SEO](../plugins/seo/README.md) and
[cookie consent](../plugins/cookie-consent/README.md) for their current contracts.

Blog content is managed through the plugin-backed content editor. Blog records
have their own draft/published state; this is separate from saving a page layout.
Data-rendering components resolve records through their declared plugin
capabilities/dependencies. For component and data-model changes, use the
[plugin guide](../plugins/README.md).

## Section navigation and visitor appearance

The navigation's **Active Item Color** marks links to the current page on desktop
and mobile, including submenu links. Query strings and a trailing slash do not
change which page is current; external URLs and section links are excluded.
The menu item's manual **Highlight** setting remains independent.

In a navigation menu item's settings, choose **Scroll to section**, then select
the section. Alternatively, choose **Open URL** to enter a path or website
address and choose whether it opens in the same or a new tab. Only the fields
for the selected action are shown. Changing the action clears the old destination.
The picker lists saved block/container IDs and stores the page path with the
fragment, so a shared menu also works from another page. Container settings show
its **Section link** for use in buttons. Keep node IDs stable when editing JSON.
The public renderer supplies block anchors, measures navigation height for the
scroll offset, respects reduced motion, and closes the mobile menu on link use.

Website multilingual authoring and a language switcher are deferred to a separate
plugin PR. The launch uses one content language. Builder's English/Polish
interface and the separate documentation language choices remain available.

Under **Navigation → Elements**, use **+ → Appearance switch** to add the public
sun/moon toggle for light and dark appearance. Click its row or the switch on the canvas to choose
the default appearance with tiles. Remove the element to hide the switch. It is
rendered by the navigation component in both Builder and public pages, including
mobile navigation. Shared navigation makes the setting apply across pages;
localized pages with their own navigation retain independent settings.
The selection is stored in this site's browser local storage, applied before
painting and synchronized between tabs. The System default follows OS changes
until the visitor uses the toggle; clicking then remembers their explicit light
or dark choice.
This is independent of Builder's own appearance preference. The renderer sets
`data-cms-appearance="light|dark"` on `html` and uses the installed **Dark**
theme’s palette for dark appearance. If that theme is unavailable, the bundled
Dark palette is used. Light appearance keeps the active website theme.
Benri's product theme also adapts its starter's authored colors. Other themes or
custom component colors may need CSS using this attribute. CTA Section, Feature
Grid and navigation CTA buttons adapt saved pale neutral backgrounds to dark
surfaces, including neutral gradient stops, while retaining the exact original
light colors. Saturated brand colors, dark backgrounds, images, transparent
colors and existing CSS variables remain authored values. Feature Grid’s standard
color-background variant retains its previous theme surface in both appearances;
legacy saved navy or pink values do not change that surface. Its gradients and
per-card overrides retain their existing behavior. Old page-level
`appearance` settings remain a fallback until navigation defines its own setting.
Existing sites add the element explicitly; the Benri starter includes it by default.

Adding the navigation appearance switch also enables **Light / Dark** tabs on
solid-color controls in the sidebar, including section backgrounds and element
colors. Selecting a tab previews that appearance without changing the visitor's
default. In Dark, choose **Use dark theme colors**, **Custom dark color**, or
**Keep light color**. Clearing a custom dark color returns to the dark theme.
A new light-color edit defaults its dark counterpart to the theme; later light
edits preserve an explicit dark choice. Existing colors keep their previous
behavior until edited. Removing the switch hides these controls and renders the
light appearance, while retaining saved dark choices for reuse. Gradients,
images and authored rich-text colors retain their existing controls and behavior.
Dark overrides are stored with their owning component/item in `_dark_colors`,
and are projected into render-only CSS for both native and WASM components.
Explicit light colors use `light-dark()`; uncolored fields retain their original
light styling through CSS variable fallbacks and `revert-layer`. These features
require a modern browser. Missing dark metadata is shown as
**Existing appearance behavior**, distinct from explicitly choosing **Keep light
color**; viewing the controls does not create an override. For older-version
writer limitations, see [rollback guidance](self-hosted-alpha.md#backup-and-restore-boundary).

Feature Grid records explicit light card-background edits separately. In the
Benri workflow layout, legacy card backgrounds retain their transparent light
appearance until that light background is edited; a dark-only edit preserves
that baseline. Explicitly choosing white in Light makes the card white, even
when its previously saved color was already white.
