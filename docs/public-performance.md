# Public page performance

BenriCMS optimises delivery without requiring authors to prepare small image files
or edit copied fundraising embed snippets. Saved image URLs and original uploads
remain unchanged. See [authoring](authoring.md) and [development](development.md).

## Responsive uploaded images

The public renderer enhances local uploaded JPEG, PNG and WebP `<img>` elements,
including images inside native blocks, external components, rich text and Raw HTML.
Existing saved pages benefit without being resaved. External images, animated PNG/WebP, GIF, SVG,
ICO, authored `srcset` attributes and `data-no-optimize` images are left unchanged.
CSS background images are not rewritten.

The browser receives a `srcset` of fixed widths from 160 through 2560 pixels.
Variants preserve aspect ratio, apply orientation, strip camera metadata while retaining colour profiles, and use WebP
quality 82. Existing crop CSS, classes and explicitly supplied dimensions remain
in place. Missing intrinsic width/height attributes are supplied together.
Lazy images use native `sizes="auto, 100vw"`; browsers supporting auto sizes select
against the actual layout, with a viewport-width fallback for older browsers.
Eager images retain author sizes, use an explicit width when available, or fall
back to viewport width. Navigation logos use the configured logo height and
intrinsic aspect ratio for sizing, and load eagerly with high fetch priority.

Variants are generated on first request and cached under `CMS_UPLOADS_DIR/.variants-v1`.
Their public URLs use `/uploads/<original-filename>?width=<supported-width>`.
A maximum of two encoder processes runs concurrently. Input size, pixel count,
processing time, memory, disk use and output width are bounded. Only explicit
JPEG/PNG/WebP input coders are used; arbitrary delegates or remote sources are
not accepted. Deleting an unused original also removes its derived files.

Install **ImageMagick 6** (`convert` and `identify`, with WebP support) when running
Core directly. The standard Docker image includes Debian's `imagemagick` package.
On Debian/Ubuntu: `sudo apt-get install imagemagick`. If inspection or conversion
is unavailable or fails, the original remains available; failures never replace
or damage the uploaded image. Failed variant requests redirect to the original
without caching the temporary failure. Keep the system package updated through normal
operator maintenance. Derivatives are disposable; back up original uploads.

## Public fonts

Public pages request selected theme/site and rendered content font families,
rather than the editor's complete catalogue. Google Fonts CSS loads asynchronously
with preconnect hints and `display=swap`; a stylesheet fallback supports disabled
JavaScript. Uploaded custom fonts retain their existing self-hosted handling.
Polish and other supported glyphs remain available; no `text=` subset is applied.
Fonts are still served by Google unless an uploaded custom font is configured.

## Copied fundraising embeds

Raw HTML preserves explicit iframe titles. On page save, recognised Pomagam.pl
widget URLs can receive the actual campaign title from provider HTML metadata.
Only canonical HTTPS Pomagam campaign URLs are fetched: redirects and proxies
are disabled, public DNS results are checked and pinned, and response size,
concurrency, campaign count and the entire save-enrichment time are bounded.
Provider failure never prevents saving the page.

Existing unsaved embeds receive an honest provider description at render time;
saving the page attempts to replace the missing saved title with the campaign's
actual title. Recognised widgets receive native lazy loading unless the author
already provided a loading preference. Other providers are left intact; a provider
adapter is needed to resolve their titles safely. This is accessibility enrichment,
not HTML sanitisation. Pomagam's internal font-display and cache headers remain
under the provider's control.

## Verification

Run Core tests with ImageMagick installed. The media tests generate an image,
verify real resized WebP output, original preservation, cache reuse, source
validation and byte-preserving rendered markup. Navigation tests cover semantics
and logo priority; embed tests cover title preservation and provider validation.
After installation, verify the saved public page and Builder in a browser and
repeat PageSpeed on desktop and mobile. Unit checks cannot establish production
scores or live donation behaviour.
