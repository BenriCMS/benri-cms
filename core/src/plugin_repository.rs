use anyhow::Result;
use serde_json::{Value, json};
use std::collections::HashMap;

pub trait PluginRepository: Send + Sync {
    #[allow(clippy::too_many_arguments)]
    fn register_plugin(
        &self,
        id: &str,
        name: &str,
        version: &str,
        wasm_path: &str,
        metadata: &Value,
        schema: &Value,
        ui_config: &Value,
    ) -> Result<()>;
    fn get_plugin(&self, id: &str) -> Result<Option<(String, Value, Value, Value)>>;
    fn list_plugins(&self) -> Result<Vec<(String, String, String)>>;
    fn is_table_owned_by_plugin(&self, plugin_id: &str, table_name: &str) -> Result<bool>;
    fn get_table_owner(&self, table_name: &str) -> Result<Option<String>>;
    fn get_plugin_table_schemas(&self, plugin_id: &str) -> Result<HashMap<String, Value>>;
    fn ensure_plugin_table(&self, plugin_id: &str, schema_json: &str) -> Result<bool>;
    fn insert_plugin_table(
        &self,
        plugin_id: &str,
        table_name: &str,
        id: &str,
        data: &Value,
    ) -> Result<()>;
    fn update_plugin_table(
        &self,
        plugin_id: &str,
        table_name: &str,
        id: &str,
        data: &Value,
    ) -> Result<bool>;
    fn delete_plugin_table(&self, plugin_id: &str, table_name: &str, id: &str) -> Result<bool>;
    fn insert_plugin_record(
        &self,
        plugin_id: &str,
        table_name: &str,
        data: &Value,
    ) -> Result<String>;
    fn find_plugin_records(
        &self,
        plugin_id: &str,
        table_name: &str,
        query: &Value,
    ) -> Result<Vec<Value>>;
    fn count_plugin_records(
        &self,
        plugin_id: &str,
        table_name: &str,
        query: &Value,
    ) -> Result<u64>;
    fn find_plugin_record_by_id(
        &self,
        plugin_id: &str,
        table_name: &str,
        id: &str,
    ) -> Result<Option<Value>>;
    fn update_plugin_record(
        &self,
        plugin_id: &str,
        table_name: &str,
        id: &str,
        data: &Value,
    ) -> Result<bool>;
    fn delete_plugin_record(&self, plugin_id: &str, table_name: &str, id: &str) -> Result<bool>;
    fn list_plugin_table_items_paginated(
        &self,
        table_name: &str,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<Vec<(String, Value)>>;
    fn count_plugin_table_items(&self, table_name: &str) -> Result<u64>;
}

pub fn builder_schema(raw: &Value, display_name: Option<&str>) -> Value {
    let mut properties = serde_json::Map::new();
    let mut required = Vec::new();
    let mut order = Vec::new();
    if let Some(columns) = raw.get("columns").and_then(Value::as_array) {
        for column in columns {
            let Some(name) = column.get("name").and_then(Value::as_str) else {
                continue;
            };
            if name.is_empty() {
                continue;
            }
            let column_type = column.get("type").and_then(Value::as_str).unwrap_or("text");
            let schema_type = match column_type {
                "integer" | "int" => "integer",
                "float" | "real" | "number" => "number",
                "boolean" | "bool" => "boolean",
                "json" | "object" => "object",
                "array" => "array",
                _ => "string",
            };
            let mut property = json!({
                "type": schema_type,
                "title": column.get("title").cloned().unwrap_or_else(|| json!(field_title(name)))
            });
            for key in ["description", "minimum", "maximum", "default", "enum"] {
                if let Some(value) = column.get(key) {
                    property[key] = value.clone();
                }
            }
            if matches!(column_type, "datetime" | "date" | "timestamp") {
                property["format"] = json!("date-time");
            }
            properties.insert(name.to_string(), property);
            order.push(json!(name));
            if column.get("required").and_then(Value::as_bool) == Some(true) {
                required.push(json!(name));
            }
        }
    }
    let features = raw
        .get("features")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect::<Vec<_>>();
    if features.contains(&"drafts") {
        properties.insert(
            "status".to_string(),
            json!({
                "type": "string", "title": "Status",
                "enum": ["draft", "published"], "default": "draft",
                "ui:widget": "status-toggle"
            }),
        );
        order.push(json!("status"));
    }
    json!({
        "type": "object",
        "title": display_name
            .or_else(|| raw.get("display_name").and_then(Value::as_str))
            .unwrap_or("Data"),
        "properties": properties,
        "required": required,
        "order": order,
        "x-editor": raw.get("editor").cloned().unwrap_or(Value::Null)
    })
}

fn field_title(name: &str) -> String {
    name.replace('_', " ")
        .split_whitespace()
        .map(|word| {
            let mut chars = word.chars();
            chars
                .next()
                .map(|first| first.to_uppercase().chain(chars).collect())
                .unwrap_or_default()
        })
        .collect::<Vec<String>>()
        .join(" ")
}

#[cfg(test)]
#[path = "plugin_repository/schema_tests.rs"]
mod schema_tests;
