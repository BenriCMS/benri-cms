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
        repository
            .get_setting("cookie_consent")
            .unwrap()
            .as_deref(),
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
        .set_setting(crate::api::SITE_FOOTER_SETTING, "invalid-json")
        .unwrap();
    let palette = json!({"text": "#334455", "primary": "#abcdef", "background": "#ffffff"});
    assert!(
        repository
            .apply_site_palette(&palette, Some(&palette))
            .is_err()
    );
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
            .get_setting(crate::api::SITE_FOOTER_SETTING)
            .unwrap()
            .as_deref(),
        Some("invalid-json")
    );
    assert_eq!(
        repository
            .get_setting(crate::settings_repository::PALETTE_REVISION_SETTING)
            .unwrap(),
        None
    );

    repository
        .set_setting(
            crate::api::SITE_FOOTER_SETTING,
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
    let explicit_overrides = json!({"primary": "#abcdef"});
    repository
        .apply_site_palette(&palette, Some(&explicit_overrides))
        .unwrap();
    let saved_layout = database.get_page(&page_id).unwrap().unwrap().1;
    assert_eq!(saved_layout["title"], original_layout["title"]);
    assert_eq!(saved_layout["root"]["data"]["content"], "Original text");
    assert_ne!(saved_layout["root"]["data"]["color"], "#112233");
    for (key, color_key, preserved_key, preserved_value) in [
        (
            crate::api::SITE_FOOTER_SETTING,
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
            assert!(crate::api::valid_cookie_consent_settings(&saved));
        }
    }
    let saved_palette: Value = serde_json::from_str(
        &repository
            .get_setting(crate::api::THEME_COLOR_OVERRIDES_SETTING)
            .unwrap()
            .unwrap(),
    )
    .unwrap();
    assert_eq!(saved_palette, explicit_overrides);
    assert!(
        saved_palette.get("text").is_none(),
        "resolved defaults must remain inherited"
    );
    assert_eq!(
        repository
            .get_setting(crate::settings_repository::PALETTE_REVISION_SETTING)
            .unwrap()
            .as_deref(),
        Some("1")
    );

    // CSS palette colors are normalized before committing consent settings.
    for color in ["red", "rgb(10, 20, 30)", "rgba(10, 20, 30, 0.5)", "hsl(120, 50%, 50%)"] {
        let mut css_palette = palette.clone();
        css_palette["text"] = json!(color);
        repository.apply_site_palette(&css_palette, Some(&css_palette)).unwrap();
        let mut consent: serde_json::Value = serde_json::from_str(
            &repository.get_setting(crate::api::COOKIE_CONSENT_SETTING).unwrap().unwrap()
        ).unwrap();
        consent["title"] = json!("An unrelated banner edit");
        assert!(crate::api::valid_cookie_consent_settings(&consent));
    }
    let revision_before_reset = repository.palette_revision().unwrap();
    // Other invalid consent fields still roll the complete transaction back.
    let valid_consent = repository.get_setting(crate::api::COOKIE_CONSENT_SETTING).unwrap().unwrap();
    let mut invalid_consent: serde_json::Value = serde_json::from_str(&valid_consent).unwrap();
    invalid_consent["title"] = json!(false);
    repository.set_setting(crate::api::COOKIE_CONSENT_SETTING, &invalid_consent.to_string()).unwrap();
    let settings_before = repository.list_settings().unwrap();
    let layout_before = database.get_page(&page_id).unwrap().unwrap().1;
    for overrides in [Some(&palette), None] {
        let error = repository.apply_site_palette(&palette, overrides).unwrap_err();
        assert!(error.is::<InvalidConsentPalette>(), "{error:#}");
        assert_eq!(repository.list_settings().unwrap(), settings_before);
        assert_eq!(database.get_page(&page_id).unwrap().unwrap().1, layout_before);
    }
    repository.set_setting(crate::api::COOKIE_CONSENT_SETTING, &valid_consent).unwrap();
    let reset_palette = json!({"text": "#556677", "primary": "#aabbcc", "background": "#ffffff"});
    repository.apply_site_palette(&reset_palette, None).unwrap();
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
    assert_eq!(
        repository
            .get_setting(crate::settings_repository::PALETTE_REVISION_SETTING)
            .unwrap()
            .as_deref(),
        Some((revision_before_reset + 1).to_string().as_str())
    );
    repository
        .delete_setting(crate::api::COOKIE_CONSENT_SETTING)
        .unwrap();
    let css_palette =
        json!({"text": "rgb(10, 20, 30)", "primary": "#aabbcc", "background": "#ffffff"});
    repository
        .apply_site_palette(&css_palette, Some(&css_palette))
        .unwrap();
    assert_eq!(
        database.get_page(&page_id).unwrap().unwrap().1["root"]["data"]["color"],
        "rgb(10, 20, 30)"
    );
    database.delete_page(&page_id).unwrap();
}
