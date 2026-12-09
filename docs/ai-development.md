# AI-assisted development

AI tools are optional. BenriCMS builds and runs without an AI service or an API
key. The repository's shared instructions are [AGENTS.md](../AGENTS.md); humans
use the same [contribution](../CONTRIBUTING.md) and [verification](TESTING.md)
standards.

## Prepare a usable workspace

1. Clone the repository and open its Git root, rather than a parent directory
   containing unrelated projects. Use **BenriCMS** consistently for the project
   and product. Preserve technical package names and saved identifiers.
2. Follow [development](development.md): install Rust, Node.js, dependencies,
   component tooling, and a disposable PostgreSQL database. Build plugin
   artifacts before asking an agent to verify plugin rendering.
3. Read [status](status.md) and [architecture](ARCHITECTURE.md). Identify the
   canonical guide for the area you want changed. Historical design plans do
   not override current source.
4. Check `git status --short`. Tell the assistant which existing changes belong
   to you and the scope it may edit. Keep production credentials and private
   content outside the test workspace.
5. Make the needed tools available: shell and build tools for code work,
   disposable DB/Docker for persistence tests, browser access for editor/public
   interaction checks. Hosted or restricted environments may lack these; tell
   the assistant to report limits instead of claiming acceptance.

## Codex

Install and sign in using the official [Codex CLI guide](https://learn.chatgpt.com/docs/codex/cli),
or open the checkout in a supported Codex editor/app. From the repository root,
start a terminal session with:

```bash
codex
```

As the first prompt, use:

```text
Read AGENTS.md and CONTRIBUTING.md. List the project instruction files you
loaded, summarize the relevant architecture, inspect Git status, and report
which verification tools and services are available. Do not edit files yet.
```

Codex discovers repository `AGENTS.md` guidance along the path from the Git root
to the working directory. Nested guidance can specialize parent guidance;
`AGENTS.override.md` takes priority over `AGENTS.md` at the same directory.
Instruction discovery happens when a session starts, so start a fresh session
after changing the guide. See the official
[AGENTS.md documentation](https://learn.chatgpt.com/docs/agent-configuration/agents-md).

Personal client defaults belong in your own configuration. A project may use
`.codex/config.toml` for shared defaults, but Codex loads project configuration
only for trusted projects. This repository does not require such a file or a
particular model, MCP server, or approval preset. Review any added configuration
before trusting it; see [Codex configuration](https://learn.chatgpt.com/docs/config-file/config-basic).

Do not relax client/organization restrictions to make a task appear complete.
Grant service access only when needed and authorized. A task mentioning
"deploy" in a guide is not permission to deploy.

## Other assistants

Do not assume another assistant automatically loads `AGENTS.md`. Explicitly
attach/link it with the relevant feature guide, or configure the tool's supported
project-instruction mechanism to read it. Keep durable project rules here rather
than copying incompatible versions into several tool-specific files. Keep
provider credentials and personal preferences outside committed instructions.

## Give a bounded task

A useful request states the user problem, allowed scope, compatibility needs,
observable result, and required evidence. For example:

```text
In BenriCMS only, add an optional label to the native Badge block. Preserve
saved layouts and existing schema defaults. Trace the definition, Rust renderer,
Builder controls, EN/PL text and theme CSS before editing. Add regression
coverage for missing and explicit values. Verify save/reload plus preview and
published output in a browser if available, and report exactly what could not
be tested. Update the canonical docs. Do not publish or deploy.
```

For an external plugin:

```text
Follow plugins/README.md to create a UI-only WASM component with no DB or JS
capabilities. Keep the component separate from native Core blocks, build and
copy the artifact declared by its manifest, restart Core, and verify discovery,
schema defaults and rendering. Include a reproducible fixture and document the
commands actually run. Do not infer a hosted plugin download/upload service.
```

For a review:

```text
Review this diff against AGENTS.md and the current source, not historical plans.
Check permissions, saved-content compatibility, schema/default/renderer parity,
runtime artifact freshness, script/consent policy, localization and missing
verification. Give concrete findings with file locations and triggers. Do not
edit or deploy.
```

## Project-specific checks an assistant must understand

- Basic blocks live under `core/src/blocks`; they have embedded definitions and
  need a Core rebuild. They have no separate WASM artifact.
- External plugins live under `plugins`, use WIT and `cargo component`, and need
  their built artifact copied to the manifest's `wasm` filename. Merely running
  Rust unit tests does not update the component Core loads.
- Builder previews use rendered HTML with theme CSS, including Shadow DOM.
  Preserve inline editing markers and verify the saved public page separately.
- Saving a page changes its live layout; there is no generic staged publish API.
- Changes often span schema, Core, editor, CSS, localization, and tests. A
  screenshot or isolated fixture alone does not establish integration.
- UI authorization controls do not replace the server policy in `auth.rs`.
  Raw HTML/script and SVG trust limits are documented in
  [security configuration](production-security.md).
- `npm test` does not run PostgreSQL integration contracts or browser fixtures.
  [Testing](TESTING.md) explains the separate gates.
- A Docker container existing is not database readiness; use the actual health
  endpoints and inspect sanitized errors before rebuilding/reinstalling.

## Review generated work

Read the diff yourself. Ask for commands and outcomes, including failed,
blocked, or skipped checks. Distinguish source-level reasoning, unit tests,
compiled artifacts, isolated fixtures, live browser behavior, and hosted CI.
Review dependencies and copied code/assets for provenance and license notices.
Do not submit generated explanations you cannot verify or code you cannot
maintain.

Keep reusable architectural facts in the canonical docs and concise durable
rules in `AGENTS.md`. Keep a one-off task's plan/results in its issue or PR,
without secrets. If a tool's product behavior changes, refresh the official
setup links above instead of treating this guide as a substitute for vendor
documentation.
