#!/bin/bash
set -e

# cargo-component builds these plugins for WASI Preview 2.
if ! rustup target list --installed | grep -q "wasm32-wasip2"; then
    echo "Installing wasm32-wasip2 target..."
    rustup target add wasm32-wasip2
fi

echo "Building CMS Plugins..."
cd plugins

# Use shared target directory to avoid path issues
export CARGO_TARGET_DIR="$(pwd)/../target/plugins"

# Build each plugin
for plugin_dir in */; do
    PLUGIN_DIR="${plugin_dir%/}"
    if [ -f "${plugin_dir}plugin.json" ]; then
        echo "Building plugin: ${PLUGIN_DIR}"
        cd "${plugin_dir}"
        
        WASM_FILE=$(grep '"wasm"' plugin.json | cut -d'"' -f4)
        
        # Check if it's a Rust plugin (Cargo.toml) or AssemblyScript/JS plugin (package.json)
        if [ -f "Cargo.toml" ]; then
            # Rust plugin - build with cargo-component for WIT + Component Model
            # Get lib name from Cargo.toml (under [lib] section)
            PLUGIN_NAME=$(grep -A 5 '^\[lib\]' Cargo.toml | grep '^name =' | cut -d'"' -f2)
            if [ -z "$PLUGIN_NAME" ]; then
                # Fallback to package name if lib name not found
                PLUGIN_NAME=$(grep '^name =' Cargo.toml | head -1 | cut -d'"' -f2 | tr '-' '_')
            fi
            
            # Build as WebAssembly Component using cargo-component ONLY
            # cargo-component handles everything: WIT bindings, component creation, exports
            # NO wit-bindgen, NO export!, NO wasm-tools - just cargo component
            cargo component build --target wasm32-wasip2 --release
            
            # Copy WASM component file to plugin directory.
            # cargo-component emits the adapted component in the wasip1
            # output directory even when wasm32-wasip2 is requested.
            WASM_PATH="${CARGO_TARGET_DIR}/wasm32-wasip1/release"
            if [ -f "${WASM_PATH}/${PLUGIN_NAME}.wasm" ]; then
                cp "${WASM_PATH}/${PLUGIN_NAME}.wasm" "${WASM_FILE}"
            elif [ -f "${WASM_PATH}/lib${PLUGIN_NAME}.wasm" ]; then
                cp "${WASM_PATH}/lib${PLUGIN_NAME}.wasm" "${WASM_FILE}"
            else
                echo "  ✗ WASM component file not found for ${PLUGIN_NAME}"
                echo "  ✗ Expected: ${WASM_PATH}/${PLUGIN_NAME}.wasm or ${WASM_PATH}/lib${PLUGIN_NAME}.wasm"
                exit 1
            fi
        elif [ -f "package.json" ]; then
            # AssemblyScript/JavaScript plugin - build with npm/pnpm
            if command -v pnpm &> /dev/null; then
                pnpm install
                pnpm run build
            elif command -v npm &> /dev/null; then
                npm install
                npm run build
            else
                echo "  ✗ pnpm or npm not found"
                exit 1
            fi
            
            # Check if WASM file was created
            if [ ! -f "${WASM_FILE}" ]; then
                echo "  ✗ WASM file not found: ${WASM_FILE}"
                exit 1
            fi
        else
            echo "  ✗ No supported build system found"
            exit 1
        fi
        
        echo "  ✓ Built ${WASM_FILE}"
        cd ..
    fi
done

cd ..

echo ""
echo "Building BenriCMS Core..."
cd core
cargo build --release
cd ..

echo ""
echo "Building benri-cms..."
cd builder
if command -v pnpm &> /dev/null; then
    pnpm install
    pnpm run build
else
    npm install
    npm run build
fi
cd ..

echo ""
echo "Build complete!"
echo "Core binary: core/target/release/benri-core"
echo "Builder static files: builder/dist"
echo "Built-in blocks: compiled into Core"
echo "Extension plugins: plugins/*/*.wasm"
