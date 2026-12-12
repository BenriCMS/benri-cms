# Third-party notices

BenriCMS project code is licensed under [GPL-3.0-only](LICENSE). Upstream
components retain their own licenses and copyright notices. This source
repository distributes application source and project artwork; dependency
archives, container operating systems, compiler binaries, and generated WASM
components are not included in the source checkout.

## Code and icons incorporated into project output

| Component | Origin and license | Preserved notice |
| --- | --- | --- |
| Phosphor icons, selected through `react-icons/pi` | [Phosphor Icons](https://github.com/phosphor-icons/core), MIT; copyright 2023 Phosphor Icons | [Full MIT notice](licenses/upstream/phosphor-icons-MIT.txt) |
| Manually integrated shadcn/ui foundation and adapted React Aria Tabs in Builder | [shadcn/ui](https://github.com/shadcn-ui/ui), including the [Tabs registry source](https://ui.shadcn.com/r/styles/aria-vega/tabs.json), MIT; copyright 2023 shadcn | [Full MIT notice](licenses/upstream/shadcn-ui-MIT.txt) |
| React Icons wrapper | [react-icons](https://github.com/react-icons/react-icons), MIT; copyright 2018 kamijin_fanta | Exact installed-version notice and its icon-set references appear in the [dependency inventory](licenses/dependencies.json). Only the Phosphor icon set is imported by application code. |

Keep these notices when copying the relevant code or distributing generated
Builder assets. Phosphor icons can also be saved as SVG in authored page content.
The React Icons wrapper's MIT declaration does not replace the individual icon
set licenses.

## Project artwork and external resources

The tracked image assets are `themes/benri/assets/images/builder-preview.png`, a
screenshot of the project's demo editor with sample content, and
`themes/default/assets/images/blog-editor-showcase.svg`, an editable illustration
made from SVG shapes and text. Both are project assets covered by the repository
license. Their hashes appear in the inventory. No font binaries or stock-photo
files are bundled in the source checkout. User-uploaded media is outside this
inventory and must have its own redistribution permission.

The default theme requests Outfit, Source Sans 3, and JetBrains Mono from Google
Fonts at runtime. Their upstream licenses are SIL OFL 1.1:
[Outfit](https://github.com/Outfitio/Outfit-Fonts/blob/main/OFL.txt),
[Source Sans](https://github.com/adobe-fonts/source-sans/blob/release/LICENSE.md),
and [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono/blob/master/OFL.txt).
If font files are later bundled or self-hosted, preserve their copyright notices
and complete OFL licenses with those files.

The default landing-page starter references two external Unsplash image URLs
(`photo-1551288049-bebda4e38f71` and `photo-1555066931-4365d14bab8c`). These are
remote resources under the [Unsplash license](https://unsplash.com/license), not
GPL-licensed files bundled here. The Video Embed plugin can request Mux Player
from an external CDN. These runtime dependencies need a separate version/content
review if they are bundled into an offline or binary distribution.

The wasm-only `web-time` 1.1.0 dependency's license declaration was verified
against its [versioned manifest](https://docs.rs/crate/web-time/1.1.0/source/Cargo.toml).
Its same-version MIT license is preserved through the supplemental inventory;
the crate archive was unavailable in the local offline cache.

## Image processing in runtime containers

The standard Debian-based runtime installs the distribution's `imagemagick`
package (ImageMagick License), its WebP codec dependencies, `bubblewrap` and
`util-linux` for decoder privilege separation. Debian packages
retain their copyright and license notices under `/usr/share/doc/`; use Debian's
corresponding source packages for the installed versions. Core invokes the
system tools rather than bundling encoder source or replacing original uploads.

## Locked dependency inventory

[licenses/dependencies.json](licenses/dependencies.json) records the package
name, exact version, declared license expression, source archive URL, lockfile
integrity, and preserved license/copyright files for each distinct package in:

- The root and Builder npm lockfiles and Builder's pnpm lockfile, including
  development and platform tools. Both package-manager resolutions are included;
  they currently select different versions of some packages.
- Core's Cargo lockfile and the tracked Data Table plugin Cargo lockfile,
  including target-specific dependencies.

The inventory includes complete upstream notice texts under `licenses/texts/`
and supplemental repository notices under `licenses/upstream/`. Downloaded
registry archives used during this review were checked against their lockfile
integrity values. Supplemental notices distinguish package-VCS-commit sources
from current upstream licenses whose historical applicability still needs
verification before affected binary distribution.

All inventoried packages declare a license. The review found no dependency that
unavoidably requires GPL-2.0-only: `ittapi` and `ittapi-sys` offer BSD-3-Clause as
an alternative, which should be selected for distribution with this project.
Other `OR` alternatives must be selected and their notices retained; `AND`
expressions require both sets of terms. MPL-2.0 components, including
Lightning CSS and CSS parser libraries, retain their upstream source and license
rights. Source archive URLs in the inventory identify where to obtain the exact
unmodified upstream source. See the [Mozilla distribution FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/).

Some package archives omit standalone license texts. These are explicitly
identified by `missing-notice` or `upstream-notice-not-version-pinned` statuses
and `notice_gaps_before_binary_distribution`. Many are development/platform
tools that are not shipped with application source. The inventory is a
source-publication review and a notice collection, not an assertion that every
future binary, image, target platform, or plugin resolution is license-complete.

Before distributing a built application or image, resolve notice gaps for the
packages actually included, preserve the complete required notices, and include
the corresponding source and build instructions required by the chosen licenses.
Generate a fresh inventory for each plugin's actual dependency resolution:
untracked plugin lockfiles are outside this source inventory. Container base
packages retain their own notices and source obligations as well.

## Reproduce and verify

Use Python 3.12. Checking the committed inventory needs no dependencies, package
cache, or network access:

```bash
python3.12 scripts/generate-third-party-notices.py --check
```

After changing lockfiles, regenerate from installed npm packages (npm or pnpm)
and the local Cargo registry source cache:

```bash
python3.12 scripts/generate-third-party-notices.py
```

`--download-missing` retrieves missing official archives using `curl`, verifies
lockfile integrity, and extracts them using Python's safe tar data filter.
`--npm-cache PATH` and `--crate-cache PATH` choose extracted audit-cache roots.
Defaults stay under `.local/publication-audit/bulk/` on the checkout volume,
so bulk downloads do not consume the system temporary filesystem.
Keep supplemental provenance in `licenses/supplemental.json` when updating an
upstream notice. The script records missing information instead of inventing a
copyright holder or license grant.

For a complete binary-notice gate, use:

```bash
python3.12 scripts/generate-third-party-notices.py --check --require-binary-notices
```

That stricter check intentionally fails while any recorded binary-notice gaps
remain; the ordinary check validates the source inventory and notice integrity.
