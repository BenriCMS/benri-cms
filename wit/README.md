# WIT contract for BenriCMS components

[`plugin.wit`](plugin.wit) is the host-side WebAssembly Component Model contract
for BenriCMS. Core generates Wasmtime bindings from this file in
[`core/src/plugin.rs`](../core/src/plugin.rs). Built-in visual blocks are native
Rust functions and do not implement WIT; see
[built-in blocks](../docs/builtin-blocks.md).

For a complete Rust package, manifest and build procedure, use the
[plugin development guide](../plugins/README.md). Setup and test commands live in
[development](../docs/development.md) and [testing](../docs/TESTING.md).

## Worlds

The canonical package is `root:component` and contains three worlds:

| World | Manifest type | Imports | Exports |
| --- | --- | --- | --- |
| `root` | `ui` | No plugin DB imports | `render` |
| `core-plugin` | `core` | `root:component/db` | `on-init`, `get-owned-tables` |
| `db-ui-plugin` | `db-ui` | `root:component/db` | `render` |

A core/data plugin does **not** export `render`. A DB-UI plugin does **not**
export lifecycle hooks. Local UI packages may use a different local world/package
name while retaining the same exported function; existing examples use both
`world plugin` and `world root`. For DB plugins retain the canonical imported
interface identity `root:component/db`; changing that namespace breaks host
linking. Do not copy a UI-only WIT file for a DB plugin.

These are the relevant world declarations from the canonical file:

```wit
world root {
    export render: func(data: string, context: string) -> string;
}

world core-plugin {
    import db;
    export on-init: func() -> result<_, string>;
    export get-owned-tables: func() -> string;
}

world db-ui-plugin {
    import db;
    export render: func(data: string, context: string) -> string;
}
```

Each plugin normally has `plugins/<id>/wit/world.wit` containing its package,
needed interfaces and one selected world. Use the complete canonical interface
below with the desired world, or inspect `blog-core` and `blog-list` for local
examples. A WIT world declaration alone does not set the manifest type or grant
capabilities; configure both.

## Render and lifecycle values

`render(data, context)` receives JSON strings and returns an HTML string.
`data` is the block's saved data. Core supplies a context with `route_params`,
`query_params`, `collections` (currently empty), `block_id` and `current_time`
(server UTC). Builder preview generally has no route parameters. There is no
universal preview flag in this WIT context.

`on-init` returns success or an error string. Core invokes it for core-type
plugins during startup; make it idempotent. `get-owned-tables` returns a JSON
array of table names, but current host authorization is derived from
`plugin.json`'s `capabilities.db`, not from calling this export. The export is
still required by the core-plugin contract.

## Database interface

The current interface is:

```wit
package root:component;

interface db {
    ensure-table: func(schema: string) -> result<bool, string>;
    insert: func(table-name: string, data: string) -> result<string, string>;
    find: func(table-name: string, query: string) -> result<string, string>;
    count: func(table-name: string, query: string) -> result<u64, string>;
    find-by-id: func(table-name: string, id: string) -> result<option<string>, string>;
    update: func(table-name: string, id: string, data: string) -> result<bool, string>;
    delete: func(table-name: string, id: string) -> result<bool, string>;
}
```

| Function | Input/output meaning |
| --- | --- |
| `ensure-table` | JSON logical schema; `true` when its registered schema is created/changed, `false` when identical |
| `insert` | JSON object; returns the host-assigned record ID |
| `find` | JSON query object; returns a JSON array string |
| `count` | JSON query object; returns the count |
| `find-by-id` | Record ID; returns an optional JSON object string |
| `update` | Record ID and JSON field updates; returns whether a record was updated |
| `delete` | Record ID; returns whether a record was deleted |

Generated Rust uses `bindings::root::component::db` with snake_case function
names (`ensure_table`, `find_by_id`). Host calls can return an error string for
bad JSON, missing tables, disallowed access, or repository failures. WIT
`result` is not an HTTP response.

The host enforces owned-table access for schema changes and mutations. Reads
can also target tables listed in the manifests of direct dependencies.
Dependency access does not permit writes. Core resolves dependency table owners
in the repository rather than exposing arbitrary SQL.

Current storage uses PostgreSQL logical schemas and JSONB records, not one
physical SQL table per plugin. See the [storage and query limitations in the
plugin guide](../plugins/README.md#db-payloads-and-current-storage-behavior)
before relying on annotations such as `unique`, `features` or type changes.
The implemented query key is `order_by`; the canonical file's informal
`order-by` comment is not a JSON key specification.

## Bindings and builds

Use `cargo-component` 0.21.1 and the repository's Rust/WASI toolchain. Core
expects an adapted **component**, not a plain `wasm32-unknown-unknown` module.
From the repository root, an existing UI package can be rebuilt with:

```bash
rustup target add wasm32-wasip2
CARGO_TARGET_DIR="$PWD/target/plugins" cargo component build \
  --manifest-path plugins/video-embed/Cargo.toml --target wasm32-wasip2 --release
cp target/plugins/wasm32-wasip1/release/video_embed.wasm \
  plugins/video-embed/video_embed.wasm
cargo test --manifest-path plugins/video-embed/Cargo.toml
```

The adapted output path above is the one used by the pinned component tool and
repository build scripts, despite the requested `wasm32-wasip2` target. Verify
actual output if changing the toolchain. The filename copied into the plugin
must match its manifest's `wasm` field. Build once before native tests to generate
`src/bindings.rs`; generated files are not maintained by hand. Restart Core with
the correct `CMS_PLUGINS_DIR` before live verification.

If changing `plugin.wit`, update affected local plugin WIT files and guest code,
regenerate/build each affected component, then test host linking, permissions,
lifecycle and rendering. Existing local WIT files are independent copies;
changing only the canonical file does not regenerate their source definitions.

## Boundaries

The WIT contract currently exposes rendering, data lifecycle and DB calls.
It does not expose typed document-head/public-route exports, arbitrary backend
route registration, an HTTP client, or preopened host filesystem access.
`GlobalExtensionProvider` and `ContentMetadataProvider` are Core Rust interfaces,
not WIT interfaces. A manifest's `extensions`, `http` or `fs` fields cannot add
exports/imports that the host linker does not implement.

For architecture choices see [feature development](../docs/feature-development.md),
[the documentation index](../docs/README.md), and
[contributing](../CONTRIBUTING.md).
