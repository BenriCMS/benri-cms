//! Built-in visual blocks shipped with Core. Their stable IDs and schemas are
//! shared with the editor; only their rendering backend differs from extensions.

use crate::plugin::PluginContext;
use anyhow::{Result, bail};
use serde_json::Value;

mod badge;
mod button;
mod image_block;
mod raw_html;
mod separator;
mod text_block;

/// Definitions are embedded so basic blocks do not depend on the plugin directory.
pub fn definitions() -> Vec<Value> {
    [
        include_str!("definitions/raw-html.json"),
        include_str!("definitions/button.json"),
        include_str!("definitions/text-block.json"),
        include_str!("definitions/separator.json"),
        include_str!("definitions/badge.json"),
        include_str!("definitions/image-block.json"),
    ]
    .into_iter()
    .map(|definition| serde_json::from_str(definition).expect("valid built-in block definition"))
    .collect()
}

pub fn contains(id: &str) -> bool {
    matches!(
        id,
        "raw-html" | "button" | "text-block" | "separator" | "badge" | "image-block"
    )
}

pub fn render(id: &str, data: Value, _context: &PluginContext) -> Result<String> {
    Ok(match id {
        "raw-html" => raw_html::render(data),
        "button" => button::render(data),
        "text-block" => text_block::render(data),
        "separator" => separator::render(data),
        "badge" => badge::render(data),
        "image-block" => image_block::render(data),
        _ => bail!("Unknown built-in block: {}", id),
    })
}

#[cfg(test)]
mod tests {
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
}
