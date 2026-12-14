use crate::{
    content_repository::{ContentRepository, ProtectedSiteElementsChanged},
    postgres::PostgresDatabase,
    settings_repository::{PALETTE_REVISION_SETTING, PaletteChanged, SettingsRepository},
};
use serde_json::{Value, json};

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL; creates and drops its own isolated schema"]
async fn postgres_content_contract_palette_draft_revision() {
    let url = std::env::var("CMS_TEST_POSTGRES_URL").expect("CMS_TEST_POSTGRES_URL");
    let admin = PostgresDatabase::connect(&url).await.unwrap();
    let schema = format!("palette_drafts_{}", uuid::Uuid::new_v4().simple());
    sqlx::query(&format!("CREATE SCHEMA {schema}"))
        .execute(admin.pool())
        .await
        .unwrap();
    let mut isolated = url::Url::parse(&url).unwrap();
    isolated
        .query_pairs_mut()
        .append_pair("options[search_path]", &schema)
        .append_pair("application_name", &schema);
    let database = PostgresDatabase::connect(isolated.as_str()).await.unwrap();
    let result: anyhow::Result<()> = async {
        database.migrate().await?;
        let saved = json!({"title":"Original", "root":{"type":"block", "id":"text", "plugin":"text-block", "data":{"color":"#111111", "content":"Authored words"}}});
        database.create_page("page", "/page", &saved)?;
        SettingsRepository::set_setting(&database, "site_navigation", r##"{"menu_item_color":"#111111","logo_text":"Authored logo"}"##)?;
        SettingsRepository::set_setting(&database, "site_footer_block", r##"{"text_color":"#111111","copyright":"Authored footer"}"##)?;
        assert_eq!(database.palette_revision()?, 0);
        assert_eq!(database.update_page_full_at_palette_revision("page", None, &saved, 0)?, 1);
        let stale_navigation = SettingsRepository::get_setting(&database, "site_navigation")?.unwrap();
        let stale_footer = SettingsRepository::get_setting(&database, "site_footer_block")?.unwrap();
        let palette = json!({"text":"#334455","primary":"#abcdef","background":"#ffffff"});
        database.apply_site_palette(&palette, Some(&json!({"primary":"#abcdef"})))?;
        assert_eq!(database.palette_revision()?, 1);
        let recolored = database.get_page("page")?.unwrap().1;
        assert_ne!(recolored, saved);
        let current_navigation = SettingsRepository::get_setting(&database, "site_navigation")?.unwrap();
        let current_footer = SettingsRepository::get_setting(&database, "site_footer_block")?.unwrap();
        assert!(database.update_page_full_at_palette_revision("page", Some("/stale"), &saved, 0).unwrap_err().is::<PaletteChanged>());
        assert!(database.update_page_preserving_site_elements_at_palette_revision("page", None, &saved, None, 0).unwrap_err().is::<PaletteChanged>());
        assert!(database.save_site_elements(&[("site_navigation".into(), stale_navigation), ("site_footer_block".into(), stale_footer)], false, 0).unwrap_err().is::<PaletteChanged>());
        assert_eq!(database.get_page("page")?, Some(("/page".into(), recolored.clone())));
        assert_eq!(SettingsRepository::get_setting(&database, "site_navigation")?.as_deref(), Some(current_navigation.as_str()));
        assert_eq!(SettingsRepository::get_setting(&database, "site_footer_block")?.as_deref(), Some(current_footer.as_str()));

        let mut fresh = recolored.clone(); fresh["title"] = json!("Edited after reload");
        assert_eq!(database.update_page_full_at_palette_revision("page", None, &fresh, 1)?, 1);
        assert_eq!(database.update_page_preserving_site_elements_at_palette_revision("page", None, &fresh, None, 1)?, 1);
        database.save_site_elements(&[("site_navigation".into(), current_navigation.clone())], false, 1)?;
        // Missing-only initialization never restores an old document over an authored one.
        database.save_site_elements(&[("site_navigation".into(), "{}".into())], true, 0)?;
        assert_eq!(SettingsRepository::get_setting(&database, "site_navigation")?.as_deref(), Some(current_navigation.as_str()));
        let mut protected = fresh.clone(); protected["localization"] = json!({"site_elements":{"navigation":{"logo_text":"Protected"}}});
        database.update_page_full_at_palette_revision("page", None, &protected, 1)?;
        assert!(database.update_page_preserving_site_elements_at_palette_revision("page", None, &fresh, None, 1).unwrap_err().is::<ProtectedSiteElementsChanged>());
        database.update_page_preserving_site_elements_at_palette_revision("page", None, &protected, protected.pointer("/localization/site_elements"), 1)?;

        database.apply_site_palette(&json!({"text":"#556677","primary":"#aabbcc","background":"#ffffff"}), None)?;
        assert_eq!(database.palette_revision()?, 2);
        assert!(database.update_page_full_at_palette_revision("page", None, &fresh, 1).unwrap_err().is::<PaletteChanged>());
        // A writer that starts while a palette transaction holds its lock must
        // check the revision after acquiring that lock, not before waiting.
        let mut transaction = database.pool().begin().await?;
        crate::postgres::check_palette_revision(&mut transaction, None).await?;
        let writer_database = database.clone();
        let writer = tokio::task::spawn_blocking(move || {
            writer_database.update_page_full_at_palette_revision("page", None, &fresh, 2)
        });
        tokio::time::timeout(std::time::Duration::from_secs(5), async {
            loop {
                let blocked: bool = sqlx::query_scalar(
                    "SELECT EXISTS (SELECT 1 FROM pg_locks AS locks
                     JOIN pg_stat_activity AS activity ON activity.pid = locks.pid
                     WHERE locks.locktype = 'advisory' AND NOT locks.granted
                       AND locks.classid::bigint = $1 AND locks.objid::bigint = $2
                       AND activity.application_name = $3)",
                )
                .bind(i64::from(crate::settings_repository::PALETTE_LOCK_KEY1))
                .bind(i64::from(crate::settings_repository::PALETTE_LOCK_KEY2))
                .bind(&schema)
                .fetch_one(admin.pool()).await?;
                if blocked { break Ok::<(), anyhow::Error>(()); }
                tokio::time::sleep(std::time::Duration::from_millis(10)).await;
            }
        }).await??;
        sqlx::query("UPDATE settings SET value = '3' WHERE key = $1").bind(PALETTE_REVISION_SETTING).execute(&mut *transaction).await?;
        transaction.commit().await?;
        assert!(writer.await?.unwrap_err().is::<PaletteChanged>());
        assert_eq!(database.palette_revision()?, 3);
        assert_eq!(database.update_page_full_at_palette_revision("missing", None, &Value::Null, 3)?, 0);
        Ok(())
    }.await;
    database.pool().close().await;
    let cleanup = sqlx::query(&format!("DROP SCHEMA {schema} CASCADE"))
        .execute(admin.pool())
        .await;
    admin.pool().close().await;
    cleanup.unwrap();
    result.unwrap();
}
