# Build freely. Host your way.

Welcome to **BenriCMS**: a visual site builder with server-rendered pages, reusable components and a Rust/WebAssembly extension system.

# The idea behind BenriCMS

The name comes from the Japanese word 便利, which means “handy” or “practical.” It describes something that makes a task easier. A tool can be described this way because it helps you do many different things with less effort.

That’s what we want BenriCMS to be. Our mission is to make it easy to build fast websites. Drag and drop blocks to lay out a page, reuse components as your site grows, and publish it on your own infrastructure.

**Self-host BenriCMS free forever.** All CMS features are available without software fees. You provide your own server and domain. **BenriCMS Cloud** is the planned paid managed hosting service for the same CMS; hosting plans and the live demo are not available yet.

## Use your website

- [Open User guides](../docs/user-guides/en/index.md) for step-by-step help without coding. Choose English or Polish in the language switcher; chapters, navigation and search follow your choice.
- [Open the editing reference](../docs/authoring.md) for additional details.

## Set up a website

If you are responsible for installing BenriCMS, follow the
[self-hosting guide](../docs/self-hosted-alpha.md#install). It takes you through
server requirements, DNS, PostgreSQL, HTTPS, first-administrator setup, backups,
and updates using Docker Compose. You can also
[build an image on another machine and transfer it](../docs/docker-image-install.md).
Developers can use the [source development guide](../docs/development.md).

## Extend your project

Understand the [architecture](../docs/ARCHITECTURE.md), build a [native block](../docs/builtin-blocks.md), or write a [WASM plugin](../plugins/README.md).

## Know the current limits

BenriCMS is under active development. Read [current status and known limits](../docs/status.md) before choosing it for a public installation. The documentation describes implementation and verification boundaries; it does not certify production readiness.

## Documentation for your own project

This documentation site is built from Markdown using a reusable starter. Change the project name, navigation and source paths in `documentation/site.json` to publish documentation for another project. The layout includes search, grouped navigation, a table of contents and code examples.
