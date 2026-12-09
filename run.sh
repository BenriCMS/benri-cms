#!/bin/bash

# Script to run both Core and Builder
# Usage: ./run.sh [start|stop|restart|status]

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CORE_DIR="$SCRIPT_DIR/core"
BUILDER_DIR="$SCRIPT_DIR/builder"
PLUGINS_DIR="$SCRIPT_DIR/plugins"
PID_FILE="$SCRIPT_DIR/.run.pid"
LOG_DIR="$SCRIPT_DIR/logs"

# Create logs directory
mkdir -p "$LOG_DIR"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function to build plugins
build_plugins() {
    echo -e "${YELLOW}Building plugins...${NC}"
    
    # cargo-component builds these plugins for WASI Preview 2.
    if ! rustup target list --installed 2>/dev/null | grep -q "wasm32-wasip2"; then
        echo -e "${YELLOW}Installing wasm32-wasip2 target...${NC}"
        rustup target add wasm32-wasip2
    fi
    
    cd "$PLUGINS_DIR"
    
    # Use shared target directory to avoid path issues
    export CARGO_TARGET_DIR="$SCRIPT_DIR/target/plugins"
    
    # Build each plugin
    for plugin_dir in */; do
        PLUGIN_DIR="${plugin_dir%/}"
        if [ -f "${plugin_dir}plugin.json" ]; then
            echo -e "  Building ${PLUGIN_DIR}..."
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
                
                # Build as a WebAssembly Component using cargo-component.
                # Keep the target and output path aligned with build.sh. More
                # importantly, preserve cargo's exit status so a broken or
                # missing renderer cannot be hidden behind a successful start.
                cargo component build --target wasm32-wasip2 --release
                
                # Copy WASM component file to plugin directory
                # cargo-component outputs to target/wasm32-wasip1/release/<name>.wasm
                # cargo-component emits the adapted component in the wasip1
                # output directory even when wasm32-wasip2 is requested.
                WASM_PATH="${CARGO_TARGET_DIR}/wasm32-wasip1/release"
                if [ -f "${WASM_PATH}/${PLUGIN_NAME}.wasm" ]; then
                    cp "${WASM_PATH}/${PLUGIN_NAME}.wasm" "${WASM_FILE}"
                    echo -e "  ${GREEN}✓${NC} Built ${WASM_FILE}"
                elif [ -f "${WASM_PATH}/lib${PLUGIN_NAME}.wasm" ]; then
                    cp "${WASM_PATH}/lib${PLUGIN_NAME}.wasm" "${WASM_FILE}"
                    echo -e "  ${GREEN}✓${NC} Built ${WASM_FILE}"
                else
                    echo -e "  ${RED}✗${NC} Failed to build ${PLUGIN_DIR} - WASM component file not found"
                    echo -e "  ${RED}✗${NC} Expected: ${WASM_PATH}/${PLUGIN_NAME}.wasm or ${WASM_PATH}/lib${PLUGIN_NAME}.wasm"
                fi
            elif [ -f "package.json" ]; then
                # AssemblyScript/JavaScript plugin - build with npm/pnpm
                if command -v pnpm &> /dev/null; then
                    pnpm install 2>&1 | grep -v "^$" || true
                    pnpm run build 2>&1 | grep -v "^$" || true
                elif command -v npm &> /dev/null; then
                    npm install 2>&1 | grep -v "^$" || true
                    npm run build 2>&1 | grep -v "^$" || true
                else
                    echo -e "  ${RED}✗${NC} pnpm or npm not found"
                    cd ..
                    continue
                fi
                
                # Check if WASM file was created
                if [ -f "${WASM_FILE}" ]; then
                    echo -e "  ${GREEN}✓${NC} Built ${WASM_FILE}"
                else
                    echo -e "  ${RED}✗${NC} Failed to build ${PLUGIN_DIR} - WASM file not found: ${WASM_FILE}"
                fi
            else
                echo -e "  ${YELLOW}⚠${NC} No supported build system found for ${PLUGIN_DIR}"
            fi
            
            cd ..
        fi
    done
    
    cd "$SCRIPT_DIR"
}

# Function to check if process is running
is_running() {
    if [ -f "$PID_FILE" ]; then
        local pid=$(cat "$PID_FILE")
        if ps -p "$pid" > /dev/null 2>&1; then
            return 0
        fi
    fi
    return 1
}

ensure_process_running() {
    local pid="$1"
    local label="$2"
    local log_file="$3"

    if ! ps -p "$pid" > /dev/null 2>&1; then
        echo -e "${RED}✗ ${label} failed to start${NC}"
        echo "Last log lines from ${log_file}:"
        tail -n 20 "$log_file" 2>/dev/null || true
        return 1
    fi
}

# Function to start Core
start_core() {
    echo -e "${GREEN}Starting BenriCMS Core...${NC}"
    cd "$CORE_DIR"
    
    cargo build
    
    # Set plugins directory environment variable
    export CMS_PLUGINS_DIR="$SCRIPT_DIR/plugins"
    
    # Run Core
    RUST_LOG=debug,tower_http=debug CMS_PLUGINS_DIR="$PLUGINS_DIR" cargo run > "$LOG_DIR/core.log" 2>&1 &
    
    CORE_PID=$!
    echo $CORE_PID > "$PID_FILE.core"
    echo -e "${GREEN}Core started (PID: $CORE_PID)${NC}"
    echo "Core logs: $LOG_DIR/core.log"
}

# Function to start Builder
start_builder() {
    echo -e "${GREEN}Starting BenriCMS...${NC}"
    cd "$BUILDER_DIR"
    
    # Check if node_modules exists
    if [ ! -d "node_modules" ]; then
        echo -e "${YELLOW}Installing Builder dependencies...${NC}"
        if command -v pnpm &> /dev/null; then
            pnpm install
        fi
    fi
    
    # Run Builder dev server
    if command -v pnpm &> /dev/null; then
        pnpm run dev > "$LOG_DIR/builder.log" 2>&1 &
    fi
    
    BUILDER_PID=$!
    echo $BUILDER_PID > "$PID_FILE.builder"
    echo -e "${GREEN}Builder started (PID: $BUILDER_PID)${NC}"
    echo "Builder logs: $LOG_DIR/builder.log"
}

# Function to stop processes
stop_all() {
    echo -e "${YELLOW}Stopping CMS services...${NC}"
    
    if [ -f "$PID_FILE.core" ]; then
        CORE_PID=$(cat "$PID_FILE.core")
        if ps -p "$CORE_PID" > /dev/null 2>&1; then
            kill "$CORE_PID" 2>/dev/null || true
            echo -e "${GREEN}Core stopped${NC}"
        fi
        rm -f "$PID_FILE.core"
    fi
    
    if [ -f "$PID_FILE.builder" ]; then
        BUILDER_PID=$(cat "$PID_FILE.builder")
        if ps -p "$BUILDER_PID" > /dev/null 2>&1; then
            kill "$BUILDER_PID" 2>/dev/null || true
            echo -e "${GREEN}Builder stopped${NC}"
        fi
        rm -f "$PID_FILE.builder"
    fi
    
    # Also kill any remaining processes
    pkill -f "benri-core" 2>/dev/null || true
    pkill -f "vite" 2>/dev/null || true
    
    echo -e "${GREEN}All services stopped${NC}"
}

# Function to show status
show_status() {
    echo -e "${YELLOW}CMS Services Status:${NC}"
    echo ""
    
    if [ -f "$PID_FILE.core" ]; then
        CORE_PID=$(cat "$PID_FILE.core")
        if ps -p "$CORE_PID" > /dev/null 2>&1; then
            echo -e "${GREEN}✓ Core is running (PID: $CORE_PID)${NC}"
            echo "  URL: http://localhost:8080"
        else
            echo -e "${RED}✗ Core is not running${NC}"
        fi
    else
        echo -e "${RED}✗ Core is not running${NC}"
    fi
    
    if [ -f "$PID_FILE.builder" ]; then
        BUILDER_PID=$(cat "$PID_FILE.builder")
        if ps -p "$BUILDER_PID" > /dev/null 2>&1; then
            echo -e "${GREEN}✓ Builder is running (PID: $BUILDER_PID)${NC}"
            echo "  URL: http://localhost:3000/admin/"
        else
            echo -e "${RED}✗ Builder is not running${NC}"
        fi
    else
        echo -e "${RED}✗ Builder is not running${NC}"
    fi
    
    echo ""
    echo "Logs:"
    echo "  Core: $LOG_DIR/core.log"
    echo "  Builder: $LOG_DIR/builder.log"
}

# Main logic
case "${1:-start}" in
    start)
        if [ -f "$PID_FILE.core" ] || [ -f "$PID_FILE.builder" ]; then
            echo -e "${YELLOW}Services may already be running. Use 'stop' first or 'restart'.${NC}"
            show_status
            exit 1
        fi
        
        # Build plugins before starting
        build_plugins
        echo ""
        
        start_core
        sleep 2  # Wait a bit for Core to start
        ensure_process_running "$CORE_PID" "Core" "$LOG_DIR/core.log"
        start_builder
        sleep 1
        ensure_process_running "$BUILDER_PID" "Builder" "$LOG_DIR/builder.log"
        
        echo ""
        echo -e "${GREEN}✓ CMS is running!${NC}"
        echo ""
        echo "Core:    http://localhost:8080"
        echo "Builder: http://localhost:3000"
        echo ""
        echo "To stop: ./run.sh stop"
        echo "To view logs: tail -f logs/core.log or tail -f logs/builder.log"
        ;;
    
    stop)
        stop_all
        ;;
    
    restart)
        stop_all
        sleep 2
        # Build plugins before restarting
        build_plugins
        echo ""
        start_core
        sleep 2
        ensure_process_running "$CORE_PID" "Core" "$LOG_DIR/core.log"
        start_builder
        sleep 1
        ensure_process_running "$BUILDER_PID" "Builder" "$LOG_DIR/builder.log"
        echo ""
        echo -e "${GREEN}✓ CMS restarted!${NC}"
        ;;
    
    status)
        show_status
        ;;
    
    *)
        echo "Usage: $0 [start|stop|restart|status]"
        echo ""
        echo "Commands:"
        echo "  start   - Start Core and Builder (default)"
        echo "  stop    - Stop all services"
        echo "  restart - Restart all services"
        echo "  status  - Show status of services"
        exit 1
        ;;
esac
