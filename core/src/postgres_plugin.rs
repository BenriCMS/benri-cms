use anyhow::{Result, bail};
use serde_json::Value;
use sqlx::Row;
use std::collections::HashMap;

use crate::{
    plugin_repository::{PluginRepository, builder_schema},
    postgres::PostgresDatabase,
};

impl PluginRepository for PostgresDatabase {
    fn register_plugin(
        &self,
        id: &str,
        name: &str,
        version: &str,
        wasm_path: &str,
        metadata: &Value,
        schema: &Value,
        ui_config: &Value,
    ) -> Result<()> {
        self.block_on(async {
            sqlx::query(
                "INSERT INTO plugins
                 (id, name, version, wasm_path, metadata, schema, ui_config, created_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
                 ON CONFLICT(id) DO UPDATE SET
                   name = EXCLUDED.name,
                   version = EXCLUDED.version,
                   wasm_path = EXCLUDED.wasm_path,
                   metadata = EXCLUDED.metadata,
                   schema = EXCLUDED.schema,
                   ui_config = EXCLUDED.ui_config",
            )
            .bind(id)
            .bind(name)
            .bind(version)
            .bind(wasm_path)
            .bind(metadata)
            .bind(schema)
            .bind(ui_config)
            .bind(chrono::Utc::now().timestamp())
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn get_plugin(&self, id: &str) -> Result<Option<(String, Value, Value, Value)>> {
        self.block_on(async {
            Ok(sqlx::query(
                "SELECT wasm_path, metadata, schema, ui_config FROM plugins WHERE id = $1",
            )
            .bind(id)
            .fetch_optional(self.pool())
            .await?
            .map(|row| {
                (
                    row.get("wasm_path"),
                    row.get("metadata"),
                    row.get("schema"),
                    row.get("ui_config"),
                )
            }))
        })
    }

    fn list_plugins(&self) -> Result<Vec<(String, String, String)>> {
        self.block_on(async {
            Ok(sqlx::query("SELECT id, name, version FROM plugins ORDER BY name")
                .fetch_all(self.pool())
                .await?
                .into_iter()
                .map(|row| (row.get("id"), row.get("name"), row.get("version")))
                .collect())
        })
    }

    fn is_table_owned_by_plugin(&self, plugin_id: &str, table_name: &str) -> Result<bool> {
        self.block_on(async {
            Ok(sqlx::query_scalar(
                "SELECT EXISTS(
                   SELECT 1 FROM plugin_tables WHERE plugin_id = $1 AND table_name = $2
                 )",
            )
            .bind(plugin_id)
            .bind(table_name)
            .fetch_one(self.pool())
            .await?)
        })
    }

    fn get_table_owner(&self, table_name: &str) -> Result<Option<String>> {
        self.block_on(async {
            Ok(sqlx::query_scalar(
                "SELECT plugin_id FROM plugin_tables WHERE table_name = $1",
            )
            .bind(table_name)
            .fetch_optional(self.pool())
            .await?)
        })
    }

    fn get_plugin_table_schemas(&self, plugin_id: &str) -> Result<HashMap<String, Value>> {
        self.block_on(async {
            let rows = sqlx::query(
                "SELECT table_name, schema, display_name
                 FROM plugin_tables WHERE plugin_id = $1 ORDER BY table_name",
            )
            .bind(plugin_id)
            .fetch_all(self.pool())
            .await?;
            Ok(rows
                .into_iter()
                .map(|row| {
                    let name: String = row.get("table_name");
                    let schema: Value = row.get("schema");
                    let display_name: Option<String> = row.get("display_name");
                    (name, builder_schema(&schema, display_name.as_deref()))
                })
                .collect())
        })
    }

    fn ensure_plugin_table(&self, plugin_id: &str, schema_json: &str) -> Result<bool> {
        let schema: Value = serde_json::from_str(schema_json)?;
        let table_name = schema
            .get("name")
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow::anyhow!("Schema missing 'name' field"))?;
        if table_name.is_empty()
            || !table_name
                .chars()
                .all(|character| character.is_ascii_alphanumeric() || character == '_')
        {
            bail!("Invalid table name: {table_name}");
        }
        let columns = schema
            .get("columns")
            .and_then(Value::as_array)
            .ok_or_else(|| anyhow::anyhow!("Schema missing 'columns' array"))?;
        for column in columns {
            let name = column
                .get("name")
                .and_then(Value::as_str)
                .ok_or_else(|| anyhow::anyhow!("Column missing 'name'"))?;
            if name.is_empty()
                || !name
                    .chars()
                    .all(|character| character.is_ascii_alphanumeric() || character == '_')
            {
                bail!("Invalid column name: {name}");
            }
        }
        let display_name = schema
            .get("display_name")
            .and_then(Value::as_str)
            .unwrap_or(table_name);

        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let owner: Option<String> = sqlx::query_scalar(
                "SELECT plugin_id FROM plugin_tables WHERE table_name = $1 FOR UPDATE",
            )
            .bind(table_name)
            .fetch_optional(&mut *tx)
            .await?;
            if owner.as_deref().is_some_and(|owner| owner != plugin_id) {
                bail!("Table {table_name} is already owned by another plugin");
            }
            let previous: Option<Value> = sqlx::query_scalar(
                "SELECT schema FROM plugin_tables
                 WHERE plugin_id = $1 AND table_name = $2",
            )
            .bind(plugin_id)
            .bind(table_name)
            .fetch_optional(&mut *tx)
            .await?;
            if previous.as_ref() == Some(&schema) {
                tx.rollback().await?;
                return Ok(false);
            }
            sqlx::query(
                "INSERT INTO plugin_tables
                 (plugin_id, table_name, schema, display_name, created_at)
                 VALUES ($1,$2,$3,$4,$5)
                 ON CONFLICT(plugin_id, table_name) DO UPDATE SET
                   schema = EXCLUDED.schema,
                   display_name = EXCLUDED.display_name",
            )
            .bind(plugin_id)
            .bind(table_name)
            .bind(&schema)
            .bind(display_name)
            .bind(chrono::Utc::now().timestamp())
            .execute(&mut *tx)
            .await?;
            tx.commit().await?;
            Ok(true)
        })
    }

    fn insert_plugin_table(
        &self,
        plugin_id: &str,
        table_name: &str,
        id: &str,
        data: &Value,
    ) -> Result<()> {
        let data = data.clone();
        self.block_on(async {
            let schema = require_owner(self, plugin_id, table_name).await?;
            let data = prepared_record(&data, &schema, true)?;
            let now = chrono::Utc::now().timestamp();
            sqlx::query(
                "INSERT INTO plugin_records
                 (plugin_id, table_name, id, data, created_at, updated_at)
                 VALUES ($1,$2,$3,$4,$5,$5)",
            )
            .bind(plugin_id)
            .bind(table_name)
            .bind(id)
            .bind(data)
            .bind(now)
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn update_plugin_table(
        &self,
        plugin_id: &str,
        table_name: &str,
        id: &str,
        data: &Value,
    ) -> Result<bool> {
        let mut data = data
            .as_object()
            .cloned()
            .ok_or_else(|| anyhow::anyhow!("Data must be a JSON object"))?;
        self.block_on(async {
            let schema = require_owner(self, plugin_id, table_name).await?;
            validate_record_fields(&data, &schema, false)?;
            if data.contains_key("updated_at") {
                data.insert(
                    "updated_at".to_string(),
                    Value::String(chrono::Utc::now().to_rfc3339()),
                );
            }
            if let Some(status) = data.get("status").and_then(Value::as_str) {
                if !matches!(status, "published" | "scheduled") {
                    data.insert("published_at".to_string(), Value::Null);
                } else if status == "published"
                    && data
                        .get("published_at")
                        .and_then(Value::as_str)
                        .is_none_or(|value| value.trim().is_empty())
                {
                    let existing: Option<String> = sqlx::query_scalar(
                        "SELECT data ->> 'published_at' FROM plugin_records
                         WHERE plugin_id = $1 AND table_name = $2 AND id = $3",
                    )
                    .bind(plugin_id)
                    .bind(table_name)
                    .bind(id)
                    .fetch_optional(self.pool())
                    .await?
                    .flatten();
                    if existing.as_deref().is_none_or(str::is_empty) {
                        data.insert(
                            "published_at".to_string(),
                            Value::String(chrono::Utc::now().to_rfc3339()),
                        );
                    }
                }
            }
            Ok(sqlx::query(
                "UPDATE plugin_records
                 SET data = data || $4, updated_at = $5
                 WHERE plugin_id = $1 AND table_name = $2 AND id = $3",
            )
            .bind(plugin_id)
            .bind(table_name)
            .bind(id)
            .bind(Value::Object(data))
            .bind(chrono::Utc::now().timestamp())
            .execute(self.pool())
            .await?
            .rows_affected()
                > 0)
        })
    }

    fn delete_plugin_table(&self, plugin_id: &str, table_name: &str, id: &str) -> Result<bool> {
        self.block_on(async {
            require_owner(self, plugin_id, table_name).await?;
            Ok(sqlx::query(
                "DELETE FROM plugin_records
                 WHERE plugin_id = $1 AND table_name = $2 AND id = $3",
            )
            .bind(plugin_id)
            .bind(table_name)
            .bind(id)
            .execute(self.pool())
            .await?
            .rows_affected()
                > 0)
        })
    }

    fn insert_plugin_record(
        &self,
        plugin_id: &str,
        table_name: &str,
        data: &Value,
    ) -> Result<String> {
        let id = uuid::Uuid::new_v4().to_string();
        self.insert_plugin_table(plugin_id, table_name, &id, data)?;
        Ok(id)
    }

    fn find_plugin_records(
        &self,
        plugin_id: &str,
        table_name: &str,
        query: &Value,
    ) -> Result<Vec<Value>> {
        self.block_on(async {
            let owner = resolve_owner(self, plugin_id, table_name).await?;
            let query = query
                .as_object()
                .ok_or_else(|| anyhow::anyhow!("Query must be a JSON object"))?;
            let mut builder = sqlx::QueryBuilder::<sqlx::Postgres>::new(
                "SELECT id, data FROM plugin_records WHERE plugin_id = ",
            );
            builder
                .push_bind(owner)
                .push(" AND table_name = ")
                .push_bind(table_name);
            push_filters(&mut builder, query);
            if let Some(order) = query.get("order_by").and_then(Value::as_str) {
                let parts = order.split_whitespace().collect::<Vec<_>>();
                if let Some(column) = parts.first().copied().filter(|value| safe_name(value)) {
                    let direction = parts
                        .get(1)
                        .map(|value| value.to_ascii_uppercase())
                        .filter(|value| matches!(value.as_str(), "ASC" | "DESC"))
                        .unwrap_or_else(|| "ASC".to_string());
                    if column == "id" {
                        builder.push(" ORDER BY id ");
                    } else {
                        builder.push(" ORDER BY data ->> ");
                        builder.push_bind(column);
                        builder.push(" ");
                    }
                    builder.push(direction);
                }
            }
            if let Some(limit) = query.get("limit").and_then(Value::as_u64) {
                builder.push(" LIMIT ").push_bind(limit.min(10_000) as i64);
            }
            if let Some(offset) = query.get("offset").and_then(Value::as_u64) {
                builder.push(" OFFSET ").push_bind(offset as i64);
            }
            let rows = builder.build().fetch_all(self.pool()).await?;
            Ok(rows
                .into_iter()
                .map(|row| merged_record(row.get("id"), row.get("data")))
                .collect())
        })
    }

    fn count_plugin_records(
        &self,
        plugin_id: &str,
        table_name: &str,
        query: &Value,
    ) -> Result<u64> {
        self.block_on(async {
            let owner = resolve_owner(self, plugin_id, table_name).await?;
            let query = query
                .as_object()
                .ok_or_else(|| anyhow::anyhow!("Query must be a JSON object"))?;
            let mut builder = sqlx::QueryBuilder::<sqlx::Postgres>::new(
                "SELECT COUNT(*) FROM plugin_records WHERE plugin_id = ",
            );
            builder
                .push_bind(owner)
                .push(" AND table_name = ")
                .push_bind(table_name);
            push_filters(&mut builder, query);
            let count: i64 = builder.build_query_scalar().fetch_one(self.pool()).await?;
            Ok(count as u64)
        })
    }

    fn find_plugin_record_by_id(
        &self,
        plugin_id: &str,
        table_name: &str,
        id: &str,
    ) -> Result<Option<Value>> {
        self.block_on(async {
            let owner = resolve_owner(self, plugin_id, table_name).await?;
            Ok(sqlx::query(
                "SELECT data FROM plugin_records
                 WHERE plugin_id = $1 AND table_name = $2 AND id = $3",
            )
            .bind(owner)
            .bind(table_name)
            .bind(id)
            .fetch_optional(self.pool())
            .await?
            .map(|row| merged_record(id.to_string(), row.get("data"))))
        })
    }

    fn update_plugin_record(
        &self,
        plugin_id: &str,
        table_name: &str,
        id: &str,
        data: &Value,
    ) -> Result<bool> {
        self.update_plugin_table(plugin_id, table_name, id, data)
    }

    fn delete_plugin_record(&self, plugin_id: &str, table_name: &str, id: &str) -> Result<bool> {
        self.delete_plugin_table(plugin_id, table_name, id)
    }

    fn list_plugin_table_items_paginated(
        &self,
        table_name: &str,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<Vec<(String, Value)>> {
        self.block_on(async {
            let owner = resolve_owner(self, "", table_name).await?;
            Ok(sqlx::query(
                "SELECT id, data FROM plugin_records
                 WHERE plugin_id = $1 AND table_name = $2
                 ORDER BY created_at DESC LIMIT $3 OFFSET $4",
            )
            .bind(owner)
            .bind(table_name)
            .bind(limit.map(i64::from))
            .bind(i64::from(offset.unwrap_or(0)))
            .fetch_all(self.pool())
            .await?
            .into_iter()
            .map(|row| (row.get("id"), row.get("data")))
            .collect())
        })
    }

    fn count_plugin_table_items(&self, table_name: &str) -> Result<u64> {
        self.block_on(async {
            let owner = resolve_owner(self, "", table_name).await?;
            let count: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM plugin_records
                 WHERE plugin_id = $1 AND table_name = $2",
            )
            .bind(owner)
            .bind(table_name)
            .fetch_one(self.pool())
            .await?;
            Ok(count as u64)
        })
    }
}

async fn require_owner(
    database: &PostgresDatabase,
    plugin_id: &str,
    table_name: &str,
) -> Result<Value> {
    let schema: Option<Value> = sqlx::query_scalar(
        "SELECT schema FROM plugin_tables WHERE plugin_id = $1 AND table_name = $2",
    )
    .bind(plugin_id)
    .bind(table_name)
    .fetch_optional(database.pool())
    .await?;
    schema.ok_or_else(|| anyhow::anyhow!("Table {table_name} is not owned by plugin {plugin_id}"))
}

async fn resolve_owner(
    database: &PostgresDatabase,
    plugin_id: &str,
    table_name: &str,
) -> Result<String> {
    if !plugin_id.is_empty() {
        let _ = require_owner(database, plugin_id, table_name).await?;
        return Ok(plugin_id.to_string());
    }
    sqlx::query_scalar("SELECT plugin_id FROM plugin_tables WHERE table_name = $1")
        .bind(table_name)
        .fetch_optional(database.pool())
        .await?
        .ok_or_else(|| anyhow::anyhow!("Table '{table_name}' not found"))
}

fn push_filters<'a>(
    builder: &mut sqlx::QueryBuilder<'a, sqlx::Postgres>,
    query: &'a serde_json::Map<String, Value>,
) {
    if let Some(id) = query.get("id").and_then(Value::as_str) {
        builder.push(" AND id = ").push_bind(id);
    }
    if let Some(filters) = query.get("where").and_then(Value::as_object) {
        for (field, value) in filters.iter().filter(|(field, _)| safe_name(field)) {
            if field == "id" {
                if let Some(id) = value.as_str() {
                    builder.push(" AND id = ").push_bind(id);
                }
            } else {
                builder
                    .push(" AND data -> ")
                    .push_bind(field)
                    .push(" = ")
                    .push_bind(value);
            }
        }
    }
    if let Some(filters) = query.get("where_in").and_then(Value::as_object) {
        for (field, values) in filters.iter().filter(|(field, _)| safe_name(field)) {
            let Some(values) = values.as_array().filter(|values| !values.is_empty()) else {
                continue;
            };
            builder.push(" AND data -> ").push_bind(field).push(" IN (");
            let mut separated = builder.separated(", ");
            for value in values {
                separated.push_bind(value);
            }
            separated.push_unseparated(")");
        }
    }
    if let Some(filters) = query.get("where_lte").and_then(Value::as_object) {
        for (field, value) in filters.iter().filter(|(field, _)| safe_name(field)) {
            let comparison = if value.as_str() == Some("$now") {
                chrono::Utc::now().to_rfc3339()
            } else {
                value
                    .as_str()
                    .map(str::to_string)
                    .unwrap_or_else(|| value.to_string())
            };
            builder
                .push(" AND data ->> ")
                .push_bind(field)
                .push(" <= ")
                .push_bind(comparison);
        }
    }
}

fn safe_name(value: &str) -> bool {
    !value.is_empty()
        && value
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || character == '_')
}

fn merged_record(id: String, data: Value) -> Value {
    let mut object = data.as_object().cloned().unwrap_or_default();
    object.insert("id".to_string(), Value::String(id));
    Value::Object(object)
}

fn prepared_record(data: &Value, schema: &Value, inserting: bool) -> Result<Value> {
    let mut object = data
        .as_object()
        .cloned()
        .ok_or_else(|| anyhow::anyhow!("Data must be a JSON object"))?;
    if inserting {
        if let Some(columns) = schema.get("columns").and_then(Value::as_array) {
            for column in columns {
                let Some(name) = column.get("name").and_then(Value::as_str) else {
                    continue;
                };
                if !object.contains_key(name) {
                    if let Some(default) = column.get("default") {
                        object.insert(name.to_string(), default.clone());
                    }
                }
            }
        }
    }
    validate_record_fields(&object, schema, inserting)?;
    if let Some(status) = object.get("status").and_then(Value::as_str) {
        if status == "published"
            && object
                .get("published_at")
                .and_then(Value::as_str)
                .is_none_or(|value| value.trim().is_empty())
        {
            object.insert(
                "published_at".to_string(),
                Value::String(chrono::Utc::now().to_rfc3339()),
            );
        } else if !matches!(status, "published" | "scheduled") {
            object.insert("published_at".to_string(), Value::Null);
        }
    }
    Ok(Value::Object(object))
}

fn validate_record_fields(
    object: &serde_json::Map<String, Value>,
    schema: &Value,
    require_all: bool,
) -> Result<()> {
    let columns = schema
        .get("columns")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    for column in columns {
        let Some(name) = column.get("name").and_then(Value::as_str) else {
            continue;
        };
        let value = object.get(name);
        if require_all
            && column.get("required").and_then(Value::as_bool) == Some(true)
            && value.is_none_or(Value::is_null)
        {
            bail!("Required plugin field '{name}' is missing");
        }
        let Some(value) = value.filter(|value| !value.is_null()) else {
            continue;
        };
        let field_type = column.get("type").and_then(Value::as_str).unwrap_or("text");
        let valid = match field_type {
            "integer" | "int" => value.as_i64().is_some() || value.as_u64().is_some(),
            "real" | "float" | "number" => value.is_number(),
            "boolean" | "bool" => value.is_boolean(),
            "json" | "object" => value.is_object(),
            "array" => value.is_array(),
            "blob" | "binary" => value.is_string(),
            _ => value.is_string(),
        };
        if !valid {
            bail!("Plugin field '{name}' does not match type '{field_type}'");
        }
    }
    Ok(())
}

#[cfg(test)]
mod integration_tests {
    use super::*;
    use serde_json::json;

    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "requires CMS_TEST_POSTGRES_URL pointing to an isolated PostgreSQL database"]
    async fn postgres_plugin_contract() {
        let url = std::env::var("CMS_TEST_POSTGRES_URL")
            .expect("CMS_TEST_POSTGRES_URL is required for this integration test");
        let database = PostgresDatabase::connect(&url).await.unwrap();
        database.migrate().await.unwrap();
        sqlx::query("TRUNCATE plugin_records, plugin_tables, plugins CASCADE")
            .execute(database.pool())
            .await
            .unwrap();

        database
            .register_plugin(
                "events",
                "Events",
                "1.0.0",
                "events.wasm",
                &json!({ "description": "Events" }),
                &json!({}),
                &json!({}),
            )
            .unwrap();
        assert_eq!(database.list_plugins().unwrap().len(), 1);
        let schema = json!({
            "name": "events",
            "display_name": "Events",
            "columns": [
                { "name": "title", "type": "text", "required": true },
                { "name": "starts_at", "type": "datetime" }
            ],
            "features": ["timestamps", "drafts"]
        });
        assert!(
            database
                .ensure_plugin_table("events", &schema.to_string())
                .unwrap()
        );
        assert!(
            !database
                .ensure_plugin_table("events", &schema.to_string())
                .unwrap()
        );
        assert_eq!(
            database.get_table_owner("events").unwrap().as_deref(),
            Some("events")
        );
        assert!(
            database
                .get_plugin_table_schemas("events")
                .unwrap()
                .contains_key("events")
        );

        let first = database
            .insert_plugin_record(
                "events",
                "events",
                &json!({
                    "title": "First",
                    "status": "published",
                    "starts_at": "2026-07-20T10:00:00Z"
                }),
            )
            .unwrap();
        database
            .insert_plugin_record(
                "events",
                "events",
                &json!({
                    "title": "Second",
                    "status": "draft",
                    "starts_at": "2026-08-20T10:00:00Z"
                }),
            )
            .unwrap();
        let published = database
            .find_plugin_records(
                "events",
                "events",
                &json!({ "where": { "status": "published" } }),
            )
            .unwrap();
        assert_eq!(published.len(), 1);
        assert!(published[0].get("published_at").is_some());
        assert_eq!(
            database
                .count_plugin_records(
                    "events",
                    "events",
                    &json!({
                        "where_in": { "status": ["published", "scheduled"] },
                        "where_lte": { "starts_at": "2026-07-31T23:59:59Z" }
                    }),
                )
                .unwrap(),
            1
        );
        assert!(
            database
                .update_plugin_record(
                    "events",
                    "events",
                    &first,
                    &json!({ "title": "Updated" }),
                )
                .unwrap()
        );
        assert_eq!(
            database
                .find_plugin_record_by_id("events", "events", &first)
                .unwrap()
                .unwrap()
                .get("title"),
            Some(&json!("Updated"))
        );
        assert_eq!(database.count_plugin_table_items("events").unwrap(), 2);
        assert!(
            database
                .delete_plugin_record("events", "events", &first)
                .unwrap()
        );
    }
}
