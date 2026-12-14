use super::*;
use crate::{builtin_tests::Fixture, settings_repository::SettingsRepository, test_support};
use axum::body::to_bytes;
use std::sync::Arc;

async fn text(response: Response) -> String {
    String::from_utf8(
        to_bytes(response.into_body(), 1024 * 1024 * 10)
            .await
            .unwrap()
            .to_vec(),
    )
    .unwrap()
}

#[tokio::test]
async fn theme_catalog_activation_and_templates_follow_the_active_theme() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = test_support::state(&fixture);
    let catalog = list_themes(State(state.clone())).await.unwrap().0;
    assert!(
        catalog["themes"]
            .as_array()
            .unwrap()
            .iter()
            .any(|t| t["id"] == "default")
    );
    assert_eq!(catalog["active_theme_id"], "default");
    assert_eq!(
        get_theme(State(state.clone()), Path("default".into()))
            .await
            .unwrap()
            .0["is_active"],
        true
    );
    assert_eq!(
        get_theme(State(state.clone()), Path("absent".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        set_active_theme(State(state.clone()), Path("absent".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
    let active = set_active_theme(State(state.clone()), Path("dark-theme".into()))
        .await
        .unwrap()
        .0;
    assert_eq!(active["active_theme_id"], "dark-theme");
    assert_eq!(
        fixture
            .settings
            .get_setting("active_theme")
            .unwrap()
            .as_deref(),
        Some("dark-theme")
    );
    let _ = set_active_theme(State(state.clone()), Path("default".into()))
        .await
        .unwrap();
    let templates = list_templates(State(state.clone())).await.unwrap().0;
    let template = templates["templates"].as_array().unwrap().first().unwrap();
    let id = template["id"].as_str().unwrap();
    let implicit = get_template(State(state.clone()), Path(id.into()))
        .await
        .unwrap()
        .0;
    let explicit = get_theme_template(State(state.clone()), Path(("default".into(), id.into())))
        .await
        .unwrap()
        .0;
    assert_eq!(implicit, explicit);
    assert_eq!(implicit["id"], id);
    assert!(implicit["layout"].is_object());
    assert_eq!(
        get_template(State(state.clone()), Path("absent".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        get_theme_template(State(state), Path(("absent".into(), id.into())))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn theme_css_and_configuration_reflect_saved_overrides_and_cached_responses() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = test_support::state(&fixture);
    fixture
        .settings
        .set_setting(THEME_COLOR_OVERRIDES_SETTING, r##"{"primary":"#123abc"}"##)
        .unwrap();
    fixture
        .settings
        .set_setting(THEME_SITE_FONT_SETTING, r#""inter""#)
        .unwrap();
    fixture
        .settings
        .set_setting(
            SITE_DATE_DISPLAY_SETTING,
            r#"{"format":"year-month-day","show_time":true}"#,
        )
        .unwrap();
    let config = get_theme_config(State(state.clone())).await.unwrap().0;
    assert_eq!(config["colors"]["primary"], "#123abc");
    assert_ne!(config["theme_source_colors"]["primary"], "#123abc");
    assert_eq!(config["site_font"], "inter");
    assert_eq!(
        config["date_display"],
        json!({"format":"year-month-day","show_time":true})
    );
    let first = get_active_theme_css(State(state.clone())).await.unwrap();
    assert_eq!(first.headers()[header::CONTENT_TYPE], "text/css");
    assert_eq!(first.headers()[header::CACHE_CONTROL], "private, no-store");
    let first = text(first).await;
    assert!(first.contains("#123abc"));
    assert!(first.contains("Inter"));
    assert_eq!(
        first,
        text(get_active_theme_css(State(state.clone())).await.unwrap()).await
    );
    let page = get_page_plugin_css(State(state.clone())).await.unwrap();
    assert_eq!(page.headers()[header::CACHE_CONTROL], "private, no-store");
    let page = text(page).await;
    assert!(page.contains(".ql-font-arial"));
    assert!(page.contains("#123abc"));
    assert_eq!(
        page,
        text(get_page_plugin_css(State(state.clone())).await.unwrap()).await
    );
    let named = get_theme_css(State(state.clone()), Path("default".into()))
        .await
        .unwrap();
    assert_eq!(
        named.headers()[header::CACHE_CONTROL],
        "public, max-age=3600"
    );
    let named = text(named).await;
    assert!(!named.is_empty());
    assert_eq!(
        named,
        text(
            get_theme_css(State(state.clone()), Path("default".into()))
                .await
                .unwrap()
        )
        .await
    );
    assert_eq!(
        get_theme_css(State(state), Path("absent".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn missing_active_theme_returns_empty_styles_and_default_configuration() {
    let fixture = Fixture::new(json!({})).await;
    let (mut state, _) = test_support::state(&fixture);
    state.theme_registry =
        Arc::new(crate::theme::ThemeRegistry::new(fixture.directory.join("empty-themes")).unwrap());
    let config = get_theme_config(State(state.clone())).await.unwrap().0;
    assert!(config["id"].is_null());
    assert_eq!(config["colors"], json!({}));
    assert_eq!(config["date_display"]["format"], "day-month-year");
    assert!(
        text(get_active_theme_css(State(state.clone())).await.unwrap())
            .await
            .is_empty()
    );
    assert!(
        text(get_page_plugin_css(State(state.clone())).await.unwrap())
            .await
            .is_empty()
    );
    assert_eq!(
        list_templates(State(state)).await.unwrap().0["templates"],
        json!([])
    );
}

#[tokio::test]
async fn theme_assets_preserve_bytes_and_mime_types_and_reject_escape_paths() {
    let fixture = Fixture::new(json!({})).await;
    let (mut state, _) = test_support::state(&fixture);
    let directory = fixture.directory.join("asset-themes");
    tokio::fs::create_dir_all(&directory).await.unwrap();
    state.theme_registry = Arc::new(crate::theme::ThemeRegistry::new(&directory).unwrap());
    for (extension, mime) in [
        ("js", "application/javascript; charset=utf-8"),
        ("json", "application/json; charset=utf-8"),
        ("png", "image/png"),
        ("jpg", "image/jpeg"),
        ("jpeg", "image/jpeg"),
        ("gif", "image/gif"),
        ("svg", "image/svg+xml"),
        ("ico", "image/x-icon"),
        ("woff", "font/woff"),
        ("woff2", "font/woff2"),
        ("ttf", "font/ttf"),
        ("otf", "font/otf"),
        ("eot", "application/vnd.ms-fontobject"),
        ("bin", "application/octet-stream"),
    ] {
        let filename = format!("asset.{extension}");
        tokio::fs::write(directory.join(&filename), b"fixture bytes")
            .await
            .unwrap();
        let response = serve_theme_asset(State(state.clone()), Path(filename))
            .await
            .unwrap();
        assert_eq!(response.headers()[header::CONTENT_TYPE], mime);
        assert_eq!(
            &to_bytes(response.into_body(), 1024).await.unwrap()[..],
            b"fixture bytes"
        );
    }
    assert_eq!(
        serve_theme_asset(State(state.clone()), Path("absent.png".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        serve_theme_asset(State(state.clone()), Path(".".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
    tokio::fs::write(fixture.directory.join("outside.txt"), b"outside")
        .await
        .unwrap();
    assert_eq!(
        serve_theme_asset(State(state.clone()), Path("../outside.txt".into()))
            .await
            .unwrap_err(),
        StatusCode::FORBIDDEN
    );
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(
            fixture.directory.join("outside.txt"),
            directory.join("link.txt"),
        )
        .unwrap();
        assert_eq!(
            serve_theme_asset(State(state), Path("link.txt".into()))
                .await
                .unwrap_err(),
            StatusCode::FORBIDDEN
        );
    }
}

#[tokio::test]
async fn theme_css_assets_are_minified_cached_and_reject_invalid_utf8() {
    let fixture = Fixture::new(json!({})).await;
    let (mut state, _) = test_support::state(&fixture);
    let directory = fixture.directory.join("styles");
    tokio::fs::create_dir_all(&directory).await.unwrap();
    state.theme_registry = Arc::new(crate::theme::ThemeRegistry::new(&directory).unwrap());
    tokio::fs::write(
        directory.join("style.css"),
        "/* comment */\n.test { color: red; margin: 0px; }\n",
    )
    .await
    .unwrap();
    let response = serve_theme_asset(State(state.clone()), Path("style.css".into()))
        .await
        .unwrap();
    assert_eq!(
        response.headers()[header::CONTENT_TYPE],
        "text/css; charset=utf-8"
    );
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "public, max-age=31536000"
    );
    let css = text(response).await;
    assert!(css.contains(".test"));
    assert!(!css.contains("comment"));
    assert_eq!(
        css,
        text(
            serve_theme_asset(State(state.clone()), Path("style.css".into()))
                .await
                .unwrap()
        )
        .await
    );
    tokio::fs::write(directory.join("invalid.css"), [0xff, 0xff])
        .await
        .unwrap();
    assert_eq!(
        serve_theme_asset(State(state), Path("invalid.css".into()))
            .await
            .unwrap_err(),
        StatusCode::INTERNAL_SERVER_ERROR
    );
}

#[tokio::test]
async fn previews_render_saved_content_and_report_missing_or_malformed_input() {
    let fixture=Fixture::new(json!({"title":"Saved preview", "root":{"type":"container","id":"root","flex":{},"children":[{"type":"block","id":"body","plugin":"raw-html","data":{"html":"<p>Preview body</p>"}}]}})).await;
    let (state, _) = test_support::state(&fixture);
    assert!(
        preview_page(State(state.clone()), Path("fixture".into()))
            .await
            .unwrap()
            .0
            .contains("Preview body")
    );
    assert_eq!(
        preview_page(State(state.clone()), Path("absent".into()))
            .await
            .unwrap_err(),
        StatusCode::INTERNAL_SERVER_ERROR
    );
    assert_eq!(
        render_block(State(state.clone()), Json(json!({})))
            .await
            .unwrap_err(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        render_block(State(state.clone()), Json(json!({"block":{}})))
            .await
            .unwrap_err(),
        StatusCode::INTERNAL_SERVER_ERROR
    );
    let html=render_block(State(state.clone()),Json(json!({"block":{"id":"preview","plugin":"raw-html","data":{"html":"<p>Unsaved</p>"}},"context":{"block_id":"preview"}}))).await.unwrap().0;
    assert!(html.contains("Unsaved"));
    assert_eq!(
        preview_page_seo(State(state.clone()), Path("fixture".into()))
            .await
            .unwrap_err(),
        StatusCode::CONFLICT
    );
    fixture
        .settings
        .set_setting(INSTALLED_OPTIONAL_PLUGINS_SETTING, r#"["seo"]"#)
        .unwrap();
    let preview = preview_page_seo(State(state.clone()), Path("fixture".into()))
        .await
        .unwrap()
        .0;
    assert_eq!(preview["path"], "/builtin-fixture");
    assert!(
        preview["head_html"]
            .as_str()
            .unwrap()
            .contains("Saved preview")
    );
    assert_eq!(
        preview_page_seo(State(state), Path("absent".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
}

#[tokio::test]
async fn optional_plugin_lifecycle_preserves_settings_and_tracks_versions_and_artifact_failures() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = test_support::state(&fixture);
    let id = "coverage-optional";
    let directory = fixture.directory.join(id);
    tokio::fs::create_dir_all(&directory).await.unwrap();
    let manifest = |version: &str| json!({"id":id,"name":"Optional fixture","version":version,"wasm":"plugin.wasm","metadata":{"optional":true},"schema":{"type":"object","properties":{}},"ui_config":{}});
    tokio::fs::write(directory.join("plugin.json"), manifest("1.0.0").to_string())
        .await
        .unwrap();
    assert_eq!(
        install_plugin(State(state.clone()), Path(id.into()))
            .await
            .unwrap_err(),
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(
        enable_plugin(State(state.clone()), Path(id.into()))
            .await
            .unwrap_err(),
        StatusCode::CONFLICT
    );
    assert_eq!(
        disable_plugin(State(state.clone()), Path(id.into()))
            .await
            .unwrap_err(),
        StatusCode::CONFLICT
    );
    assert_eq!(
        update_plugin(State(state.clone()), Path(id.into()))
            .await
            .unwrap_err(),
        StatusCode::CONFLICT
    );
    tokio::fs::write(directory.join("plugin.wasm"), b"\0asm\x0d\0\x01\0")
        .await
        .unwrap();
    let catalog = list_plugins(State(state.clone())).await.unwrap().0;
    let available = catalog
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == id)
        .unwrap();
    assert_eq!(available["status"], "available");
    assert_eq!(available["installed"], false);
    assert_eq!(
        get_plugin(State(state.clone()), Path(id.into()))
            .await
            .unwrap()
            .0["metadata"]["optional"],
        true
    );
    let installed = install_plugin(State(state.clone()), Path(id.into()))
        .await
        .unwrap()
        .0;
    assert_eq!(installed["installed_version"], "1.0.0");
    assert_eq!(installed["enabled"], true);
    let _ = install_plugin(State(state.clone()), Path(id.into()))
        .await
        .unwrap();
    assert_eq!(installed_optional_plugins(&state), vec![id.to_string()]);
    let _ = disable_plugin(State(state.clone()), Path(id.into()))
        .await
        .unwrap();
    let _ = disable_plugin(State(state.clone()), Path(id.into()))
        .await
        .unwrap();
    assert_eq!(disabled_optional_plugins(&state), vec![id.to_string()]);
    let catalog = list_plugins(State(state.clone())).await.unwrap().0;
    assert_eq!(
        catalog
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["id"] == id)
            .unwrap()["status"],
        "disabled"
    );
    let _ = enable_plugin(State(state.clone()), Path(id.into()))
        .await
        .unwrap();
    assert!(disabled_optional_plugins(&state).is_empty());
    tokio::fs::write(directory.join("plugin.json"), manifest("2.0.0").to_string())
        .await
        .unwrap();
    let catalog = list_plugins(State(state.clone())).await.unwrap().0;
    assert_eq!(
        catalog
            .as_array()
            .unwrap()
            .iter()
            .find(|p| p["id"] == id)
            .unwrap()["update_available"],
        true
    );
    let update = update_plugin(State(state.clone()), Path(id.into()))
        .await
        .unwrap()
        .0;
    assert_eq!(update["installed_version"], "2.0.0");
    assert_eq!(update["update_available"], false);
    tokio::fs::remove_file(directory.join("plugin.wasm"))
        .await
        .unwrap();
    let catalog = list_plugins(State(state.clone())).await.unwrap().0;
    let missing = catalog
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["id"] == id)
        .unwrap();
    assert_eq!(missing["status"], "error");
    assert_eq!(missing["enabled"], false);
    assert!(missing["error"].is_string());
    assert_eq!(
        update_plugin(State(state.clone()), Path(id.into()))
            .await
            .unwrap_err(),
        StatusCode::UNPROCESSABLE_ENTITY
    );
    fixture
        .settings
        .set_setting("plugin.coverage-optional.settings", r#"{"kept":true}"#)
        .unwrap();
    let uninstalled = uninstall_plugin(State(state.clone()), Path(id.into()))
        .await
        .unwrap()
        .0;
    assert_eq!(uninstalled["status"], "available");
    assert!(installed_optional_plugins(&state).is_empty());
    assert!(optional_plugin_versions(&state).is_empty());
    assert_eq!(
        fixture
            .settings
            .get_setting("plugin.coverage-optional.settings")
            .unwrap()
            .as_deref(),
        Some(r#"{"kept":true}"#)
    );
    assert_eq!(
        uninstall_plugin(State(state.clone()), Path("button".into()))
            .await
            .unwrap_err(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        install_plugin(State(state.clone()), Path("button".into()))
            .await
            .unwrap_err(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        get_plugin(State(state.clone()), Path("missing".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        install_plugin(State(state.clone()), Path("missing".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        uninstall_plugin(State(state.clone()), Path("missing".into()))
            .await
            .unwrap_err(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        register_plugin(State(state), Json(json!({})))
            .await
            .unwrap_err(),
        StatusCode::NOT_IMPLEMENTED
    );
}
