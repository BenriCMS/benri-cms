use super::*;

struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        let path =
            std::env::temp_dir().join(format!("benri-plugin-contract-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }
    fn manifest(&self, id: &str, extra: Value) -> PathBuf {
        let path = self.0.join(id);
        fs::create_dir_all(&path).unwrap();
        let mut manifest = json!({"id":id,"name":id,"version":"1.0.0","wasm":"plugin.wasm","schema":{"properties":{"title":{"type":"string"}}},"ui_config":{}});
        manifest
            .as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        fs::write(path.join("plugin.json"), manifest.to_string()).unwrap();
        path
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[tokio::test]
async fn manifest_loading_infers_ui_core_and_db_ui_without_loading_artifacts() {
    let fixture = Fixture::new();
    let registry = PluginRegistry::new(&fixture.0).unwrap();
    for (id, fields, expected) in [
        ("ui-default", json!({}), PluginType::Ui),
        (
            "core-inferred",
            json!({"capabilities":{"db":["posts"],"ui":false}}),
            PluginType::Core,
        ),
        (
            "db-ui-inferred",
            json!({"capabilities":{"db":["posts"],"ui":true}}),
            PluginType::DbUi,
        ),
        (
            "dependency-ui",
            json!({"dependencies":{"plugins":["core-inferred"]}}),
            PluginType::DbUi,
        ),
        ("explicit-core", json!({"type":"core"}), PluginType::Core),
        ("explicit-db-ui", json!({"type":"db-ui"}), PluginType::DbUi),
        ("unknown-type", json!({"type":"other"}), PluginType::Ui),
    ] {
        let path = fixture.manifest(id, fields);
        let manifest = registry.load_manifest_from_dir(&path).await.unwrap();
        assert_eq!(manifest.plugin_type, expected, "{id}");
        assert!(!manifest.backend.is_available());
        assert!(registry.get_plugin_info(id).await.is_some());
    }
    let list = registry.list_plugins_full().await;
    assert_eq!(list.len(), 7);
    for (_, _, _, _, schema, _, _, _) in list {
        assert_eq!(schema["order"], json!(["title"]));
    }
    assert_eq!(registry.list_plugins().await.len(), 7);
    assert_eq!(registry.loaded_count().await, 0);
    assert!(registry.get_plugin_info("missing").await.is_none());
}

#[tokio::test]
async fn invalid_manifests_do_not_publish_partial_definitions_or_block_valid_siblings() {
    let fixture = Fixture::new();
    let registry = PluginRegistry::new(&fixture.0).unwrap();
    for field in ["id", "name", "version", "wasm"] {
        let path = fixture.manifest(&format!("missing-{field}"), json!({}));
        let mut value: Value =
            serde_json::from_slice(&fs::read(path.join("plugin.json")).unwrap()).unwrap();
        value.as_object_mut().unwrap().remove(field);
        fs::write(path.join("plugin.json"), value.to_string()).unwrap();
        assert!(
            registry
                .load_manifest_from_dir(&path)
                .await
                .unwrap_err()
                .to_string()
                .contains(field)
        );
    }
    let path = fixture.manifest("broken-json", json!({}));
    fs::write(path.join("plugin.json"), "invalid").unwrap();
    fixture.manifest("valid-sibling", json!({}));
    fs::create_dir_all(fixture.0.join("empty-folder")).unwrap();
    fs::write(fixture.0.join("README"), "ignore this").unwrap();
    registry.load_manifests().await.unwrap();
    assert_eq!(
        registry.total_count().await,
        crate::blocks::definitions().len() + 1
    );
    assert!(registry.get_manifest("valid-sibling").await.is_some());
    assert!(registry.get_manifest("broken-json").await.is_none());
}

#[tokio::test]
async fn missing_and_invalid_wasm_artifacts_fail_without_polluting_component_caches() {
    let fixture = Fixture::new();
    let path = fixture.manifest("missing-artifact", json!({}));
    let registry = PluginRegistry::new(&fixture.0).unwrap();
    registry.load_manifests().await.unwrap();
    assert!(registry.load_wasm_component("unknown").await.is_err());
    assert!(
        registry
            .load_wasm_component("button")
            .await
            .err()
            .unwrap()
            .to_string()
            .contains("does not use WASM")
    );
    assert!(
        registry
            .load_wasm_component("missing-artifact")
            .await
            .err()
            .unwrap()
            .to_string()
            .contains("Failed to read WASM")
    );
    fs::write(path.join("plugin.wasm"), b"not a component").unwrap();
    assert!(
        registry
            .load_wasm_component("missing-artifact")
            .await
            .err()
            .unwrap()
            .to_string()
            .contains("Failed to compile WASM")
    );
    assert!(registry.get_plugin("missing-artifact").await.is_none());
    assert_eq!(registry.loaded_count().await, 0);
    assert!(
        registry
            .get_instance_pre("missing-artifact")
            .await
            .is_none()
    );
}

#[tokio::test]
async fn component_compilation_is_cached_and_can_be_reloaded_after_unloading() {
    let fixture = Fixture::new();
    let path = fixture.manifest("empty-component", json!({}));
    fs::write(path.join("plugin.wasm"), "(component)").unwrap();
    let registry = PluginRegistry::new(&fixture.0).unwrap();
    registry.load_manifest_from_dir(&path).await.unwrap();
    let (first, second) = tokio::join!(
        registry.load_wasm_component("empty-component"),
        registry.load_wasm_component("empty-component")
    );
    let first = first.unwrap();
    let second = second.unwrap();
    assert!(Arc::ptr_eq(&first, &second));
    assert_eq!(registry.loaded_count().await, 1);
    assert!(registry.get_instance_pre("empty-component").await.is_some());
    let plugin = registry.get_plugin("empty-component").await.unwrap();
    assert!(!plugin.is_builtin());
    assert!(plugin.wasm_component().is_ok());
    registry.unload_plugin("empty-component").await;
    assert_eq!(registry.loaded_count().await, 0);
    assert!(!registry.is_loaded("empty-component").await);
    assert!(
        registry
            .load_wasm_component("empty-component")
            .await
            .is_ok()
    );
}

#[tokio::test]
async fn dependency_tables_are_readable_but_unrelated_tables_are_not_exposed() {
    let fixture = Fixture::new();
    let registry = PluginRegistry::new(&fixture.0).unwrap();
    for (id, fields) in [
        ("posts", json!({"capabilities":{"db":["posts", "tags"]}})),
        ("private", json!({"capabilities":{"db":["secrets"]}})),
    ] {
        registry
            .load_manifest_from_dir(&fixture.manifest(id, fields))
            .await
            .unwrap();
    }
    let reader = registry
        .load_manifest_from_dir(&fixture.manifest(
            "reader",
            json!({"dependencies":{"plugins":["posts", "absent"]}}),
        ))
        .await
        .unwrap();
    assert_eq!(
        registry.get_readable_tables(&reader).await,
        HashSet::from(["posts".to_string(), "tags".to_string()])
    );
    registry.initialize_plugin("reader").await.unwrap();
    registry.initialize_plugin("reader").await.unwrap();
    assert!(registry.initialized_plugins.read().await.contains("reader"));
    assert!(registry.initialize_plugin("absent").await.is_err());
}

#[test]
fn capability_predicates_distinguish_ui_scripts_and_eager_database_loading() {
    let ui = PluginCapabilities {
        ui: true,
        ..Default::default()
    };
    assert!(ui.is_ui_only());
    assert!(!ui.needs_eager_loading());
    assert!(!ui.can_inject_js());
    let scripts = PluginCapabilities {
        js: true,
        ..ui.clone()
    };
    assert!(!scripts.is_ui_only());
    assert!(scripts.can_inject_js());
    assert!(!scripts.needs_eager_loading());
    for capability in [
        PluginCapabilities {
            http: true,
            ..ui.clone()
        },
        PluginCapabilities {
            fs: true,
            ..ui.clone()
        },
        PluginCapabilities {
            db: vec!["posts".into()],
            ..ui.clone()
        },
    ] {
        assert!(!capability.is_ui_only());
        assert!(capability.needs_eager_loading());
    }
}
