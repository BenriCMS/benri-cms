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
