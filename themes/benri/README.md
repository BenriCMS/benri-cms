# BenriCMS product website starter

This theme builds the BenriCMS product website with the existing CMS components.
It extends the default theme's component styles and supplies its own global CSS,
colors, system fonts and English/Polish homepage templates. No remote fonts,
stock photos or third-party artwork are required.

## Use the starter

1. Keep both `themes/default` and `themes/benri` in the deployment's themes
   directory. Core discovers themes at startup; restart it to discover a newly
   added directory. Check `CMS_THEMES_DIR` when using a nonstandard location.
2. Select the **BenriCMS** theme in Builder. Theme selection changes the whole
   site's presentation, so use a separate installation for the product website.
3. Create a page using **BenriCMS — Product homepage (English)** or
   **BenriCMS — Strona produktu (polski)**. Template IDs are `benri-home` and
   `benri-home-pl`. Save the desired homepage at `/`.
4. When an administrator creates a page from this starter, the template can
   initialize the shared site navigation and footer only when those settings
   have never been saved. Existing settings, including an explicitly saved empty
   configuration, are preserved. Editor accounts create page content without
   changing shared settings.
5. Edit the hero, feature grid and FAQ with their existing controls. Navigation
   and footer use the shared site-element controls. The screenshot showcase uses
   ordinary rows and columns, Badge labels, an image-only Card with a demo link,
   and Text Blocks for its caption and copy. Select those parts in the canvas or
   Layers to edit them. The developer section retains its Raw HTML controls.
   Workflow uses Feature Grid and Text Block controls.
6. Open the saved public page at desktop and mobile widths; check keyboard
   navigation, FAQ behavior and all links. Saving a template file does not
   update pages previously created from it.

When opening an older page in Builder, the starter's `benri-developers` Text
Block is converted to Raw HTML while preserving its current HTML. Save the page
to persist this conversion. It cannot restore layout markup already removed by
the rich-text editor; use your backup if that has already happened.

The template stores navigation and footer defaults in top-level `site_elements`,
separate from its page `layout`. Navigation and footer are shared site elements,
not page children. Keep `hideNavigation` and `hideFooter` false to display them.
If shared-setting initialization fails after page creation, Builder warns and
opens the successfully created page; it does not create another page.

The shared navigation/footer apply to every page in the installation. Choosing
the Polish starter after the English one preserves the existing shared settings;
translate them explicitly if changing the whole site's language.

The `hero`, `nav-bar`, `card`, `feature-grid`, `data-table`, `faq` and `footer` WASM
components must be built and deployed as documented in [development](../../docs/development.md).
`raw-html` is compiled into Core and needs no WASM package.

## Product screenshot

The showcase image is served from `assets/images/builder-preview.png` in this
theme. Use a real, non-sensitive BenriCMS Builder capture at 1440 × 760 pixels.
The surrounding frame uses native rows and columns with theme styling. Refresh
the capture when the editor changes.

Capture the current saved homepage from a running local website (with Chrome
available), using its private administrator credentials file:

```bash
node builder/scripts/website-browser-e2e.mjs \
  --credentials /absolute/path/to/admin.json \
  --capture-only \
  --capture-editor /tmp/benri-builder-preview.png
```

This mode signs in without saving the page or creating an administrator. It
waits for styled hero content, opens the hero settings and hides the account
email. Review the capture before replacing `assets/images/builder-preview.png`:
the actual homepage and editing controls should be visible, without a nested
showcase screenshot or loading placeholders. The linked image scales to the
available width at its natural aspect ratio, including on saved older pages.
After replacing the image, regenerate the asset hashes with
`python3 scripts/generate-third-party-notices.py` and review that diff.

The shipped screenshot URL includes its content hash as a query parameter because
theme images use long-lived browser caching. Refresh that version in the two
starters and any saved page when updating the PNG.

### Convert an older showcase

Existing saved Raw HTML showcases stay supported. To prepare an editable layout
while preserving authored labels, image, alt text, demo links, caption and copy:

```bash
python3 scripts/convert-benri-showcase.py saved-page.json converted-page.json
python3 scripts/test-benri-showcase.py
```

The converter accepts a page API response, starter, layout or node. It only
converts `benri-example` and writes the output file; it does not save to a website.
Back up the original page, review the output and apply its layout using the
authenticated page API. It refuses unrecognized additional section content so
custom markup needs manual conversion. Other saved sections are preserved.

## Live website examples

The **See Benri in the wild** section follows the feature grid in both starters.
Its two ordinary Card blocks link to `https://kotynazakrecie.pl/` and
`https://kotosmos.pl/`. Select a card in Builder to edit its image, name or link.
The supplied logos use SVG and PNG respectively; both keep their proportions
with `contain` sizing and a white image background in light and dark appearance.
Logo files live in `assets/images/`, with content hashes in the image URLs for
browser caching. Updating a starter does not modify an existing saved homepage.
For the local product website on port 8180, run this from the repository root:

```bash
python3 scripts/apply-benri-wild.py
```

If the generated local credentials are rejected, use the login you currently
use at `http://benri.localhost:8180/admin/`:

```bash
python3 scripts/apply-benri-wild.py --login
```

This prompts for your email and a hidden password in your terminal, without
saving or changing those credentials. HTTP failures include the endpoint so a
rejected login can be distinguished from a rejected session.

The updater uses the existing private local administrator credentials, saves a
private page backup under `.local/backups/`, then adds only the missing section
after the features. It preserves authored content and leaves an existing
examples section unchanged. It verifies the saved layout, public section, links
and logo URLs. Run `python3 scripts/test-apply-benri-wild.py` for its offline
preservation and update-flow tests. Other installations can add the section in
Builder; the updater is limited to the local website on port 8180.

## Product promises and links


- Self-hosted BenriCMS is free forever, with all CMS features. Server and domain
  costs belong to the self-hoster.
- **BenriCMS Cloud** means managed hosting for the same CMS. Hosting resources and
  services are the paid offering.
- Cloud, interactive demo creation, checkout and automated publication are
  explicitly marked as in development. The starter does not imply these services
  are available, collect payments or link to a nonexistent demo.
- Documentation links target `https://docs.benri.com`, the intended canonical
  domain. Configure its DNS/TLS and documentation deployment before publishing
  this website. The theme does not configure domain ownership or networking.
- Self-hosting, source and status links currently use the project's GitHub
  repository so they are usable before the documentation domain launches.

The English and Polish templates are alternative single-language starters.
`init-starter-site benri benri-home` creates one English homepage at `/`;
`benri-home-pl` creates one Polish homepage instead. Neither creates additional
language versions or a language switcher. Both include the navigation appearance
toggle. Rerunning initialization preserves existing saved content.
Website internationalization is deferred to a separate plugin PR after launch.

## Verification boundaries

The layout JSON, referenced files and component schema enum values can be
checked without running the site. Real acceptance also requires Core with the
built components, a saved page and a browser. These checks do not prove that the
public domain, billing, demo isolation or hosting provisioning works.

## Hosting cards

The hosting section uses **Comparison Table** (`data-table`) with Desktop,
Tablet and Mobile set to cards. Its sidebar uses **General** for section content,
responsive layout and design, and **Elements** for options and comparison details.
Select an option, then use its **Elements** tab to drag the badge, headings,
button, list and note into the desired order. Open an element to edit its content
and style, or use **Move earlier** / **Move later** for keyboard reordering.
Use the **+** menu to add **Bullet list** or **Option note**. Write one bullet per line. Each option
has its own list; the shared Comparison details rows can be empty. Reorder list,
button and note elements to choose their position. Lists and notes also render
in table headings if you switch to a table layout.

Cards in the same row stretch to equal heights. If an option has a visible
badge, options without one reserve matching space at that position, keeping
the following content aligned. This invisible spacer is excluded from assistive
technology and editing, and is removed when cards stack on mobile.

The English and Polish starters preserve the free self-hosting and Cloud status
copy. Existing saved pages are preserved when starters are updated; convert an
existing Raw HTML section explicitly in Builder after rebuilding the component.
