use crate::content_repository::ContentRepository;
use crate::plugin_repository::PluginRepository;
use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use wasmtime::component::{Component, InstancePre, Linker, ResourceTable};
use wasmtime::*;
use wasmtime_wasi::{IoView, WasiCtx, WasiCtxBuilder, WasiView};

// Generate bindings for UI-only plugins (no DB access)
wasmtime::component::bindgen!({
    path: "../wit/plugin.wit",
    world: "root",
    async: false,
});

// Generate bindings for core plugins (lifecycle + DB)
mod core_bindings {
    wasmtime::component::bindgen!({
        path: "../wit/plugin.wit",
        world: "core-plugin",
        async: false,
        trappable_imports: true,
    });
}
use core_bindings::CorePlugin;

// Generate bindings for DB UI plugins (render + DB)
mod db_ui_bindings {
    wasmtime::component::bindgen!({
        path: "../wit/plugin.wit",
        world: "db-ui-plugin",
        async: false,
        trappable_imports: true,
    });
}
use db_ui_bindings::DbUiPlugin;

/// Plugin type - determines which WIT world is used
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PluginType {
    /// UI-only plugin - render function only, no DB access
    Ui,
    /// Plugin with DB access during render
    DbUi,
    /// Core plugin - manages data (lifecycle + DB, no render)
    Core,
}

impl Default for PluginType {
    fn default() -> Self {
        Self::Ui
    }
}

/// Plugin capabilities - defines what the plugin can access
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PluginCapabilities {
    /// Whether this plugin renders UI blocks
    #[serde(default)]
    pub ui: bool,

    /// Database tables this plugin owns (can create, read, write, delete)
    #[serde(default)]
    pub db: Vec<String>,

    /// Whether this plugin can make HTTP requests
    #[serde(default)]
    pub http: bool,

    /// Whether this plugin can access the filesystem
    #[serde(default)]
    pub fs: bool,

    /// Whether this plugin can inject JavaScript (<script> tags)
    #[serde(default)]
    pub js: bool,
}

/// Plugin dependencies - defines what other plugins this one depends on
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PluginDependencies {
    /// Other plugins this plugin depends on (can read their tables)
    #[serde(default)]
    pub plugins: Vec<String>,
}

impl PluginCapabilities {
    pub fn is_ui_only(&self) -> bool {
        self.ui && self.db.is_empty() && !self.http && !self.fs && !self.js
    }

    pub fn needs_eager_loading(&self) -> bool {
        !self.db.is_empty() || self.http || self.fs
    }

    pub fn can_inject_js(&self) -> bool {
        self.js
    }
}

/// Rendering backend is independent of the plugin's capabilities and WIT world.
#[derive(Debug, Clone)]
pub enum PluginBackend {
    Builtin,
    Wasm(PathBuf),
}

impl PluginBackend {
    pub fn runtime(&self) -> &'static str {
        match self {
            Self::Builtin => "builtin",
            Self::Wasm(_) => "wasm",
        }
    }

    pub fn is_available(&self) -> bool {
        match self {
            Self::Builtin => true,
            Self::Wasm(path) => path.is_file(),
        }
    }
}

/// Lightweight plugin manifest
#[derive(Debug, Clone)]
pub struct PluginManifest {
    pub id: String,
    pub name: String,
    pub version: String,
    pub backend: PluginBackend,
    pub metadata: Value,
    pub schema: Value,
    pub ui_config: Value,
    pub capabilities: PluginCapabilities,
    pub dependencies: PluginDependencies,
    pub plugin_type: PluginType,
}

/// A renderable component, either built into Core or backed by compiled WASM.
pub struct Plugin {
    pub id: String,
    pub name: String,
    pub version: String,
    pub metadata: Value,
    pub schema: Value,
    pub ui_config: Value,
    pub capabilities: PluginCapabilities,
    pub dependencies: PluginDependencies,
    pub plugin_type: PluginType,
    component: PluginComponent,
}

enum PluginComponent {
    Builtin,
    Wasm(Arc<Component>),
}

pub struct PluginContext {
    pub route_params: HashMap<String, String>,
    pub query_params: HashMap<String, String>,
    pub collections: HashMap<String, Vec<Value>>,
    pub block_id: String,
    pub current_time: String,
}

// Plugin store data - includes WASI context and DB access info
pub struct PluginStoreData {
    pub wasi_ctx: WasiCtx,
    pub table: ResourceTable,
    pub plugin_db: Arc<dyn PluginRepository>,
    pub plugin_id: String,
    /// Tables this plugin owns (can read/write)
    pub owned_tables: HashSet<String>,
    /// Tables this plugin can read (from dependencies)
    pub readable_tables: HashSet<String>,
}

impl IoView for PluginStoreData {
    fn table(&mut self) -> &mut ResourceTable {
        &mut self.table
    }
}

impl WasiView for PluginStoreData {
    fn ctx(&mut self) -> &mut WasiCtx {
        &mut self.wasi_ctx
    }
}

// Implement the DB host interface for both core-plugin and db-ui-plugin worlds
impl core_bindings::root::component::db::Host for PluginStoreData {
    fn ensure_table(&mut self, schema: String) -> Result<Result<bool, String>, anyhow::Error> {
        // Parse schema to get table name
        let schema_json: serde_json::Value = match serde_json::from_str(&schema) {
            Ok(v) => v,
            Err(e) => return Ok(Err(format!("Invalid schema JSON: {}", e))),
        };

        let table_name = match schema_json.get("name").and_then(|v| v.as_str()) {
            Some(name) => name.to_string(),
            None => return Ok(Err("Schema missing 'name' field".to_string())),
        };

        if !self.owned_tables.contains(&table_name) {
            return Ok(Err(format!(
                "Plugin '{}' cannot create table '{}' - not in owned tables",
                self.plugin_id, table_name
            )));
        }

        match self.plugin_db.ensure_plugin_table(&self.plugin_id, &schema) {
            Ok(created) => Ok(Ok(created)),
            Err(e) => Ok(Err(e.to_string())),
        }
    }

    fn insert(
        &mut self,
        table_name: String,
        data: String,
    ) -> Result<Result<String, String>, anyhow::Error> {
        if !self.owned_tables.contains(&table_name) {
            return Ok(Err(format!(
                "Plugin '{}' cannot insert into table '{}' - not in owned tables",
                self.plugin_id, table_name
            )));
        }

        let data: Value = match serde_json::from_str(&data) {
            Ok(v) => v,
            Err(e) => return Ok(Err(format!("Invalid JSON data: {}", e))),
        };

        match self
            .plugin_db
            .insert_plugin_record(&self.plugin_id, &table_name, &data)
        {
            Ok(id) => Ok(Ok(id)),
            Err(e) => Ok(Err(e.to_string())),
        }
    }

    fn find(
        &mut self,
        table_name: String,
        query: String,
    ) -> Result<Result<String, String>, anyhow::Error> {
        tracing::trace!(
            "DB find: plugin='{}' table='{}' owned={:?} readable={:?}",
            self.plugin_id,
            table_name,
            self.owned_tables,
            self.readable_tables
        );

        if !self.owned_tables.contains(&table_name) && !self.readable_tables.contains(&table_name) {
            tracing::debug!(
                "DB find: ACCESS DENIED for plugin '{}' to table '{}'",
                self.plugin_id,
                table_name
            );
            return Ok(Err(format!(
                "Plugin '{}' cannot read from table '{}' - no access",
                self.plugin_id, table_name
            )));
        }

        let query: Value = match serde_json::from_str(&query) {
            Ok(v) => v,
            Err(e) => return Ok(Err(format!("Invalid JSON query: {}", e))),
        };

        // Find which plugin owns this table
        let owner = if self.owned_tables.contains(&table_name) {
            self.plugin_id.clone()
        } else {
            // For dependency tables, find the owner from the full table name pattern
            // Tables are stored as: plugin_id__table_name
            // We need to search across all plugins' tables
            String::new() // Will be resolved in DB layer
        };

        match self
            .plugin_db
            .find_plugin_records(&owner, &table_name, &query)
        {
            Ok(records) => {
                let json = serde_json::to_string(&records).unwrap_or_else(|_| "[]".to_string());
                tracing::trace!("DB find: SUCCESS, {} records returned", records.len());
                Ok(Ok(json))
            }
            Err(e) => {
                tracing::debug!("DB find: ERROR: {}", e);
                Ok(Err(e.to_string()))
            }
        }
    }

    fn count(
        &mut self,
        table_name: String,
        query: String,
    ) -> Result<Result<u64, String>, anyhow::Error> {
        tracing::trace!(
            "DB count: plugin='{}' table='{}' owned={:?} readable={:?}",
            self.plugin_id,
            table_name,
            self.owned_tables,
            self.readable_tables
        );

        if !self.owned_tables.contains(&table_name) && !self.readable_tables.contains(&table_name) {
            tracing::debug!(
                "DB count: ACCESS DENIED for plugin '{}' to table '{}'",
                self.plugin_id,
                table_name
            );
            return Ok(Err(format!(
                "Plugin '{}' cannot read from table '{}' - no access",
                self.plugin_id, table_name
            )));
        }

        let query: Value = match serde_json::from_str(&query) {
            Ok(v) => v,
            Err(e) => return Ok(Err(format!("Invalid JSON query: {}", e))),
        };

        // Find which plugin owns this table
        let owner = if self.owned_tables.contains(&table_name) {
            self.plugin_id.clone()
        } else {
            String::new()
        };

        match self
            .plugin_db
            .count_plugin_records(&owner, &table_name, &query)
        {
            Ok(count) => {
                tracing::trace!("DB count: SUCCESS, count={}", count);
                Ok(Ok(count))
            }
            Err(e) => {
                tracing::debug!("DB count: ERROR: {}", e);
                Ok(Err(e.to_string()))
            }
        }
    }

    fn find_by_id(
        &mut self,
        table_name: String,
        id: String,
    ) -> Result<Result<Option<String>, String>, anyhow::Error> {
        if !self.owned_tables.contains(&table_name) && !self.readable_tables.contains(&table_name) {
            return Ok(Err(format!(
                "Plugin '{}' cannot read from table '{}' - no access",
                self.plugin_id, table_name
            )));
        }

        let owner = if self.owned_tables.contains(&table_name) {
            self.plugin_id.clone()
        } else {
            String::new()
        };

        match self
            .plugin_db
            .find_plugin_record_by_id(&owner, &table_name, &id)
        {
            Ok(Some(record)) => {
                let json = serde_json::to_string(&record).unwrap_or_else(|_| "null".to_string());
                Ok(Ok(Some(json)))
            }
            Ok(None) => Ok(Ok(None)),
            Err(e) => Ok(Err(e.to_string())),
        }
    }

    fn update(
        &mut self,
        table_name: String,
        id: String,
        data: String,
    ) -> Result<Result<bool, String>, anyhow::Error> {
        if !self.owned_tables.contains(&table_name) {
            return Ok(Err(format!(
                "Plugin '{}' cannot update table '{}' - not in owned tables",
                self.plugin_id, table_name
            )));
        }

        let data: Value = match serde_json::from_str(&data) {
            Ok(v) => v,
            Err(e) => return Ok(Err(format!("Invalid JSON data: {}", e))),
        };

        match self
            .plugin_db
            .update_plugin_record(&self.plugin_id, &table_name, &id, &data)
        {
            Ok(updated) => Ok(Ok(updated)),
            Err(e) => Ok(Err(e.to_string())),
        }
    }

    fn delete(
        &mut self,
        table_name: String,
        id: String,
    ) -> Result<Result<bool, String>, anyhow::Error> {
        if !self.owned_tables.contains(&table_name) {
            return Ok(Err(format!(
                "Plugin '{}' cannot delete from table '{}' - not in owned tables",
                self.plugin_id, table_name
            )));
        }

        match self
            .plugin_db
            .delete_plugin_record(&self.plugin_id, &table_name, &id)
        {
            Ok(deleted) => Ok(Ok(deleted)),
            Err(e) => Ok(Err(e.to_string())),
        }
    }
}

// Implement the same DB host interface for db-ui-plugin world
impl db_ui_bindings::root::component::db::Host for PluginStoreData {
    fn ensure_table(&mut self, schema: String) -> Result<Result<bool, String>, anyhow::Error> {
        <Self as core_bindings::root::component::db::Host>::ensure_table(self, schema)
    }

    fn insert(
        &mut self,
        table_name: String,
        data: String,
    ) -> Result<Result<String, String>, anyhow::Error> {
        <Self as core_bindings::root::component::db::Host>::insert(self, table_name, data)
    }

    fn find(
        &mut self,
        table_name: String,
        query: String,
    ) -> Result<Result<String, String>, anyhow::Error> {
        <Self as core_bindings::root::component::db::Host>::find(self, table_name, query)
    }

    fn count(
        &mut self,
        table_name: String,
        query: String,
    ) -> Result<Result<u64, String>, anyhow::Error> {
        <Self as core_bindings::root::component::db::Host>::count(self, table_name, query)
    }

    fn find_by_id(
        &mut self,
        table_name: String,
        id: String,
    ) -> Result<Result<Option<String>, String>, anyhow::Error> {
        <Self as core_bindings::root::component::db::Host>::find_by_id(self, table_name, id)
    }

    fn update(
        &mut self,
        table_name: String,
        id: String,
        data: String,
    ) -> Result<Result<bool, String>, anyhow::Error> {
        <Self as core_bindings::root::component::db::Host>::update(self, table_name, id, data)
    }

    fn delete(
        &mut self,
        table_name: String,
        id: String,
    ) -> Result<Result<bool, String>, anyhow::Error> {
        <Self as core_bindings::root::component::db::Host>::delete(self, table_name, id)
    }
}

pub struct PluginRegistry {
    plugins_dir: PathBuf,
    engine: Engine,
    /// Cached linker for UI-only plugins
    linker_ui: Arc<Linker<PluginStoreData>>,
    /// Cached linker for core/DB plugins
    linker_db: Arc<Linker<PluginStoreData>>,
    /// All plugin manifests
    manifests: Arc<tokio::sync::RwLock<HashMap<String, PluginManifest>>>,
    /// Loaded WASM components
    loaded_components: Arc<tokio::sync::RwLock<HashMap<String, Arc<Component>>>>,
    /// Pre-instantiated components for UI plugins
    instance_pre_cache:
        Arc<tokio::sync::RwLock<HashMap<String, Arc<InstancePre<PluginStoreData>>>>>,
    /// Currently active plugins
    active_plugins: Arc<tokio::sync::RwLock<HashSet<String>>>,
    /// Compilation locks
    compilation_locks: Arc<tokio::sync::RwLock<HashMap<String, Arc<tokio::sync::Mutex<()>>>>>,
    /// Database reference
    content_db: Option<Arc<dyn ContentRepository>>,
    plugin_db: Option<Arc<dyn PluginRepository>>,
    /// Initialized plugins
    initialized_plugins: Arc<tokio::sync::RwLock<HashSet<String>>>,
}

impl PluginRegistry {
    pub fn new(plugins_dir: impl AsRef<Path>) -> Result<Self> {
        let plugins_dir = PathBuf::from(plugins_dir.as_ref());
        fs::create_dir_all(&plugins_dir)?;

        let mut config = Config::default();
        config.wasm_component_model(true);

        if let Err(e) = config.cache_config_load_default() {
            tracing::warn!("Failed to enable wasmtime cache: {}", e);
        } else {
            tracing::info!("Wasmtime disk cache enabled");
        }

        config.cranelift_opt_level(OptLevel::Speed);
        config.parallel_compilation(true);

        let engine = Engine::new(&config)?;

        // Linker for UI-only plugins
        let mut linker_ui = Linker::new(&engine);
        wasmtime_wasi::add_to_linker_sync(&mut linker_ui)?;
        let linker_ui = Arc::new(linker_ui);

        // Linker for core/DB plugins
        let mut linker_db = Linker::new(&engine);
        wasmtime_wasi::add_to_linker_sync(&mut linker_db)?;
        // Add DB interface to linker (using core_bindings)
        core_bindings::root::component::db::add_to_linker(
            &mut linker_db,
            |state: &mut PluginStoreData| state,
        )?;
        let linker_db = Arc::new(linker_db);

        Ok(Self {
            plugins_dir,
            engine,
            linker_ui,
            linker_db,
            manifests: Arc::new(tokio::sync::RwLock::new(HashMap::new())),
            loaded_components: Arc::new(tokio::sync::RwLock::new(HashMap::new())),
            instance_pre_cache: Arc::new(tokio::sync::RwLock::new(HashMap::new())),
            active_plugins: Arc::new(tokio::sync::RwLock::new(HashSet::new())),
            compilation_locks: Arc::new(tokio::sync::RwLock::new(HashMap::new())),
            content_db: None,
            plugin_db: None,
            initialized_plugins: Arc::new(tokio::sync::RwLock::new(HashSet::new())),
        })
    }

    pub fn linker(&self) -> &Arc<Linker<PluginStoreData>> {
        &self.linker_ui
    }

    pub fn linker_db(&self) -> &Arc<Linker<PluginStoreData>> {
        &self.linker_db
    }

    pub fn set_repositories(
        &mut self,
        content_db: Arc<dyn ContentRepository>,
        plugin_db: Arc<dyn PluginRepository>,
    ) {
        self.content_db = Some(content_db);
        self.plugin_db = Some(plugin_db);
    }

    pub async fn load_manifests(&self) -> Result<()> {
        // Built-ins are embedded in Core and available even with no plugin artifacts.
        for definition in crate::blocks::definitions() {
            let id = definition["id"]
                .as_str()
                .context("Built-in missing id")?
                .to_string();
            let manifest = PluginManifest {
                id: id.clone(),
                name: definition["name"]
                    .as_str()
                    .context("Built-in missing name")?
                    .to_string(),
                version: definition["version"]
                    .as_str()
                    .context("Built-in missing version")?
                    .to_string(),
                backend: PluginBackend::Builtin,
                metadata: definition["metadata"].clone(),
                schema: definition["schema"].clone(),
                ui_config: definition["ui_config"].clone(),
                capabilities: serde_json::from_value(definition["capabilities"].clone())?,
                dependencies: PluginDependencies::default(),
                plugin_type: PluginType::Ui,
            };
            self.manifests.write().await.insert(id, manifest);
        }
        tracing::info!("Scanning plugins from: {:?}", self.plugins_dir);

        if !self.plugins_dir.exists() {
            tracing::warn!("Plugins directory does not exist: {:?}", self.plugins_dir);
            return Ok(());
        }

        let entries = fs::read_dir(&self.plugins_dir)?;
        let mut loaded_count = 0;

        for entry in entries {
            let entry = entry?;
            let path = entry.path();

            if path.is_dir() {
                let plugin_json_path = path.join("plugin.json");
                if plugin_json_path.exists() {
                    match self.load_manifest_from_dir(&path).await {
                        Ok(manifest) => {
                            loaded_count += 1;
                            tracing::info!(
                                "Loaded manifest for plugin '{}' (type: {:?}, db: {:?}, deps: {:?})",
                                manifest.id,
                                manifest.plugin_type,
                                manifest.capabilities.db,
                                manifest.dependencies.plugins
                            );
                        }
                        Err(e) => {
                            tracing::warn!("Failed to load manifest from {:?}: {}", path, e);
                        }
                    }
                }
            }
        }

        tracing::info!("Loaded {} plugin manifests", loaded_count);
        Ok(())
    }

    async fn load_manifest_from_dir(&self, dir: &Path) -> Result<PluginManifest> {
        let plugin_json_path = dir.join("plugin.json");
        let plugin_json: Value = serde_json::from_str(&fs::read_to_string(&plugin_json_path)?)?;

        let id = plugin_json["id"]
            .as_str()
            .context("Plugin missing 'id' field")?
            .to_string();
        if crate::blocks::contains(&id) {
            anyhow::bail!("Plugin ID '{}' is reserved for a built-in block", id);
        }
        let name = plugin_json["name"]
            .as_str()
            .context("Plugin missing 'name' field")?
            .to_string();
        let version = plugin_json["version"]
            .as_str()
            .context("Plugin missing 'version' field")?
            .to_string();

        let wasm_file = plugin_json["wasm"]
            .as_str()
            .context("Plugin missing 'wasm' field")?
            .to_string();
        let wasm_path = dir.join(wasm_file);

        let schema = plugin_json["schema"].clone();
        let ui_config = plugin_json["ui_config"].clone();
        let metadata = plugin_json
            .get("metadata")
            .cloned()
            .unwrap_or_else(|| Value::Object(serde_json::Map::new()));

        let capabilities: PluginCapabilities = plugin_json
            .get("capabilities")
            .map(|v| serde_json::from_value(v.clone()).unwrap_or_default())
            .unwrap_or_else(|| PluginCapabilities {
                ui: true,
                db: vec![],
                http: false,
                fs: false,
                js: false,
            });

        let dependencies: PluginDependencies = plugin_json
            .get("dependencies")
            .map(|v| serde_json::from_value(v.clone()).unwrap_or_default())
            .unwrap_or_default();

        // Determine plugin type
        let plugin_type: PluginType = plugin_json
            .get("type")
            .and_then(|v| v.as_str())
            .map(|s| match s {
                "core" => PluginType::Core,
                "db-ui" => PluginType::DbUi,
                _ => PluginType::Ui,
            })
            .unwrap_or_else(|| {
                // Infer type from capabilities and dependencies
                if !capabilities.db.is_empty() && !capabilities.ui {
                    PluginType::Core
                } else if !dependencies.plugins.is_empty() || !capabilities.db.is_empty() {
                    PluginType::DbUi
                } else {
                    PluginType::Ui
                }
            });

        let manifest = PluginManifest {
            id: id.clone(),
            name,
            version,
            backend: PluginBackend::Wasm(wasm_path),
            metadata,
            schema,
            ui_config,
            capabilities,
            dependencies,
            plugin_type,
        };

        let mut manifests = self.manifests.write().await;
        manifests.insert(id, manifest.clone());

        Ok(manifest)
    }

    async fn load_wasm_component(&self, plugin_id: &str) -> Result<Arc<Component>> {
        {
            let loaded = self.loaded_components.read().await;
            if let Some(component) = loaded.get(plugin_id) {
                return Ok(component.clone());
            }
        }

        let compilation_lock = {
            let mut locks = self.compilation_locks.write().await;
            locks
                .entry(plugin_id.to_string())
                .or_insert_with(|| Arc::new(tokio::sync::Mutex::new(())))
                .clone()
        };

        let _guard = compilation_lock.lock().await;

        {
            let loaded = self.loaded_components.read().await;
            if let Some(component) = loaded.get(plugin_id) {
                return Ok(component.clone());
            }
        }

        let manifest = {
            let manifests = self.manifests.read().await;
            manifests
                .get(plugin_id)
                .cloned()
                .ok_or_else(|| anyhow::anyhow!("Plugin '{}' not found", plugin_id))?
        };

        tracing::info!("Loading WASM for plugin '{}'...", plugin_id);

        // Read WASM file using spawn_blocking to avoid blocking the async runtime
        let PluginBackend::Wasm(wasm_path) = &manifest.backend else {
            anyhow::bail!("Built-in block '{}' does not use WASM", plugin_id);
        };
        let wasm_path = wasm_path.clone();
        let wasm_bytes = tokio::task::spawn_blocking(move || fs::read(&wasm_path))
            .await
            .map_err(|e| anyhow::anyhow!("Task join error: {}", e))?
            .with_context(|| format!("Failed to read WASM file: {:?}", manifest.backend))?;

        let wasm_size_mb = wasm_bytes.len() as f64 / 1024.0 / 1024.0;
        let start = std::time::Instant::now();

        // Compile WASM in blocking task (CPU-intensive)
        let engine = self.engine.clone();
        let component = tokio::task::spawn_blocking(move || Component::new(&engine, &wasm_bytes))
            .await
            .map_err(|e| anyhow::anyhow!("Task join error: {}", e))?
            .with_context(|| {
                format!(
                    "Failed to compile WASM component from {:?}",
                    manifest.backend
                )
            })?;

        let compile_time = start.elapsed();
        let component_arc = Arc::new(component);

        // Pre-instantiate for UI-only plugins
        if manifest.plugin_type == PluginType::Ui {
            if let Ok(instance_pre) = self.linker_ui.instantiate_pre(&component_arc) {
                let mut cache = self.instance_pre_cache.write().await;
                cache.insert(plugin_id.to_string(), Arc::new(instance_pre));
            }
        }

        {
            let mut loaded = self.loaded_components.write().await;
            loaded.insert(plugin_id.to_string(), component_arc.clone());
        }

        tracing::info!(
            "Loaded plugin '{}' ({:?}) in {:?} ({:.2} MB)",
            plugin_id,
            manifest.plugin_type,
            compile_time,
            wasm_size_mb
        );
        Ok(component_arc)
    }

    pub async fn get_instance_pre(
        &self,
        plugin_id: &str,
    ) -> Option<Arc<InstancePre<PluginStoreData>>> {
        let cache = self.instance_pre_cache.read().await;
        cache.get(plugin_id).cloned()
    }

    /// Initialize a core plugin (call on_init lifecycle hook)
    pub async fn initialize_plugin(&self, plugin_id: &str) -> Result<()> {
        {
            let initialized = self.initialized_plugins.read().await;
            if initialized.contains(plugin_id) {
                return Ok(());
            }
        }

        let manifest = {
            let manifests = self.manifests.read().await;
            manifests.get(plugin_id).cloned()
        };

        let Some(manifest) = manifest else {
            return Err(anyhow::anyhow!("Plugin '{}' not found", plugin_id));
        };

        // Only core plugins have lifecycle hooks
        if manifest.plugin_type != PluginType::Core {
            let mut initialized = self.initialized_plugins.write().await;
            initialized.insert(plugin_id.to_string());
            return Ok(());
        }

        // Initialize dependencies first
        for dep_id in &manifest.dependencies.plugins {
            Box::pin(self.initialize_plugin(dep_id)).await?;
        }

        let component = self.load_wasm_component(plugin_id).await?;

        let Some(plugin_db) = &self.plugin_db else {
            return Err(anyhow::anyhow!("Plugin repository not initialized"));
        };

        // Register the plugin in the database before on_init (required for FOREIGN KEY)
        plugin_db.register_plugin(
            plugin_id,
            &manifest.name,
            &manifest.version,
            match &manifest.backend {
                PluginBackend::Wasm(path) => path.to_str().unwrap_or(""),
                PluginBackend::Builtin => anyhow::bail!("Built-in blocks have no lifecycle hooks"),
            },
            &manifest.metadata,
            &manifest.schema,
            &manifest.ui_config,
        )?;

        let owned_tables: HashSet<String> = manifest.capabilities.db.iter().cloned().collect();
        let readable_tables = self.get_readable_tables(&manifest).await;

        let wasi_ctx = WasiCtxBuilder::new().inherit_stdio().build();

        let store_data = PluginStoreData {
            wasi_ctx,
            table: ResourceTable::new(),
            plugin_db: plugin_db.clone(),
            plugin_id: plugin_id.to_string(),
            owned_tables,
            readable_tables,
        };
        let mut store = Store::new(&self.engine, store_data);

        let instance = CorePlugin::instantiate(&mut store, component.as_ref(), &self.linker_db)?;

        match instance.call_on_init(&mut store)? {
            Ok(()) => {
                tracing::info!("Plugin '{}' initialized successfully", plugin_id);
            }
            Err(e) => {
                return Err(anyhow::anyhow!(
                    "Plugin '{}' on_init failed: {}",
                    plugin_id,
                    e
                ));
            }
        }

        let mut initialized = self.initialized_plugins.write().await;
        initialized.insert(plugin_id.to_string());

        Ok(())
    }

    async fn get_readable_tables(&self, manifest: &PluginManifest) -> HashSet<String> {
        let mut readable = HashSet::new();
        let manifests = self.manifests.read().await;

        for dep_id in &manifest.dependencies.plugins {
            if let Some(dep_manifest) = manifests.get(dep_id) {
                for table in &dep_manifest.capabilities.db {
                    readable.insert(table.clone());
                }
            }
        }

        readable
    }

    pub async fn load_plugins(&self) -> Result<()> {
        self.load_manifests().await?;

        // Initialize core plugins first
        let core_plugins: Vec<String> = {
            let manifests = self.manifests.read().await;
            manifests
                .values()
                .filter(|m| m.plugin_type == PluginType::Core)
                .map(|m| m.id.clone())
                .collect()
        };

        for plugin_id in &core_plugins {
            if let Err(e) = self.initialize_plugin(plugin_id).await {
                tracing::warn!("Failed to initialize core plugin '{}': {}", plugin_id, e);
            }
        }

        // Load plugins used in pages
        let used_plugins = if let Some(db) = &self.content_db {
            self.scan_used_plugins(db.as_ref()).await?
        } else {
            let manifests = self.manifests.read().await;
            manifests.keys().cloned().collect()
        };

        for plugin_id in &used_plugins {
            if let Err(e) = self.load_plugin_with_deps(plugin_id).await {
                tracing::warn!("Failed to load plugin '{}': {}", plugin_id, e);
            }
        }

        {
            let mut active = self.active_plugins.write().await;
            *active = used_plugins;
        }

        let loaded = self.loaded_components.read().await;
        tracing::info!("Loaded {} plugin WASM components", loaded.len());

        Ok(())
    }

    async fn load_plugin_with_deps(&self, plugin_id: &str) -> Result<()> {
        let manifest = {
            let manifests = self.manifests.read().await;
            manifests.get(plugin_id).cloned()
        };

        let Some(manifest) = manifest else {
            return Err(anyhow::anyhow!("Plugin '{}' not found", plugin_id));
        };

        for dep_id in &manifest.dependencies.plugins {
            Box::pin(self.load_plugin_with_deps(dep_id)).await?;
        }

        if matches!(manifest.backend, PluginBackend::Wasm(_)) {
            self.load_wasm_component(plugin_id).await?;
        }

        Ok(())
    }

    pub fn start_background_precompilation(self: &Arc<Self>) {
        let registry = Arc::clone(self);

        tokio::spawn(async move {
            tracing::info!("Starting background pre-compilation...");

            let plugin_ids: Vec<String> = {
                let manifests = registry.manifests.read().await;
                manifests
                    .values()
                    .filter(|manifest| matches!(manifest.backend, PluginBackend::Wasm(_)))
                    .map(|manifest| manifest.id.clone())
                    .collect()
            };

            let mut precompiled = 0;
            for plugin_id in plugin_ids {
                {
                    let loaded = registry.loaded_components.read().await;
                    if loaded.contains_key(&plugin_id) {
                        continue;
                    }
                }

                match registry.load_wasm_component(&plugin_id).await {
                    Ok(_) => precompiled += 1,
                    Err(e) => tracing::warn!("Failed to pre-compile '{}': {}", plugin_id, e),
                }
            }

            tracing::info!(
                "Background pre-compilation complete: {} plugins",
                precompiled
            );
        });
    }

    async fn scan_used_plugins(&self, db: &dyn ContentRepository) -> Result<HashSet<String>> {
        let mut used_plugins = HashSet::new();

        let pages = db.list_pages()?;

        for (page_id, _path, _title) in pages {
            if let Ok(Some((_path, layout))) = db.get_page(&page_id) {
                self.collect_plugins_from_layout(&layout, &mut used_plugins);
            }
        }

        // Add dependencies
        let manifests = self.manifests.read().await;
        let mut with_deps = used_plugins.clone();

        for plugin_id in &used_plugins {
            if let Some(manifest) = manifests.get(plugin_id) {
                for dep_id in &manifest.dependencies.plugins {
                    with_deps.insert(dep_id.clone());
                }
            }
        }

        tracing::info!("Found {} plugins used: {:?}", with_deps.len(), with_deps);
        Ok(with_deps)
    }

    fn collect_plugins_from_layout(&self, layout: &Value, plugins: &mut HashSet<String>) {
        if let Some(root) = layout.get("root") {
            self.collect_plugins_from_node(root, plugins);
        }

        if let Some(blocks) = layout.get("blocks").and_then(|b| b.as_array()) {
            for block in blocks {
                if let Some(plugin_id) = block.get("plugin").and_then(|p| p.as_str()) {
                    plugins.insert(plugin_id.to_string());
                }
            }
        }
    }

    fn collect_plugins_from_node(&self, node: &Value, plugins: &mut HashSet<String>) {
        let node_type = node.get("type").and_then(|t| t.as_str()).unwrap_or("");

        match node_type {
            "block" => {
                if let Some(plugin_id) = node.get("plugin").and_then(|p| p.as_str()) {
                    plugins.insert(plugin_id.to_string());
                }
                if let Some(children) = node.get("children").and_then(|c| c.as_array()) {
                    for child in children {
                        self.collect_plugins_from_node(child, plugins);
                    }
                }
            }
            "container" => {
                if let Some(children) = node.get("children").and_then(|c| c.as_array()) {
                    for child in children {
                        self.collect_plugins_from_node(child, plugins);
                    }
                }
            }
            _ => {}
        }
    }

    pub async fn refresh_active_plugins(&self) -> Result<()> {
        let Some(db) = &self.content_db else {
            return Ok(());
        };

        let used_plugins = self.scan_used_plugins(db.as_ref()).await?;

        for plugin_id in &used_plugins {
            if !self.is_loaded(plugin_id).await {
                if let Err(e) = self.load_plugin_with_deps(plugin_id).await {
                    tracing::warn!("Failed to load plugin '{}': {}", plugin_id, e);
                }
            }
        }

        let to_unload: Vec<String> = {
            let loaded = self.loaded_components.read().await;
            loaded
                .keys()
                .filter(|id| !used_plugins.contains(*id))
                .cloned()
                .collect()
        };

        for plugin_id in to_unload {
            self.unload_plugin(&plugin_id).await;
        }

        {
            let mut active = self.active_plugins.write().await;
            *active = used_plugins;
        }

        Ok(())
    }

    async fn unload_plugin(&self, plugin_id: &str) {
        let mut loaded = self.loaded_components.write().await;
        if loaded.remove(plugin_id).is_some() {
            tracing::info!("Unloaded plugin '{}'", plugin_id);
        }
    }

    async fn is_loaded(&self, plugin_id: &str) -> bool {
        if crate::blocks::contains(plugin_id) {
            return true;
        }
        let loaded = self.loaded_components.read().await;
        loaded.contains_key(plugin_id)
    }

    pub async fn get_plugin(&self, id: &str) -> Option<Plugin> {
        let manifest = {
            let manifests = self.manifests.read().await;
            manifests.get(id).cloned()
        }?;

        let component = match &manifest.backend {
            PluginBackend::Builtin => PluginComponent::Builtin,
            PluginBackend::Wasm(_) => match self.load_wasm_component(id).await {
                Ok(component) => PluginComponent::Wasm(component),
                Err(error) => {
                    tracing::error!("Failed to load WASM for plugin '{}': {}", id, error);
                    return None;
                }
            },
        };

        Some(Plugin {
            id: manifest.id,
            name: manifest.name,
            version: manifest.version,
            metadata: manifest.metadata,
            schema: manifest.schema,
            ui_config: manifest.ui_config,
            capabilities: manifest.capabilities,
            dependencies: manifest.dependencies,
            plugin_type: manifest.plugin_type,
            component,
        })
    }

    pub fn engine(&self) -> &Engine {
        &self.engine
    }

    pub async fn list_plugins(&self) -> Vec<(String, String, String)> {
        let manifests = self.manifests.read().await;
        manifests
            .values()
            .map(|m| (m.id.clone(), m.name.clone(), m.version.clone()))
            .collect()
    }

    pub async fn list_plugins_full(
        &self,
    ) -> Vec<(
        String,
        String,
        String,
        Value,
        Value,
        Value,
        PluginCapabilities,
        PluginDependencies,
    )> {
        let manifests = self.manifests.read().await;
        let db = self.plugin_db.clone();

        manifests
            .values()
            .map(|m| {
                let mut metadata = m.metadata.clone();

                // If plugin has db capabilities, fetch table schemas from database
                if !m.capabilities.db.is_empty() {
                    if let Some(ref db) = db {
                        if let Ok(table_schemas) = db.get_plugin_table_schemas(&m.id) {
                            if let Some(obj) = metadata.as_object_mut() {
                                obj.insert("table_schemas".to_string(), json!(table_schemas));
                            }
                        }
                    }
                }

                // Add order field to schema if it has properties but no order
                let mut schema = m.schema.clone();
                if let Some(schema_obj) = schema.as_object_mut() {
                    if schema_obj.contains_key("properties") && !schema_obj.contains_key("order") {
                        if let Some(properties) =
                            schema_obj.get("properties").and_then(|p| p.as_object())
                        {
                            let order: Vec<Value> = properties.keys().map(|k| json!(k)).collect();
                            schema_obj.insert("order".to_string(), json!(order));
                        }
                    }
                }

                (
                    m.id.clone(),
                    m.name.clone(),
                    m.version.clone(),
                    metadata,
                    schema,
                    m.ui_config.clone(),
                    m.capabilities.clone(),
                    m.dependencies.clone(),
                )
            })
            .collect()
    }

    pub async fn get_plugin_info(
        &self,
        id: &str,
    ) -> Option<(Value, Value, Value, PluginCapabilities, PluginDependencies)> {
        let manifests = self.manifests.read().await;
        let db = self.plugin_db.clone();

        manifests.get(id).map(|m| {
            let mut metadata = m.metadata.clone();

            // If plugin has db capabilities, fetch table schemas from database
            if !m.capabilities.db.is_empty() {
                if let Some(ref db) = db {
                    if let Ok(table_schemas) = db.get_plugin_table_schemas(&m.id) {
                        if let Some(obj) = metadata.as_object_mut() {
                            obj.insert("table_schemas".to_string(), json!(table_schemas));
                        }
                    }
                }
            }

            (
                metadata,
                m.schema.clone(),
                m.ui_config.clone(),
                m.capabilities.clone(),
                m.dependencies.clone(),
            )
        })
    }

    pub async fn get_manifest(&self, id: &str) -> Option<PluginManifest> {
        let manifests = self.manifests.read().await;
        manifests.get(id).cloned()
    }

    pub async fn loaded_count(&self) -> usize {
        let loaded = self.loaded_components.read().await;
        loaded.len()
    }

    pub async fn total_count(&self) -> usize {
        let manifests = self.manifests.read().await;
        manifests.len()
    }
}

impl Plugin {
    pub fn is_builtin(&self) -> bool {
        matches!(self.component, PluginComponent::Builtin)
    }

    fn wasm_component(&self) -> Result<&Component> {
        match &self.component {
            PluginComponent::Wasm(component) => Ok(component.as_ref()),
            PluginComponent::Builtin => {
                anyhow::bail!("Built-in block '{}' does not use WASM", self.id)
            }
        }
    }

    /// Render using pre-instantiated component (fast path for UI plugins)
    pub fn render_with_pre(
        &self,
        data: Value,
        context: PluginContext,
        engine: &Engine,
        plugin_db: Arc<dyn PluginRepository>,
        instance_pre: &InstancePre<PluginStoreData>,
    ) -> Result<String> {
        let wasi_ctx = WasiCtxBuilder::new().inherit_stdio().build();

        let store_data = PluginStoreData {
            wasi_ctx,
            table: ResourceTable::new(),
            plugin_db,
            plugin_id: self.id.clone(),
            owned_tables: HashSet::new(),
            readable_tables: HashSet::new(),
        };
        let mut store = Store::new(engine, store_data);

        let instance = instance_pre.instantiate(&mut store)?;
        let root = Root::new(&mut store, &instance)?;

        let data_str = serde_json::to_string(&data)?;
        let context_str = serde_json::to_string(&serde_json::json!({
            "route_params": context.route_params,
            "query_params": context.query_params,
            "collections": context.collections,
            "block_id": context.block_id,
            "current_time": context.current_time,
        }))?;

        let result = root.call_render(&mut store, &data_str, &context_str)?;

        Ok(result)
    }

    /// Render with full instantiation (fallback, slower)
    pub fn render(
        &self,
        data: Value,
        context: PluginContext,
        engine: &Engine,
        plugin_db: Arc<dyn PluginRepository>,
        linker: &Linker<PluginStoreData>,
    ) -> Result<String> {
        let wasi_ctx = WasiCtxBuilder::new().inherit_stdio().build();

        let store_data = PluginStoreData {
            wasi_ctx,
            table: ResourceTable::new(),
            plugin_db,
            plugin_id: self.id.clone(),
            owned_tables: HashSet::new(),
            readable_tables: HashSet::new(),
        };
        let mut store = Store::new(engine, store_data);

        let instance = Root::instantiate(&mut store, self.wasm_component()?, linker)?;

        let data_str = serde_json::to_string(&data)?;
        let context_str = serde_json::to_string(&serde_json::json!({
            "route_params": context.route_params,
            "query_params": context.query_params,
            "collections": context.collections,
            "block_id": context.block_id,
            "current_time": context.current_time,
        }))?;

        let result = instance.call_render(&mut store, &data_str, &context_str)?;

        Ok(result)
    }

    /// Render with DB access (for DbUi plugins)
    pub fn render_with_db(
        &self,
        data: Value,
        context: PluginContext,
        engine: &Engine,
        plugin_db: Arc<dyn PluginRepository>,
        linker: &Linker<PluginStoreData>,
        readable_tables: HashSet<String>,
    ) -> Result<String> {
        let wasi_ctx = WasiCtxBuilder::new().inherit_stdio().build();

        let store_data = PluginStoreData {
            wasi_ctx,
            table: ResourceTable::new(),
            plugin_db,
            plugin_id: self.id.clone(),
            owned_tables: self.capabilities.db.iter().cloned().collect(),
            readable_tables,
        };
        let mut store = Store::new(engine, store_data);

        let instance = DbUiPlugin::instantiate(&mut store, self.wasm_component()?, linker)?;

        let data_str = serde_json::to_string(&data)?;
        let context_str = serde_json::to_string(&serde_json::json!({
            "route_params": context.route_params,
            "query_params": context.query_params,
            "collections": context.collections,
            "block_id": context.block_id,
            "current_time": context.current_time,
        }))?;

        let result = instance.call_render(&mut store, &data_str, &context_str)?;

        Ok(result)
    }
}

#[cfg(test)]
mod backend_tests {
    use super::*;

    struct PluginDirectory(PathBuf);

    impl PluginDirectory {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("benri-plugins-{}", uuid::Uuid::new_v4()));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for PluginDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[tokio::test]
    async fn builtins_load_without_any_plugin_files_or_wasm_caches() {
        let directory = PluginDirectory::new();
        let registry = PluginRegistry::new(&directory.0).unwrap();
        registry.load_plugins().await.unwrap();
        assert_eq!(registry.total_count().await, 6);
        assert_eq!(fs::read_dir(&directory.0).unwrap().count(), 0);
        for definition in crate::blocks::definitions() {
            let id = definition["id"].as_str().unwrap();
            let manifest = registry.get_manifest(id).await.unwrap();
            assert!(matches!(manifest.backend, PluginBackend::Builtin));
            assert!(manifest.backend.is_available());
            assert_eq!(manifest.backend.runtime(), "builtin");
            assert_eq!(manifest.schema, definition["schema"]);
            assert_eq!(manifest.ui_config, definition["ui_config"]);
            assert!(registry.get_plugin(id).await.unwrap().is_builtin());
            assert!(registry.is_loaded(id).await);
            assert!(registry.get_instance_pre(id).await.is_none());
        }
        // Repeated catalog refreshes must not duplicate definitions or compile them.
        registry.load_manifests().await.unwrap();
        assert_eq!(registry.total_count().await, 6);
        assert_eq!(registry.loaded_count().await, 0);
        assert!(registry.compilation_locks.read().await.is_empty());
        assert!(registry.instance_pre_cache.read().await.is_empty());
    }

    #[tokio::test]
    async fn external_plugins_cannot_replace_reserved_builtin_ids() {
        let directory = PluginDirectory::new();
        let extension = directory.0.join("conflicting-extension");
        fs::create_dir_all(&extension).unwrap();
        fs::write(
            extension.join("plugin.json"),
            json!({
                "id": "button", "name": "Replacement", "version": "9.0.0",
                "wasm": "replacement.wasm", "schema": {}, "ui_config": {}
            })
            .to_string(),
        )
        .unwrap();
        let registry = PluginRegistry::new(&directory.0).unwrap();
        let error = registry
            .load_manifest_from_dir(&extension)
            .await
            .unwrap_err();
        assert!(error.to_string().contains("reserved"));
        registry.load_manifests().await.unwrap();
        let button = registry.get_manifest("button").await.unwrap();
        assert_ne!(button.name, "Replacement");
        assert!(matches!(button.backend, PluginBackend::Builtin));

        // Ordinary external definitions still resolve their artifact relative to the manifest.
        fs::write(
            extension.join("plugin.json"),
            json!({
                "id": "external", "name": "External", "version": "1.0.0",
                "wasm": "external.wasm", "schema": {}, "ui_config": {}
            })
            .to_string(),
        )
        .unwrap();
        let manifest = registry.load_manifest_from_dir(&extension).await.unwrap();
        assert!(
            matches!(&manifest.backend, PluginBackend::Wasm(path) if path == &extension.join("external.wasm"))
        );
        assert_eq!(manifest.backend.runtime(), "wasm");
        assert!(!manifest.backend.is_available());
        fs::write(extension.join("external.wasm"), b"artifact").unwrap();
        assert!(manifest.backend.is_available());
    }
}
