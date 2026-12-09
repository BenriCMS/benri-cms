# BenriCMS

[![Builder](https://github.com/BenriCMS/benri-cms/actions/workflows/builder.yml/badge.svg?branch=main)](https://github.com/BenriCMS/benri-cms/actions/workflows/builder.yml)
[![Documentation](https://github.com/BenriCMS/benri-cms/actions/workflows/docs.yml/badge.svg?branch=main)](https://github.com/BenriCMS/benri-cms/actions/workflows/docs.yml)
[![PostgreSQL](https://github.com/BenriCMS/benri-cms/actions/workflows/postgresql.yml/badge.svg?branch=main)](https://github.com/BenriCMS/benri-cms/actions/workflows/postgresql.yml)
[![Secrets](https://github.com/BenriCMS/benri-cms/actions/workflows/secrets.yml/badge.svg?branch=main)](https://github.com/BenriCMS/benri-cms/actions/workflows/secrets.yml)

BenriCMS is an open-source content management system for building and updating
websites in your browser. Arrange pages with reusable components, write blog
posts, manage images, and control your site's appearance from one visual editor.
You run the application and keep your content and uploads on your own server.

**Status: alpha.** BenriCMS already powers two live websites, but APIs, saved-data
formats, and installation workflows are still evolving. Expect rough edges and
breaking changes. See [current capabilities and known limits](docs/status.md).

[Documentation](docs/README.md) · [Self-hosting](docs/self-hosted-alpha.md) ·
[Contributing](CONTRIBUTING.md) · [Roadmap and issues](docs/specifications.md)

## What you can build

Use BenriCMS for landing pages, blogs, and other content-focused websites.
The project includes editable website templates and a reusable documentation
starter for publishing Markdown guides.

- **Edit visually:** build page layouts with nested components, inline text
  editing, and reusable navigation and footers.
- **Publish content:** create pages and blog posts, manage images, and adjust
  colors, fonts, and themes.
- **Choose your language:** the administration interface and user guides are
  available in English and Polish.
- **Add site features:** use bundled components and optional SEO and
  cookie-consent integrations.
- **Extend the system:** develop native blocks in Rust or larger components
  as WebAssembly plugins.

Public pages are rendered on the server. React powers the administration
interface; visitors do not need React to read your site. Interactive components
can still use JavaScript.

## Try it locally

You need Git, Docker Engine or Docker Desktop, and the Docker Compose plugin.
The container build includes the Rust and JavaScript toolchains, so you do not
need to install them on your computer to evaluate the application.

```bash
git clone https://github.com/BenriCMS/benri-cms.git
cd benri-cms
docker compose -f docker-compose.local.yml up --build
```

The first build downloads dependencies and compiles the application and plugins;
it can take several minutes. Check free space in Docker's storage location,
which can be on a different disk from this checkout.

When the application is healthy, open <http://localhost:8080/admin/>. Create the
first administrator using the default local setup token
`local-alpha-setup-token-change-me`, then create and save a page. Open that page's
address on <http://localhost:8080> to see the result.

This Compose configuration uses development credentials and publishes port 8080
on the host's network interfaces. Evaluate it on a trusted local machine. For a
public server, follow the [self-hosting guide](docs/self-hosted-alpha.md) instead.

To stop the local application while keeping its content:

```bash
docker compose -f docker-compose.local.yml down
```

Database records and uploads live in Docker volumes. Do not remove those volumes
unless you intend to erase the installation. For source development with live
editor reloading, follow [Contributing](CONTRIBUTING.md#development-setup).

## What to expect during alpha

Saving a page currently updates the live website. Separate page drafts,
version history, and a rollback interface are not available yet. Keep backups
of both PostgreSQL and uploaded files before updates.

The editor currently assumes trusted authors. Read the
[security guidance](docs/production-security.md) before allowing others to edit
content or installing third-party plugins.

The [issue backlog](docs/specifications.md) separates alpha improvements,
verification work, later hosting plans, and proposals that still need a decision.
An open proposal is not a promised feature or release date.

## Free self-hosting and managed hosting

All self-hosted CMS features are free. You provide the server, storage, and
domain; there is no BenriCMS software subscription or Cloud account requirement.

BenriCMS Cloud is planned paid managed hosting for the same CMS. Hosting will
pay for infrastructure and operations. Hosted account signup, checkout, and
automatic publication are not available yet; the repository includes local trial
tooling for development.

## Install on your own server

Follow the [self-hosted setup guide](docs/self-hosted-alpha.md#install) for a
Linux server with Docker Compose and your own domain. The stack runs BenriCMS,
PostgreSQL, and Caddy for HTTPS; you do not need to install Rust, Node.js, or a
separate database server on the host.

The guide covers DNS and ports, private configuration and secrets, building and
starting the services, first-administrator setup, readiness and persistence
checks, backups, updates, and troubleshooting. For a smaller server, you can
[build an image elsewhere and transfer it](docs/docker-image-install.md).
Review the alpha limitations before using it for important content.

## Find your next step

| You want to… | Start here |
| --- | --- |
| Update a website without coding | [English user guide](docs/user-guides/en/index.md) or [Polski](docs/user-guides/pl/index.md) |
| Install and run your own site | [Self-hosting](docs/self-hosted-alpha.md) and [image installation](docs/docker-image-install.md) |
| Develop or contribute | [Contributing](CONTRIBUTING.md) and [development setup](docs/development.md) |
| Understand the design | [Architecture](docs/ARCHITECTURE.md) and [API reference](docs/API.md) |
| Build blocks or plugins | [Native blocks](docs/builtin-blocks.md) and [WASM plugins](plugins/README.md) |
| Find a task or propose an improvement | [Specifications and issue backlog](docs/specifications.md) |

## Contribute

Documentation, translations, bug reports, testing, and code contributions are
welcome. You do not need to understand the whole system to help. Start with a
small issue labeled [good first issue](https://github.com/BenriCMS/benri-cms/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22)
or [help wanted](https://github.com/BenriCMS/benri-cms/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22help%20wanted%22),
then follow the [contributing guide](CONTRIBUTING.md).

Use plain Conventional Commits without emojis in commit messages or pull request
titles. Everyone participating in project spaces follows the
[Code of Conduct](CODE_OF_CONDUCT.md). Report suspected vulnerabilities through
[the private reporting guidance](SECURITY.md).

## License

BenriCMS is licensed under the [GNU General Public License version 3 only](LICENSE)
(`GPL-3.0-only`). See [licensing and attribution](CONTRIBUTING.md#licensing-and-attribution)
when contributing third-party code or assets.
Bundled code/icon notices and the locked dependency inventory are in
[Third-party notices](THIRD_PARTY_NOTICES.md).

Project authorship is acknowledged in [Authors](AUTHORS.md).
