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
