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
