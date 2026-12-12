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
A maximum of two encoder processes runs concurrently. Metadata probes have a
separate single worker slot, so an encoder does not hold up page inspection.
Each public render has a shared 150 ms budget for cold image inspection; later
warm metadata hits still receive responsive markup after that budget expires.
Animation headers have a 50 ms deadline and PNG scans stop after 128 chunks.
Images whose inspection cannot finish safely retain their original markup.

Input size, pixel count, processing time, decoder memory, disk use and output
width are bounded. Only explicit JPEG/PNG/WebP input coders are used. Derived-file
publication and deletion share a per-original lock. Deletion waits for active
publication and rechecks usage, then clears derivatives before removing the
original. Cleanup failures leave the original available for retry; missing
originals also allow cleanup retries. A retained task keeps the lock and finishes
cleanup if the HTTP caller disconnects.
Temporary files are removed on failed writes, failed publication and cancellation.

### Decoder isolation and operating requirements

ImageMagick never inherits CMS environment credentials. Its process also has a
privilege boundary, chosen from the kernel-reported effective UID:

- **Root Core (including the standard Docker image):** `setpriv` from util-linux
  runs the decoder with UID/GID 65534, no supplementary groups, no inheritable,
  ambient or bounding capabilities, and `no-new-privs`. That identity cannot
  inspect the root Core's process credentials or read owner-private CMS files.
  This is process-credential separation, **not a filesystem or network sandbox**:
  the child can still read world-readable files and reach the container network.
  The standard container stores application secrets in environment variables,
  which are cleared. Do not mount world-readable credential files into it.
- **Unprivileged Core:** Bubblewrap supplies private process/network namespaces,
  no capabilities, one read-only source, read-only system libraries and private
  temporary storage. It receives no CMS application directory, upload volume or
  other application state. If namespaces cannot be established, conversion is
  skipped; the CMS never retries under Core's existing user identity.

Install **ImageMagick 6** (`convert` and `identify`, with WebP support),
**util-linux** (`/usr/bin/setpriv`) and **Bubblewrap** (`/usr/bin/bwrap`) on Linux.
On Debian/Ubuntu: `sudo apt-get install imagemagick util-linux bubblewrap`.
The standard Docker image includes these packages and uses UID separation,
without adding privileged mode, `CAP_SYS_ADMIN`, or weakening Docker's security
profile. Uploaded files/directories must be readable/traversable by the decoder
identity; the standard upload path uses ordinary public 0644 files and 0755
directories. The decoder never changes source permissions; files it cannot read
fall back to the existing original-image delivery path.

Non-root installations need working Linux namespace isolation. Docker's usual
seccomp/user-namespace restrictions can block Bubblewrap if Core is configured to
run as a non-root user. Package installation alone does not establish that it
works. Unsupported platforms or restricted deployments fall back to originals.
Verify actual isolation and conversion on the target installation before
promising bandwidth savings.

Inspection/conversion failure never replaces or damages the original. Failed
variant requests redirect to the original without caching the temporary failure.
Keep system packages updated through normal operator maintenance. Derivatives
are disposable; back up original uploads.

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
Provider failure never prevents saving the page. A stale editor payload retains
an earlier saved title only for the same unchanged embed; a different campaign
or explicit incoming author title never inherits that value. Editor-triggered
enrichment leaves protected legacy navigation/footer settings untouched.

Existing unsaved embeds receive an honest provider description at render time;
saving the page attempts to replace the missing saved title with the campaign's
actual title. A provider adapter is needed to resolve titles from other providers
safely. This is accessibility enrichment,
not HTML sanitisation. Pomagam's internal font-display and cache headers remain
under the provider's control.

## Offscreen iframe widgets

Public block output receives native `loading="lazy"` on iframe embeds with a
nonempty document URL and no authored loading preference. This applies to native
blocks, Raw HTML and external WASM components, regardless of provider. Browsers
can defer offscreen documents until they approach the viewport, reducing initial
widget requests. The browser chooses the loading distance; a particular score or
request reduction is not guaranteed. This adds no JavaScript or provider fetches.

Every explicit `loading` attribute is preserved. Use `loading="eager"` on an
iframe that must initialize immediately, including integrations that communicate
with the page before becoming visible. Frames directly marked hidden, zero-sized
or hidden through inline styles retain their existing behavior. Inline `srcdoc`,
missing/empty URLs and `about:`, `data:` or `javascript:` frames are also skipped.
The renderer cannot resolve hiding through ancestor elements or stylesheets;
use explicit eager loading for those integrations when required.

Saved HTML and document data are unchanged. This default runs on public block
output after the existing script/consent policy, and is not applied to Builder
previews. Existing provider-specific title and loading enrichment described above
continues independently. Frames injected later by third-party JavaScript must be
configured by that integration.

## Verification

Run Core tests with ImageMagick and a working decoder privilege boundary. Real
conversion and metadata tests explicitly print `SKIP` when the host cannot
establish that boundary; their return is not proof of working conversion. A
separate CI acceptance step runs the filtered image tests as root and verifies
the actual decoder UID, empty groups/capability sets, `no-new-privs`, empty
environment and real WebP conversion. Independent tests cover
page-wide inspection deadlines, bounded PNG scanning, deletion/publication locks,
retryable cleanup and temporary-file removal. With isolation available, image
tests verify real resized WebP output, original preservation, cache reuse, source
validation and byte-preserving rendered markup. Navigation tests cover semantics
and logo priority; embed tests cover title preservation and provider validation.
After installation, verify the saved public page and Builder in a browser and
repeat PageSpeed on desktop and mobile. Unit checks cannot establish production
scores or live donation behaviour.
