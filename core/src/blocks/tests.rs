use super::*;
use std::collections::{HashMap, HashSet};

fn context() -> PluginContext {
    PluginContext {
        route_params: HashMap::new(),
        query_params: HashMap::new(),
        collections: HashMap::new(),
        block_id: "fixture-block".into(),
        current_time: "2026-12-06T00:00:00Z".into(),
    }
}

#[test]
fn builtins_preserve_legacy_renderer_output() {
    // Captured by running the original renderer bodies before moving them.
    // Covers defaults, malformed data, escaping, icons, crop bounds and styles.
    let fixtures: Vec<Value> =
        serde_json::from_str(include_str!("legacy-render-fixtures.json")).unwrap();
    for fixture in fixtures {
        let id = fixture["id"].as_str().unwrap();
        assert_eq!(
            render(id, fixture["data"].clone(), &context()).unwrap(),
            fixture["html"].as_str().unwrap(),
            "Legacy output changed for {id}: {}",
            fixture["data"]
        );
    }
}

#[test]
fn embedded_definitions_are_unique_native_blocks_with_matching_renderers() {
    let mut ids = HashSet::new();
    for definition in definitions() {
        let id = definition["id"].as_str().unwrap();
        assert!(ids.insert(id.to_string()), "Duplicate built-in ID: {id}");
        assert!(contains(id));
        assert!(definition.get("wasm").is_none());
        assert!(definition["schema"].is_object());
        assert!(definition["ui_config"].is_object());
        assert_eq!(definition["capabilities"]["ui"], true);
        assert!(render(id, serde_json::json!({}), &context()).is_ok());
    }
    assert_eq!(ids.len(), 6);
    assert!(!contains("unknown-extension"));
    assert!(render("unknown-extension", Value::Null, &context()).is_err());
}
