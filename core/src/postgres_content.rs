use anyhow::Result;
use serde_json::Value;
use sqlx::Row;

use crate::{
    content_repository::{ContentRepository, SitemapPageRecord},
    postgres::PostgresDatabase,
};

impl ContentRepository for PostgresDatabase {
    fn create_page(&self, id: &str, path: &str, layout: &Value) -> Result<()> {
        self.block_on(async {
            let now = chrono::Utc::now().timestamp();
            sqlx::query(
                "INSERT INTO pages (id, path, layout, created_at, updated_at)
                 VALUES ($1, $2, $3, $4, $4)",
            )
            .bind(id)
            .bind(path)
            .bind(layout)
            .bind(now)
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn get_page(&self, id: &str) -> Result<Option<(String, Value)>> {
        self.block_on(async {
            Ok(sqlx::query("SELECT path, layout FROM pages WHERE id = $1")
                .bind(id)
                .fetch_optional(self.pool())
                .await?
                .map(|row| (row.get("path"), row.get("layout"))))
        })
    }

    fn get_page_by_path(&self, path: &str) -> Result<Option<(String, Value)>> {
        self.block_on(async {
            Ok(sqlx::query("SELECT id, layout FROM pages WHERE path = $1")
                .bind(path)
                .fetch_optional(self.pool())
                .await?
                .map(|row| (row.get("id"), row.get("layout"))))
        })
    }

    fn list_pages(&self) -> Result<Vec<(String, String, Option<String>)>> {
        self.list_pages_paginated(None, None)
    }

    fn list_pages_paginated(
        &self,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<Vec<(String, String, Option<String>)>> {
        self.block_on(async {
            Ok(sqlx::query(
                "SELECT id, path, layout ->> 'title' AS title
                 FROM pages ORDER BY created_at DESC LIMIT $1 OFFSET $2",
            )
            .bind(limit.map(i64::from))
            .bind(i64::from(offset.unwrap_or(0)))
            .fetch_all(self.pool())
            .await?
            .into_iter()
            .map(|row| (row.get("id"), row.get("path"), row.get("title")))
            .collect())
        })
    }

    fn count_pages(&self) -> Result<u64> {
        self.block_on(async {
            let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM pages")
                .fetch_one(self.pool())
                .await?;
            Ok(count as u64)
        })
    }

    fn list_sitemap_pages(&self, limit: u32, offset: u32) -> Result<Vec<SitemapPageRecord>> {
        self.block_on(async {
            Ok(sqlx::query(
                "SELECT path, layout -> 'seo' AS seo, updated_at
                 FROM pages
                 WHERE path NOT LIKE '%:%'
                   AND (layout -> 'seo' -> 'include_in_sitemap' IS NULL
                        OR layout -> 'seo' -> 'include_in_sitemap' <> 'false'::jsonb)
                   AND (layout -> 'seo' -> 'index' IS NULL
                        OR layout -> 'seo' -> 'index' <> 'false'::jsonb)
                 ORDER BY path ASC
                 LIMIT $1 OFFSET $2",
            )
            .bind(i64::from(limit))
            .bind(i64::from(offset))
            .fetch_all(self.pool())
            .await?
            .into_iter()
            .map(|row| SitemapPageRecord {
                path: row.get("path"),
                seo: row.try_get("seo").ok(),
                updated_at: row.get("updated_at"),
            })
            .collect())
        })
    }

    fn update_page(&self, id: &str, layout: &Value) -> Result<()> {
        self.update_page_full(id, None, layout).map(|_| ())
    }

    fn update_page_full(&self, id: &str, path: Option<&str>, layout: &Value) -> Result<u64> {
        self.block_on(async {
            Ok(sqlx::query(
                "UPDATE pages
                 SET path = COALESCE($2, path), layout = $3, updated_at = $4
                 WHERE id = $1",
            )
            .bind(id)
            .bind(path)
            .bind(layout)
            .bind(chrono::Utc::now().timestamp())
            .execute(self.pool())
            .await?.rows_affected())
        })
    }

    fn update_page_preserving_site_elements(
        &self, id: &str, path: Option<&str>, layout: &Value, expected: Option<&Value>,
    ) -> Result<u64> {
        self.block_on(async {
            // Lock and compare inside the same statement as the write. A prior
            // Rust permission check is not sufficient across asynchronous work.
            let row = sqlx::query(
                "WITH current AS MATERIALIZED (
                     SELECT id, layout FROM pages WHERE id = $1 FOR UPDATE
                 ), updated AS (
                     UPDATE pages SET path = COALESCE($2, pages.path),
                         layout = $3, updated_at = $4
                     FROM current
                     WHERE pages.id = current.id
                       AND (current.layout #> '{localization,site_elements}')
                           IS NOT DISTINCT FROM $5::jsonb
                     RETURNING pages.id
                 )
                 SELECT (SELECT count(*) FROM updated) AS affected,
                        EXISTS (SELECT 1 FROM current) AS present",
            )
            .bind(id)
            .bind(path)
            .bind(layout)
            .bind(chrono::Utc::now().timestamp())
            .bind(expected)
            .fetch_one(self.pool()).await?;
            let affected: i64 = row.get("affected");
            if affected == 0 && row.get::<bool, _>("present") {
                return Err(crate::content_repository::ProtectedSiteElementsChanged.into());
            }
            Ok(affected as u64)
        })
    }

    fn update_page_full_at_palette_revision(
        &self,
        id: &str,
        path: Option<&str>,
        layout: &Value,
        revision: u64,
    ) -> Result<u64> {
        self.block_on(write_page_at_palette_revision(
            self, id, path, layout, revision, None,
        ))
    }

    fn update_page_preserving_site_elements_at_palette_revision(
        &self,
        id: &str,
        path: Option<&str>,
        layout: &Value,
        expected: Option<&Value>,
        revision: u64,
    ) -> Result<u64> {
        self.block_on(write_page_at_palette_revision(
            self,
            id,
            path,
            layout,
            revision,
            Some(expected),
        ))
    }
    fn delete_page(&self, id: &str) -> Result<()> {
        self.block_on(async {
            sqlx::query("DELETE FROM pages WHERE id = $1")
                .bind(id)
                .execute(self.pool())
                .await?;
            Ok(())
        })
    }

    fn create_collection(&self, name: &str, schema: &Value) -> Result<()> {
        self.block_on(async {
            sqlx::query(
                "INSERT INTO collections (name, schema, created_at) VALUES ($1, $2, $3)
                 ON CONFLICT(name) DO UPDATE SET schema = EXCLUDED.schema",
            )
            .bind(name)
            .bind(schema)
            .bind(chrono::Utc::now().timestamp())
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn get_collection(&self, name: &str) -> Result<Option<Value>> {
        self.block_on(async {
            Ok(sqlx::query_scalar("SELECT schema FROM collections WHERE name = $1")
                .bind(name)
                .fetch_optional(self.pool())
                .await?)
        })
    }

    fn list_collections(&self) -> Result<Vec<String>> {
        self.block_on(async {
            Ok(sqlx::query_scalar(
                "SELECT name FROM collections ORDER BY name",
            )
            .fetch_all(self.pool())
            .await?)
        })
    }

    fn create_collection_item(
        &self,
        id: &str,
        collection_name: &str,
        data: &Value,
    ) -> Result<()> {
        self.block_on(async {
            let now = chrono::Utc::now().timestamp();
            sqlx::query(
                "INSERT INTO collection_items
                 (id, collection_name, data, created_at, updated_at)
                 VALUES ($1, $2, $3, $4, $4)",
            )
            .bind(id)
            .bind(collection_name)
            .bind(data)
            .bind(now)
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn get_collection_item(&self, collection_name: &str, id: &str) -> Result<Option<Value>> {
        self.block_on(async {
            Ok(sqlx::query_scalar(
                "SELECT data FROM collection_items
                 WHERE collection_name = $1 AND id = $2",
            )
            .bind(collection_name)
            .bind(id)
            .fetch_optional(self.pool())
            .await?)
        })
    }

    fn list_collection_items(&self, collection_name: &str) -> Result<Vec<(String, Value)>> {
        self.list_collection_items_paginated(collection_name, None, None)
    }

    fn list_collection_items_paginated(
        &self,
        collection_name: &str,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<Vec<(String, Value)>> {
        self.block_on(async {
            Ok(sqlx::query(
                "SELECT id, data FROM collection_items
                 WHERE collection_name = $1
                 ORDER BY created_at DESC LIMIT $2 OFFSET $3",
            )
            .bind(collection_name)
            .bind(limit.map(i64::from))
            .bind(i64::from(offset.unwrap_or(0)))
            .fetch_all(self.pool())
            .await?
            .into_iter()
            .map(|row| (row.get("id"), row.get("data")))
            .collect())
        })
    }

    fn count_collection_items(&self, collection_name: &str) -> Result<u64> {
        self.block_on(async {
            let count: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM collection_items WHERE collection_name = $1",
            )
            .bind(collection_name)
            .fetch_one(self.pool())
            .await?;
            Ok(count as u64)
        })
    }

    fn update_collection_item(
        &self,
        collection_name: &str,
        id: &str,
        data: &Value,
    ) -> Result<()> {
        self.block_on(async {
            sqlx::query(
                "UPDATE collection_items SET data = $3, updated_at = $4
                 WHERE collection_name = $1 AND id = $2",
            )
            .bind(collection_name)
            .bind(id)
            .bind(data)
            .bind(chrono::Utc::now().timestamp())
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn delete_collection_item(&self, collection_name: &str, id: &str) -> Result<()> {
        self.block_on(async {
            sqlx::query(
                "DELETE FROM collection_items WHERE collection_name = $1 AND id = $2",
            )
            .bind(collection_name)
            .bind(id)
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod integration_tests {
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
}

async fn write_page_at_palette_revision(
    database: &PostgresDatabase,
    id: &str,
    path: Option<&str>,
    layout: &Value,
    revision: u64,
    protected: Option<Option<&Value>>,
) -> Result<u64> {
    let mut transaction = database.pool().begin().await?;
    crate::postgres::check_palette_revision(&mut transaction, Some(revision)).await?;
    // Outer Some enables the editor permission guard; inner None means the
    // original document had no legacy site-elements subtree.
    if let Some(expected) = protected {
        let current: Option<Value> =
            sqlx::query_scalar("SELECT layout FROM pages WHERE id = $1 FOR UPDATE")
                .bind(id)
                .fetch_optional(&mut *transaction)
                .await?;
        let Some(current) = current else {
            return Ok(0);
        };
        if current.pointer("/localization/site_elements") != expected {
            return Err(crate::content_repository::ProtectedSiteElementsChanged.into());
        }
    }
    let affected = sqlx::query(
        "UPDATE pages SET path = COALESCE($2, path), layout = $3, updated_at = $4 WHERE id = $1",
    )
    .bind(id)
    .bind(path)
    .bind(layout)
    .bind(chrono::Utc::now().timestamp())
    .execute(&mut *transaction)
    .await?
    .rows_affected();
    transaction.commit().await?;
    Ok(affected)
}
