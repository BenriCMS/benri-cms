use anyhow::Result;
use serde_json::Value;

use crate::{postgres::PostgresDatabase, settings_repository::SettingsRepository};

impl SettingsRepository for PostgresDatabase {
    fn apply_site_palette(&self, colors: &Value, reset: bool) -> Result<()> {
        self.block_on(async {
            let mut transaction = self.pool().begin().await?;
            // Serialize complete palette applications, including an installation
            // which has not saved its first palette setting yet.
            sqlx::query("SELECT pg_advisory_xact_lock(1650814578, 1885432948)")
                .execute(&mut *transaction)
                .await?;
            let now = chrono::Utc::now().timestamp();
            let palette_revision = uuid::Uuid::new_v4().to_string();
            let pages: Vec<(String, Value)> =
                sqlx::query_as("SELECT id, layout FROM pages ORDER BY id FOR UPDATE")
                    .fetch_all(&mut *transaction)
                    .await?;
            for (id, mut layout) in pages {
                let original = layout.clone();
                crate::site_palette::apply_layout(&mut layout, colors);
                layout
                    .as_object_mut()
                    .ok_or_else(|| anyhow::anyhow!("Page layout must be an object"))?
                    .insert(
                        "_site_palette_revision".into(),
                        Value::String(palette_revision.clone()),
                    );
                if layout != original {
                    sqlx::query("UPDATE pages SET layout = $2, updated_at = $3 WHERE id = $1")
                        .bind(id)
                        .bind(layout)
                        .bind(now)
                        .execute(&mut *transaction)
                        .await?;
                }
            }
            let keys = [
                "site_navigation",
                "site_footer_block",
                crate::api::COOKIE_CONSENT_SETTING,
            ];
            let settings: Vec<(String, String)> = sqlx::query_as(
                "SELECT key, value FROM settings WHERE key = ANY($1) ORDER BY key FOR UPDATE",
            )
            .bind(&keys[..])
            .fetch_all(&mut *transaction)
            .await?;
            for (key, raw) in settings {
                let mut data: Value = serde_json::from_str(&raw)?;
                let original = data.clone();
                let plugin = match key.as_str() {
                    "site_navigation" => "nav-bar",
                    "site_footer_block" => "footer",
                    _ => "cookie-consent",
                };
                crate::site_palette::apply_component(&mut data, colors, plugin);
                if plugin != "cookie-consent" {
                    data.as_object_mut()
                        .ok_or_else(|| anyhow::anyhow!("Shared site element must be an object"))?
                        .insert(
                            "_site_palette_revision".into(),
                            Value::String(palette_revision.clone()),
                        );
                }
                if data != original {
                    // Reject stale consent-editor saves after a color update,
                    // without changing consent_version or visitor preferences.
                    if plugin == "cookie-consent" {
                        let revision = data.get("revision").and_then(Value::as_u64).unwrap_or(0);
                        data["revision"] = Value::from(revision.saturating_add(1));
                    }
                    sqlx::query("UPDATE settings SET value = $2, updated_at = $3 WHERE key = $1")
                        .bind(key)
                        .bind(serde_json::to_string(&data)?)
                        .bind(now)
                        .execute(&mut *transaction)
                        .await?;
                }
            }
            if reset {
                sqlx::query("DELETE FROM settings WHERE key = $1")
                    .bind(crate::api::THEME_COLOR_OVERRIDES_SETTING)
                    .execute(&mut *transaction)
                    .await?;
            } else {
                sqlx::query(
                    "INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
                     ON CONFLICT (key) DO UPDATE
                     SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at",
                )
                .bind(crate::api::THEME_COLOR_OVERRIDES_SETTING)
                .bind(serde_json::to_string(colors)?)
                .bind(now)
                .execute(&mut *transaction)
                .await?;
            }
            transaction.commit().await?;
            Ok(())
        })
    }

    fn get_setting(&self, key: &str) -> Result<Option<String>> {
        self.block_on(async {
            sqlx::query_scalar("SELECT value FROM settings WHERE key = $1")
                .bind(key)
                .fetch_optional(self.pool())
                .await
                .map_err(Into::into)
        })
    }

    fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        let now = chrono::Utc::now().timestamp();
        self.block_on(async {
            sqlx::query(
                "INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
                 ON CONFLICT (key) DO UPDATE
                 SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at",
            )
            .bind(key)
            .bind(value)
            .bind(now)
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn compare_and_set_setting(
        &self,
        key: &str,
        expected_value: Option<&str>,
        value: &str,
    ) -> Result<bool> {
        let now = chrono::Utc::now().timestamp();
        self.block_on(async {
            let result = match expected_value {
                Some(expected_value) => {
                    sqlx::query(
                        "UPDATE settings
                         SET value = $3, updated_at = $4
                         WHERE key = $1 AND value = $2",
                    )
                    .bind(key)
                    .bind(expected_value)
                    .bind(value)
                    .bind(now)
                    .execute(self.pool())
                    .await?
                }
                None => {
                    sqlx::query(
                        "INSERT INTO settings (key, value, updated_at)
                         VALUES ($1, $2, $3)
                         ON CONFLICT (key) DO NOTHING",
                    )
                    .bind(key)
                    .bind(value)
                    .bind(now)
                    .execute(self.pool())
                    .await?
                }
            };
            Ok(result.rows_affected() == 1)
        })
    }

    fn delete_setting(&self, key: &str) -> Result<()> {
        self.block_on(async {
            sqlx::query("DELETE FROM settings WHERE key = $1")
                .bind(key)
                .execute(self.pool())
                .await?;
            Ok(())
        })
    }

    fn list_settings(&self) -> Result<Vec<(String, String)>> {
        self.block_on(async {
            sqlx::query_as("SELECT key, value FROM settings ORDER BY key")
                .fetch_all(self.pool())
                .await
                .map_err(Into::into)
        })
    }
}

#[cfg(test)]
mod integration_tests {
    use super::*;

    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "requires CMS_TEST_POSTGRES_URL pointing to an isolated PostgreSQL database"]
    async fn postgres_settings_contract() {
        let url = std::env::var("CMS_TEST_POSTGRES_URL").expect("CMS_TEST_POSTGRES_URL");
        let database = PostgresDatabase::connect(&url).await.expect("connect");
        database.migrate().await.expect("migrate");
        sqlx::query("DELETE FROM settings")
            .execute(database.pool())
            .await
            .expect("clear settings");

        let repository: &dyn SettingsRepository = &database;
        repository.set_setting("active_theme", "default").unwrap();
        assert_eq!(
            repository.get_setting("active_theme").unwrap().as_deref(),
            Some("default")
        );
        assert_eq!(
            repository.list_settings().unwrap(),
            vec![("active_theme".to_string(), "default".to_string())]
        );
        assert!(repository
            .compare_and_set_setting("cookie_consent", None, r#"{"revision":1}"#)
            .unwrap());
        assert!(!repository
            .compare_and_set_setting("cookie_consent", None, r#"{"revision":2}"#)
            .unwrap());
        assert!(!repository
            .compare_and_set_setting(
                "cookie_consent",
                Some(r#"{"revision":0}"#),
                r#"{"revision":2}"#
            )
            .unwrap());
        assert!(repository
            .compare_and_set_setting(
                "cookie_consent",
                Some(r#"{"revision":1}"#),
                r#"{"revision":2}"#
            )
            .unwrap());
        assert_eq!(
            repository.get_setting("cookie_consent").unwrap().as_deref(),
            Some(r#"{"revision":2}"#)
        );
        repository.delete_setting("active_theme").unwrap();
        assert_eq!(repository.get_setting("active_theme").unwrap(), None);

        // A palette application changes content and settings together. An
        // invalid shared-element document must roll back already updated pages.
        use crate::content_repository::ContentRepository;
        use serde_json::json;
        let page_id = format!("palette-{}", uuid::Uuid::new_v4());
        let page_path = format!("/{page_id}");
        let original_layout = json!({
            "title": "Preserve authored content",
            "root": {
                "type": "block", "id": "palette-text", "plugin": "text-block",
                "data": {"content": "Original text", "color": "#112233"}
            }
        });
        database
            .create_page(&page_id, &page_path, &original_layout)
            .unwrap();
        repository
            .set_setting("site_footer_block", "invalid-json")
            .unwrap();
        let palette = json!({"text": "#334455", "primary": "#abcdef", "background": "#ffffff"});
        assert!(repository.apply_site_palette(&palette, false).is_err());
        assert_eq!(
            database.get_page(&page_id).unwrap().unwrap().1,
            original_layout
        );
        assert_eq!(
            repository
                .get_setting(crate::api::THEME_COLOR_OVERRIDES_SETTING)
                .unwrap(),
            None
        );
        assert_eq!(
            repository
                .get_setting("site_footer_block")
                .unwrap()
                .as_deref(),
            Some("invalid-json")
        );

        repository
            .set_setting(
                "site_footer_block",
                r##"{"text_color":"#112233","copyright":"Original footer"}"##,
            )
            .unwrap();
        repository
            .set_setting(
                "site_navigation",
                r##"{"menu_item_color":"#112233","logo_text":"Original logo"}"##,
            )
            .unwrap();
        repository
            .set_setting(
                crate::api::COOKIE_CONSENT_SETTING,
                r##"{"text_color":"#112233","revision":4,"consent_version":2}"##,
            )
            .unwrap();
        repository.apply_site_palette(&palette, false).unwrap();
        let saved_layout = database.get_page(&page_id).unwrap().unwrap().1;
        assert_eq!(saved_layout["title"], original_layout["title"]);
        assert_eq!(saved_layout["root"]["data"]["content"], "Original text");
        assert_ne!(saved_layout["root"]["data"]["color"], "#112233");
        for (key, color_key, preserved_key, preserved_value) in [
            (
                "site_footer_block",
                "text_color",
                "copyright",
                json!("Original footer"),
            ),
            (
                "site_navigation",
                "menu_item_color",
                "logo_text",
                json!("Original logo"),
            ),
            (
                crate::api::COOKIE_CONSENT_SETTING,
                "text_color",
                "consent_version",
                json!(2),
            ),
        ] {
            let saved: Value =
                serde_json::from_str(&repository.get_setting(key).unwrap().unwrap()).unwrap();
            assert_ne!(saved[color_key], "#112233");
            assert_eq!(saved[preserved_key], preserved_value);
            if key == crate::api::COOKIE_CONSENT_SETTING {
                assert_eq!(saved["revision"], 5);
            }
        }
        // A browser holding its pre-palette layout must not undo the palette,
        // even when its only intended edit is text. Both writer roles conflict.
        let mut stale_layout = original_layout.clone();
        stale_layout["title"] = json!("A text-only draft edit");
        assert!(
            database
                .update_page_full(&page_id, None, &stale_layout)
                .unwrap_err()
                .is::<crate::settings_repository::StaleSitePalette>()
        );
        assert!(
            database
                .update_page_preserving_site_elements(&page_id, None, &stale_layout, None)
                .unwrap_err()
                .is::<crate::settings_repository::StaleSitePalette>()
        );
        assert_eq!(
            database.get_page(&page_id).unwrap().unwrap().1,
            saved_layout
        );
        for (key, stale_data) in [
            (
                "site_navigation",
                json!({"menu_item_color":"#112233", "logo_text":"A text-only nav edit"}),
            ),
            (
                "site_footer_block",
                json!({"text_color":"#112233", "copyright":"A text-only footer edit"}),
            ),
        ] {
            let saved = repository.get_setting(key).unwrap();
            assert!(
                crate::api::save_site_element(repository, key, &stale_data, false)
                    .unwrap_err()
                    .is::<crate::settings_repository::StaleSitePalette>()
            );
            assert_eq!(repository.get_setting(key).unwrap(), saved);
        }
        // Reloaded drafts retain the opaque marker and may choose custom colors.
        let mut custom_layout = saved_layout.clone();
        custom_layout["root"]["data"]["color"] = json!("#fedcba");
        assert_eq!(
            database
                .update_page_full(&page_id, None, &custom_layout)
                .unwrap(),
            1
        );
        custom_layout["title"] = json!("A reloaded editor save");
        assert_eq!(
            database
                .update_page_preserving_site_elements(&page_id, None, &custom_layout, None)
                .unwrap(),
            1
        );
        let mut fresh_navigation: Value =
            serde_json::from_str(&repository.get_setting("site_navigation").unwrap().unwrap())
                .unwrap();
        fresh_navigation["menu_item_color"] = json!("#fedcba");
        crate::api::save_site_element(repository, "site_navigation", &fresh_navigation, false)
            .unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(
                &repository.get_setting("site_navigation").unwrap().unwrap()
            )
            .unwrap()["menu_item_color"],
            "#fedcba"
        );
        let saved_palette: Value = serde_json::from_str(
            &repository
                .get_setting(crate::api::THEME_COLOR_OVERRIDES_SETTING)
                .unwrap()
                .unwrap(),
        )
        .unwrap();
        assert_eq!(saved_palette, palette);
        let reset_palette =
            json!({"text": "#556677", "primary": "#aabbcc", "background": "#ffffff"});
        repository.apply_site_palette(&reset_palette, true).unwrap();
        assert_eq!(
            repository
                .get_setting(crate::api::THEME_COLOR_OVERRIDES_SETTING)
                .unwrap(),
            None
        );
        assert_ne!(
            database.get_page(&page_id).unwrap().unwrap().1["root"]["data"]["color"],
            saved_layout["root"]["data"]["color"]
        );
        let reset_layout = database.get_page(&page_id).unwrap().unwrap().1;
        assert_ne!(
            reset_layout["_site_palette_revision"],
            saved_layout["_site_palette_revision"]
        );
        assert!(
            database
                .update_page_full(&page_id, None, &custom_layout)
                .unwrap_err()
                .is::<crate::settings_repository::StaleSitePalette>()
        );
        let reset_footer: Value = serde_json::from_str(
            &repository
                .get_setting("site_footer_block")
                .unwrap()
                .unwrap(),
        )
        .unwrap();
        assert_eq!(reset_footer["text_color"], reset_palette["text"]);
        assert!(
            crate::api::save_site_element(repository, "site_navigation", &fresh_navigation, false)
                .unwrap_err()
                .is::<crate::settings_repository::StaleSitePalette>()
        );
        database.delete_page(&page_id).unwrap();
    }
}
