use super::*;
use serde_json::json;

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL pointing to an isolated PostgreSQL database"]
async fn postgres_content_contract() {
    let url = std::env::var("CMS_TEST_POSTGRES_URL")
        .expect("CMS_TEST_POSTGRES_URL is required for this integration test");
    let database = PostgresDatabase::connect(&url).await.unwrap();
    database.migrate().await.unwrap();
    sqlx::query("TRUNCATE collection_items, collections, pages CASCADE")
        .execute(database.pool())
        .await
        .unwrap();

    database
        .create_page(
            "page-one",
            "/first",
            &json!({
                "title": "First",
                "seo": { "sitemap_priority": 0.7, "change_frequency": "weekly" }
            }),
        )
        .unwrap();
    database
        .create_page(
            "page-two",
            "/second",
            &json!({ "title": "Second", "seo": { "index": false } }),
        )
        .unwrap();
    assert_eq!(database.count_pages().unwrap(), 2);
    assert_eq!(
        database.get_page_by_path("/first").unwrap().unwrap().0,
        "page-one"
    );
    let sitemap_pages = database.list_sitemap_pages(50_001, 0).unwrap();
    assert_eq!(sitemap_pages.len(), 1);
    assert_eq!(sitemap_pages[0].path, "/first");
    assert_eq!(sitemap_pages[0].seo.as_ref().unwrap()["sitemap_priority"], 0.7);
    assert!(sitemap_pages[0].updated_at > 0);
    database
        .update_page_full(
            "page-one",
            Some("/renamed"),
            &json!({ "title": "Renamed" }),
        )
        .unwrap();
    assert_eq!(
        database
            .get_page("page-one")
            .unwrap()
            .unwrap()
            .1
            .get("title"),
        Some(&json!("Renamed"))
    );
    assert_eq!(
        database.list_pages_paginated(Some(1), Some(0)).unwrap().len(),
        1
    );
    database.delete_page("page-two").unwrap();
    assert_eq!(database.count_pages().unwrap(), 1);

    database
        .create_collection(
            "articles",
            &json!({ "type": "object", "properties": {} }),
        )
        .unwrap();
    // A save with unchanged protected settings succeeds. A newer administrator
    // write during enrichment must never be restored by the older editor.
    let saved = json!({"title":"Saved", "localization":{"site_elements":{"navigation":{"logo_text":"Old"},"footer":{"copyright":"Old"}}}});
    database.create_page("guarded", "/guarded", &saved).unwrap();
    let expected = saved.pointer("/localization/site_elements");
    let mut editor = saved.clone();
    editor["title"] = json!("Edited");
    assert_eq!(database.update_page_preserving_site_elements("guarded", None, &editor, expected).unwrap(), 1);
    let mut admin = saved.clone();
    admin["localization"]["site_elements"]["navigation"]["logo_text"] = json!("New");
    database.update_page_full("guarded", None, &admin).unwrap();
    let conflict = database.update_page_preserving_site_elements("guarded", None, &editor, expected).unwrap_err();
    assert!(conflict.is::<crate::content_repository::ProtectedSiteElementsChanged>());
    assert_eq!(database.get_page("guarded").unwrap().unwrap().1, admin);
    database.delete_page("guarded").unwrap();
    assert_eq!(database.update_page_preserving_site_elements("guarded", None, &editor, expected).unwrap(), 0);
    assert_eq!(database.update_page_full("guarded", None, &editor).unwrap(), 0);

    let plain = json!({"title":"Without legacy settings"});
    database.create_page("plain-guarded", "/plain-guarded", &plain).unwrap();
    assert_eq!(database.update_page_preserving_site_elements("plain-guarded", None, &plain, None).unwrap(), 1);

    // A missing subtree and an explicitly stored JSON null are distinct snapshots.
    let explicit_null = json!({
        "title": "Saved by administrator",
        "localization": {"site_elements": null}
    });
    assert_eq!(
        database.update_page_full("plain-guarded", None, &explicit_null).unwrap(),
        1
    );
    let conflict = database
        .update_page_preserving_site_elements("plain-guarded", Some("/stale-path"), &plain, None)
        .unwrap_err();
    assert!(conflict.is::<crate::content_repository::ProtectedSiteElementsChanged>());
    assert_eq!(
        database.get_page("plain-guarded").unwrap().unwrap(),
        ("/plain-guarded".to_owned(), explicit_null.clone())
    );

    let mut editor_with_null = explicit_null.clone();
    editor_with_null["title"] = json!("Saved by editor");
    assert_eq!(
        database
            .update_page_preserving_site_elements(
                "plain-guarded",
                Some("/editor-path"),
                &editor_with_null,
                explicit_null.pointer("/localization/site_elements"),
            )
            .unwrap(),
        1
    );
    assert_eq!(
        database.get_page("plain-guarded").unwrap().unwrap(),
        ("/editor-path".to_owned(), editor_with_null)
    );
    database.delete_page("plain-guarded").unwrap();

    for (id, title) in [("article-one", "One"), ("article-two", "Two")] {
        database
            .create_collection_item(id, "articles", &json!({ "title": title }))
            .unwrap();
    }
    assert_eq!(database.count_collection_items("articles").unwrap(), 2);
    assert_eq!(
        database
            .list_collection_items_paginated("articles", Some(1), Some(0))
            .unwrap()
            .len(),
        1
    );
    database
        .update_collection_item(
            "articles",
            "article-one",
            &json!({ "title": "Updated" }),
        )
        .unwrap();
    assert_eq!(
        database
            .get_collection_item("articles", "article-one")
            .unwrap()
            .unwrap(),
        json!({ "title": "Updated" })
    );
    database
        .delete_collection_item("articles", "article-two")
        .unwrap();
    assert_eq!(database.count_collection_items("articles").unwrap(), 1);
}
