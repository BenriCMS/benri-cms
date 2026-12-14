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
            .update_plugin_record("events", "events", &first, &json!({ "title": "Updated" }),)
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

async fn isolated_database() -> PostgresDatabase {
    let url = std::env::var("CMS_TEST_POSTGRES_URL")
        .expect("CMS_TEST_POSTGRES_URL is required for this integration test");
    let database = PostgresDatabase::connect(&url).await.unwrap();
    database.migrate().await.unwrap();
    sqlx::query("TRUNCATE plugin_records, plugin_tables, plugins CASCADE")
        .execute(database.pool())
        .await
        .unwrap();
    database
}

fn register(database: &PostgresDatabase, id: &str, name: &str) {
    database
        .register_plugin(
            id,
            name,
            "1.0.0",
            &format!("{id}.wasm"),
            &json!({}),
            &json!({}),
            &json!({}),
        )
        .unwrap();
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL pointing to an isolated PostgreSQL database"]
async fn postgres_plugin_contract_registry_upsert_and_schema_ownership() {
    let database = isolated_database().await;
    register(&database, "owner", "Zebra");
    register(&database, "other", "Alpha");
    assert_eq!(
        database
            .list_plugins()
            .unwrap()
            .iter()
            .map(|(id, _, _)| id.as_str())
            .collect::<Vec<_>>(),
        vec!["other", "owner"]
    );
    assert!(database.get_plugin("missing").unwrap().is_none());
    database
        .register_plugin(
            "owner",
            "Updated plugin",
            "2.0.0",
            "new.wasm",
            &json!({"description":"Updated"}),
            &json!({"type":"object"}),
            &json!({"order":["title"]}),
        )
        .unwrap();
    let stored = database.get_plugin("owner").unwrap().unwrap();
    assert_eq!(stored.0, "new.wasm");
    assert_eq!(stored.1, json!({"description":"Updated"}));
    assert_eq!(stored.2, json!({"type":"object"}));
    assert_eq!(stored.3, json!({"order":["title"]}));
    assert_eq!(database.list_plugins().unwrap().len(), 2);

    let schema = json!({"name":"catalog","display_name":"Product catalog","columns":[{"name":"title","type":"text","required":true}]});
    assert!(
        database
            .ensure_plugin_table("owner", &schema.to_string())
            .unwrap()
    );
    assert!(
        database
            .is_table_owned_by_plugin("owner", "catalog")
            .unwrap()
    );
    assert!(
        !database
            .is_table_owned_by_plugin("other", "catalog")
            .unwrap()
    );
    assert_eq!(database.get_table_owner("missing").unwrap(), None);
    assert!(
        database
            .ensure_plugin_table("other", &schema.to_string())
            .unwrap_err()
            .to_string()
            .contains("another plugin")
    );
    let mut updated = schema.clone();
    updated["columns"]
        .as_array_mut()
        .unwrap()
        .push(json!({"name":"stock","type":"integer","default":0}));
    assert!(
        database
            .ensure_plugin_table("owner", &updated.to_string())
            .unwrap()
    );
    assert!(
        !database
            .ensure_plugin_table("owner", &updated.to_string())
            .unwrap()
    );
    let schemas = database.get_plugin_table_schemas("owner").unwrap();
    assert_eq!(schemas["catalog"]["title"], "Product catalog");
    assert_eq!(schemas["catalog"]["properties"]["stock"]["default"], 0);
    assert!(
        database
            .get_plugin_table_schemas("other")
            .unwrap()
            .is_empty()
    );
    for invalid in [
        "not-json",
        r#"{}"#,
        r#"{"name":"bad-name","columns":[]}"#,
        r#"{"name":"missing_columns"}"#,
        r#"{"name":"invalid_column","columns":[{}]}"#,
        r#"{"name":"invalid_column","columns":[{"name":"bad.name"}]}"#,
    ] {
        assert!(
            database.ensure_plugin_table("owner", invalid).is_err(),
            "{invalid}"
        );
    }
    assert_eq!(
        database.get_table_owner("catalog").unwrap().as_deref(),
        Some("owner")
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL pointing to an isolated PostgreSQL database"]
async fn postgres_plugin_contract_queries_pagination_and_mutation_boundaries() {
    let database = isolated_database().await;
    register(&database, "records", "Records");
    register(&database, "unrelated", "Unrelated");
    let schema = json!({"name":"records","columns":[{"name":"title","type":"text","required":true},{"name":"rank","type":"integer"}]});
    database
        .ensure_plugin_table("records", &schema.to_string())
        .unwrap();
    for (id, title, rank) in [("a", "Alpha", 1), ("b", "Beta", 2), ("c", "Gamma", 3)] {
        database
            .insert_plugin_table(
                "records",
                "records",
                id,
                &json!({"id":"spoof","title":title,"rank":rank,"category":"sample"}),
            )
            .unwrap();
    }
    let ids = |records: Vec<Value>| {
        records
            .iter()
            .map(|record| record["id"].as_str().unwrap().to_string())
            .collect::<Vec<_>>()
    };
    assert_eq!(
        ids(database
            .find_plugin_records(
                "records",
                "records",
                &json!({"order_by":"id DESC","limit":1,"offset":1})
            )
            .unwrap()),
        vec!["b"]
    );
    assert_eq!(
        ids(database
            .find_plugin_records("records", "records", &json!({"order_by":"title DESC"}))
            .unwrap()),
        vec!["c", "b", "a"]
    );
    assert_eq!(
        ids(database
            .find_plugin_records("records", "records", &json!({"order_by":"title invalid"}))
            .unwrap()),
        vec!["a", "b", "c"]
    );
    assert_eq!(
        database
            .find_plugin_records(
                "records",
                "records",
                &json!({"order_by":"invalid-field DESC","limit":0})
            )
            .unwrap(),
        Vec::<Value>::new()
    );
    assert_eq!(
        ids(database
            .find_plugin_records(
                "",
                "records",
                &json!({"where":{"id":"a","category":"sample"}})
            )
            .unwrap()),
        vec!["a"]
    );
    assert_eq!(
        database
            .count_plugin_records(
                "",
                "records",
                &json!({"where_in":{"rank":[1,3]},"where_lte":{"title":"Gamma"}})
            )
            .unwrap(),
        2
    );
    assert_eq!(
        database
            .find_plugin_record_by_id("", "records", "b")
            .unwrap()
            .unwrap()["id"],
        "b"
    );
    assert!(
        database
            .find_plugin_record_by_id("records", "records", "missing")
            .unwrap()
            .is_none()
    );
    assert_eq!(database.count_plugin_table_items("records").unwrap(), 3);
    assert_eq!(
        database
            .list_plugin_table_items_paginated("records", Some(1), Some(1))
            .unwrap()
            .len(),
        1
    );
    assert_eq!(
        database
            .list_plugin_table_items_paginated("records", None, None)
            .unwrap()
            .len(),
        3
    );
    assert!(
        database
            .list_plugin_table_items_paginated("records", Some(1), Some(99))
            .unwrap()
            .is_empty()
    );
    assert!(
        !database
            .update_plugin_table("records", "records", "missing", &json!({"title":"Missing"}))
            .unwrap()
    );
    assert!(
        !database
            .delete_plugin_table("records", "records", "missing")
            .unwrap()
    );
    assert!(
        database
            .insert_plugin_table("records", "records", "a", &json!({"title":"Duplicate"}))
            .is_err()
    );
    assert!(
        database
            .insert_plugin_table("records", "records", "bad", &json!({"rank":4}))
            .is_err()
    );
    assert!(
        database
            .update_plugin_record("records", "records", "a", &json!({"rank":"wrong"}))
            .is_err()
    );
    assert!(
        database
            .update_plugin_table("records", "records", "a", &json!([]))
            .is_err()
    );
    assert!(
        database
            .find_plugin_records("records", "records", &json!([]))
            .is_err()
    );
    assert!(
        database
            .count_plugin_records("records", "records", &json!([]))
            .is_err()
    );
    for plugin in ["unrelated", "missing"] {
        assert!(
            database
                .find_plugin_records(plugin, "records", &json!({}))
                .is_err()
        );
        assert!(
            database
                .find_plugin_record_by_id(plugin, "records", "a")
                .is_err()
        );
        assert!(
            database
                .insert_plugin_record(plugin, "records", &json!({"title":"Denied"}))
                .is_err()
        );
        assert!(
            database
                .update_plugin_record(plugin, "records", "a", &json!({"title":"Denied"}))
                .is_err()
        );
        assert!(
            database
                .delete_plugin_record(plugin, "records", "a")
                .is_err()
        );
    }
    assert!(database.count_plugin_table_items("missing").is_err());
    assert!(
        database
            .find_plugin_records("", "missing", &json!({}))
            .is_err()
    );
    assert_eq!(database.count_plugin_table_items("records").unwrap(), 3);
    assert_eq!(
        database
            .find_plugin_record_by_id("records", "records", "a")
            .unwrap()
            .unwrap()["title"],
        "Alpha"
    );
    assert!(
        database
            .delete_plugin_table("records", "records", "a")
            .unwrap()
    );
    assert_eq!(database.count_plugin_table_items("records").unwrap(), 2);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL pointing to an isolated PostgreSQL database"]
async fn postgres_plugin_contract_publication_preserves_and_clears_timestamps() {
    let database = isolated_database().await;
    register(&database, "posts", "Posts");
    database
        .ensure_plugin_table(
            "posts",
            &json!({"name":"posts","columns":[{"name":"title","type":"text","required":true}]})
                .to_string(),
        )
        .unwrap();
    database
        .insert_plugin_table(
            "posts",
            "posts",
            "first",
            &json!({"title":"First","status":"published","published_at":"2024-01-02T03:04:05Z"}),
        )
        .unwrap();
    assert!(
        database
            .update_plugin_table(
                "posts",
                "posts",
                "first",
                &json!({"status":"published","updated_at":"untrusted"})
            )
            .unwrap()
    );
    let first = database
        .find_plugin_record_by_id("posts", "posts", "first")
        .unwrap()
        .unwrap();
    assert_eq!(first["published_at"], "2024-01-02T03:04:05Z");
    assert_ne!(first["updated_at"], "untrusted");
    assert!(chrono::DateTime::parse_from_rfc3339(first["updated_at"].as_str().unwrap()).is_ok());
    assert!(
        database
            .update_plugin_record("posts", "posts", "first", &json!({"status":"draft"}))
            .unwrap()
    );
    assert_eq!(
        database
            .find_plugin_record_by_id("posts", "posts", "first")
            .unwrap()
            .unwrap()["published_at"],
        Value::Null
    );
    assert!(
        database
            .update_plugin_record("posts", "posts", "first", &json!({"status":"published"}))
            .unwrap()
    );
    let republished = database
        .find_plugin_record_by_id("posts", "posts", "first")
        .unwrap()
        .unwrap();
    assert!(
        chrono::DateTime::parse_from_rfc3339(republished["published_at"].as_str().unwrap()).is_ok()
    );
    let future = (chrono::Utc::now() + chrono::Duration::days(30)).to_rfc3339();
    assert!(
        database
            .update_plugin_record(
                "posts",
                "posts",
                "first",
                &json!({"status":"scheduled","published_at":future})
            )
            .unwrap()
    );
    assert_eq!(
        database
            .find_plugin_record_by_id("posts", "posts", "first")
            .unwrap()
            .unwrap()["published_at"],
        future
    );
    assert_eq!(
        database
            .count_plugin_records(
                "posts",
                "posts",
                &json!({"where_lte":{"published_at":"$now"}})
            )
            .unwrap(),
        0
    );
}
