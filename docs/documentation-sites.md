# Documentation sites and the BenriCMS website

The documentation starter turns explicitly selected Markdown guides into a
searchable website. It is included with free self-hosted BenriCMS. The product
website is a separate editable CMS theme; BenriCMS Cloud is planned paid managed
hosting. See the [launch action plan](benri-launch-plan.md) for the full sequence
and outstanding service work.

## Build and preview the documentation

Run from the repository root with Python 3.9+ and the pinned rendering packages:

Python-Markdown (BSD license) and Pygments (BSD-2-Clause) are build-time
dependencies, pinned in `documentation/requirements.txt`. The runtime serves
their generated HTML/CSS and does not require Python packages.

```bash
python3 -m venv /tmp/benri-docs-venv
/tmp/benri-docs-venv/bin/python -m pip install -r documentation/requirements.txt
/tmp/benri-docs-venv/bin/python scripts/build-docs-site.py --output dist/docs
cargo build --manifest-path core/Cargo.toml --locked
core/target/debug/benri-core serve-docs dist/docs 127.0.0.1:8081
```

Open `http://127.0.0.1:8081/`. This command runs only the generated documentation
server: it requires no PostgreSQL database, administrator, Cloud account or
payment keys. It does not activate a theme or change existing CMS pages. The
default bind address is loopback on port 8081; pass an explicit bind address
when running behind a container/reverse proxy.

If the Python packages are already available, `npm run docs:build` is the
equivalent build command. For a path-based preview, build with `--base-path
/docs`; the Core docs server reads that mount path from the generated
`benri-docs.json`. The root path remains the default for `docs.benri.com`.

## Reuse the starter for another project

Copy [the site configuration](../documentation/site.json), then change:

- `project_name`, `description`, `language` and `home_url` for project identity;
  optional `logo_text` or `logo_url` for branding.
- `source_root`, resolved relative to the configuration file, for the source tree.
- `source_url` and `raw_source_url` for repository file and image links.
- `navigation` groups and ordered pages, each with a title, unique slug and
  source path inside the source root. A page may set `language` to mark its
  article language for assistive tools; navigation labels still follow the site
  language. One page uses an empty slug for the index.
- `base_path`: `/` for a dedicated docs domain, or a path such as `/docs`.

Build using your configuration:

```bash
python3 scripts/build-docs-site.py --config /path/to/project/site.json --output /tmp/project-docs
core/target/debug/benri-core serve-docs /tmp/project-docs
```

The starter provides grouped navigation, breadcrumbs, heading anchors, an
article table of contents, syntax-highlighted code with copy controls, adjacent
article links and browser search. Styling and browser behavior live in
`documentation/assets/`. Search works from the generated local index and does
not use an external service. `language` selects English or Polish interface
labels and declares the content language; it does not translate authored guides.

## Separate, translated user guides

The **User guides** section is separate from the technical documentation. It has
six task-based chapters in English and Polish at `/user-guide/en/` and
`/user-guide/pl/`. Its language switcher keeps the current chapter while changing
the article, navigation, search labels, breadcrumbs and previous/next links.
Search covers only that section and language. The technical documentation has
its own navigation and search index.

Configure reusable translated sections with `localized_sections` in
`documentation/site.json`. Each section declares a unique `slug`, a
`default_language`, and a `languages` object. Each language supplies a native
`label`, localized `title` and optional `description`, plus its own `navigation`
groups with translated Markdown sources. Use the same chapter slugs in every
language, including an empty slug for the section's first page. The build rejects
missing chapters, duplicate routes and unsupported interface languages. English
and Polish currently have complete interface translations.

Every language receives its own generated search index and full page language.
Links between selected source files are rewritten across sections. The section
entry, such as `/user-guide/`, opens its default language. Optional top-level
`aliases` map old slugs to existing page slugs; `/user-guide-pl/` continues to open
the Polish guide. Mounting the site under `/docs` also prefixes these routes,
language links and search indexes. No browser script is needed to switch language.

Guide sources live under `docs/user-guides/en/` and `docs/user-guides/pl/`.
When BenriCMS adds a fully supported language, supply its translated chapters,
navigation and interface labels before adding it to this section.

Links between selected source guides become published article links. Other
relative source links point to the configured repository; images use the raw
source URL. Article content comes from the source guides. Editing Markdown and
rebuilding updates the output; editing articles through Builder is not yet
implemented. Markdown is trusted project content, not a sanitizer for anonymous
visitor submissions. Do not put credentials in the selected guides.

The builder only replaces an empty directory or an output marked as its own
previous build. Keep outputs in a dedicated directory. The server requires the
generated manifest and index, rejects symlinks in the output tree, and returns
HTTP 404 for missing articles rather than a misleading homepage response.

## Product homepage in Builder

Use the [BenriCMS theme starter](../themes/benri/README.md) in a separate CMS
installation. Choose the BenriCMS theme, create a page from the English or Polish
homepage template and save it at `/`. This uses existing CMS components and
does not require another WASM package. Existing saved pages are never replaced
by adding the theme files.

The homepage distinguishes free-forever self-hosting from planned paid BenriCMS
Cloud hosting. Hosting/demo/checkout are upcoming until the real service is
ready. Documentation-domain links are intended launch addresses; DNS and
ownership have not yet been configured. Self-hosting actions point to the published `/self-hosting/` guide, built
from the same repository Markdown. The local website launcher and
[visitor trial](trying-benri.md) resolve canonical docs/app links to their
running local services.

## Package and host the docs

The standard [Dockerfile](../Dockerfile) builds the documentation and includes
it at `/app/documentation/site`. Run a separate container from the same CMS
image, with command `./benri-core serve-docs /app/documentation/site
0.0.0.0:8081`. The normal CMS container continues to serve the editable website.
The docs container needs no database or writable uploads volume.

After obtaining the domain, a reverse proxy can route `benri.com` to the product
CMS and `docs.benri.com` to the docs container. The example
[Caddy configuration](../deploy/Caddyfile.benri) describes those upstreams.
It is a deployment template, not evidence that DNS, HTTPS or services are live.
Keep the upstream ports private to the proxy and follow
[production configuration](production-security.md) for the CMS service.

## Verification

```bash
npm run test:docs
npm run test:docs-site
cargo test --manifest-path core/Cargo.toml documentation_site
```

The site tests generate both BenriCMS guides and a differently branded fixture,
check link/anchor rewriting, search data and path validation. Core tests cover
static routes, missing-page status and output validation without network sockets.
Browser search, clipboard access, keyboard use and mobile layout still require
an actual browser on the served output. See [testing](TESTING.md).
