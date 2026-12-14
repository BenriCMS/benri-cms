use super::*;
use serde_json::json;
use std::fs;

struct Themes(PathBuf);

impl Themes {
    fn new() -> Self {
        let root =
            std::env::temp_dir().join(format!("benri-theme-reload-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(root.join("default/plugin_styles")).unwrap();
        fs::create_dir_all(root.join("default/templates")).unwrap();
        fs::create_dir_all(root.join("benri")).unwrap();
        fs::write(
            root.join("default/theme.json"),
            json!({
                "name": "Base", "version": "1.0.0",
                "templates": {"inherited": "templates/inherited.json"}
            })
            .to_string(),
        )
        .unwrap();
        fs::write(root.join("default/templates/inherited.json"), json!({
            "name": "Inherited template", "layout": {"root": {"type": "container", "children": []}}
        }).to_string()).unwrap();
        fs::write(
            root.join("default/plugin_styles/feature-grid.css"),
            ".feature-grid__items { display: flex; gap: 24px; }",
        )
        .unwrap();
        fs::write(
            root.join("benri/theme.json"),
            json!({
                "name": "Benri", "version": "1.0.0", "extends": "default",
                "global_styles": ["site.css"]
            })
            .to_string(),
        )
        .unwrap();
        fs::write(root.join("benri/site.css"), ".brand { color: red; }").unwrap();
        Self(root)
    }
}

impl Drop for Themes {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[tokio::test]
async fn child_hot_reload_preserves_inherited_component_css_and_templates() {
    let fixture = Themes::new();
    let registry = ThemeRegistry::new(&fixture.0).unwrap();
    registry.load_themes().await.unwrap();
    registry.set_active_theme("benri").await.unwrap();
    fs::write(
        fixture.0.join("benri/site.css"),
        ".brand { padding: 37px; }",
    )
    .unwrap();

    reload_theme(&registry, "benri").await.unwrap();

    let theme = registry.get_active_theme().await.unwrap();
    let css = theme.get_full_css(&["feature-grid"]);
    assert!(
        css.contains("display:flex"),
        "Inherited grid layout was lost: {css}"
    );
    assert!(css.contains("gap:24px"));
    assert!(
        css.contains("padding:37px"),
        "Child CSS edit was not loaded"
    );
    assert!(theme.get_template("inherited").is_some());
    assert_eq!(
        registry.get_active_theme_id().await.as_deref(),
        Some("benri")
    );
}

#[tokio::test]
async fn base_hot_reload_refreshes_component_css_in_extending_theme() {
    let fixture = Themes::new();
    let registry = ThemeRegistry::new(&fixture.0).unwrap();
    registry.load_themes().await.unwrap();
    registry.set_active_theme("benri").await.unwrap();
    fs::write(
        fixture.0.join("default/plugin_styles/feature-grid.css"),
        ".feature-grid__items { display: flex; gap: 32px; }",
    )
    .unwrap();

    reload_theme(&registry, "default").await.unwrap();

    let css = registry
        .get_active_theme()
        .await
        .unwrap()
        .get_full_css(&["feature-grid"]);
    assert!(
        css.contains("gap:32px"),
        "Child retained old base CSS: {css}"
    );
    assert!(!css.contains("gap:24px"));
    assert!(css.contains(".brand"), "Child overrides were lost");
}
#[tokio::test]
async fn local_discovered_styles_override_base_but_not_explicit_local_styles() {
    let fixture = Themes::new();
    fs::create_dir_all(fixture.0.join("benri/plugin_styles")).unwrap();
    fs::write(
        fixture.0.join("benri/plugin_styles/feature-grid.css"),
        ".grid { gap: 41px; }",
    )
    .unwrap();
    let registry = ThemeRegistry::new(&fixture.0).unwrap();
    registry.load_themes().await.unwrap();
    let css = registry
        .get_theme("benri")
        .await
        .unwrap()
        .get_full_css(&["feature-grid"]);
    assert!(
        css.contains("gap:41px"),
        "Child auto-discovered styles lost: {css}"
    );
    assert!(!css.contains("gap:24px"));

    fs::write(fixture.0.join("benri/explicit.css"), ".grid { gap: 53px; }").unwrap();
    fs::write(
        fixture.0.join("benri/theme.json"),
        json!({
            "name": "Benri", "version": "1.0.0", "extends": "default",
            "plugin_styles": {"feature-grid": "explicit.css"}
        })
        .to_string(),
    )
    .unwrap();
    reload_theme(&registry, "benri").await.unwrap();
    let css = registry
        .get_theme("benri")
        .await
        .unwrap()
        .get_full_css(&["feature-grid"]);
    assert!(css.contains("gap:53px"), "Explicit local style lost: {css}");
    assert!(!css.contains("gap:41px"));
}

#[tokio::test]
async fn child_files_at_inherited_paths_still_override_base_styles() {
    let fixture = Themes::new();
    for theme in ["default", "benri"] {
        fs::create_dir_all(fixture.0.join(theme).join("component-styles")).unwrap();
    }
    fs::write(
        fixture.0.join("default/theme.json"),
        json!({
            "name": "Base", "version": "1.0.0",
            "plugin_styles": {"feature-grid": "component-styles/grid.css"}
        })
        .to_string(),
    )
    .unwrap();
    fs::write(
        fixture.0.join("default/component-styles/grid.css"),
        ".grid { gap: 17px; }",
    )
    .unwrap();
    fs::write(
        fixture.0.join("benri/component-styles/grid.css"),
        ".grid { gap: 29px; }",
    )
    .unwrap();
    let registry = ThemeRegistry::new(&fixture.0).unwrap();
    registry.load_themes().await.unwrap();
    let css = registry
        .get_theme("benri")
        .await
        .unwrap()
        .get_full_css(&["feature-grid"]);
    assert!(
        css.contains("gap:29px"),
        "Child override at inherited mapping path lost: {css}"
    );
    assert!(!css.contains("gap:17px"));

    fs::create_dir_all(fixture.0.join("benri/plugin_styles")).unwrap();
    fs::write(
        fixture.0.join("benri/plugin_styles/feature-grid.css"),
        ".grid { gap: 41px; }",
    )
    .unwrap();
    reload_theme(&registry, "benri").await.unwrap();
    let css = registry
        .get_theme("benri")
        .await
        .unwrap()
        .get_full_css(&["feature-grid"]);
    assert!(
        css.contains("gap:41px"),
        "Discovered child style must override inherited mapping: {css}"
    );
    assert!(!css.contains("gap:29px"));
}

#[tokio::test]
async fn malformed_theme_reports_failure_and_retains_last_good_snapshot() {
    let fixture = Themes::new();
    let registry = ThemeRegistry::new(&fixture.0).unwrap();
    registry.load_themes().await.unwrap();
    let revision = registry.revision();
    fs::write(fixture.0.join("benri/theme.json"), "{broken").unwrap();
    fs::write(
        fixture.0.join("default/plugin_styles/feature-grid.css"),
        ".grid { gap: 61px; }",
    )
    .unwrap();
    assert!(reload_theme(&registry, "benri").await.is_err());
    assert!(
        registry.revision() > revision,
        "Partial publication must get a fresh cache revision"
    );
    let css = registry
        .get_theme("benri")
        .await
        .unwrap()
        .get_full_css(&["feature-grid"]);
    assert!(
        css.contains("gap:24px"),
        "Failed child must retain last good snapshot: {css}"
    );
    let css = registry
        .get_theme("default")
        .await
        .unwrap()
        .get_full_css(&["feature-grid"]);
    assert!(
        css.contains("gap:61px"),
        "Valid sibling update must still publish: {css}"
    );
}

#[tokio::test]
async fn failed_base_retains_children_and_recovers_on_next_reload() {
    let fixture = Themes::new();
    let registry = ThemeRegistry::new(&fixture.0).unwrap();
    registry.load_themes().await.unwrap();
    fs::write(fixture.0.join("default/theme.json"), "{broken").unwrap();
    fs::write(
        fixture.0.join("benri/site.css"),
        ".brand { padding: 73px; }",
    )
    .unwrap();
    assert!(reload_theme(&registry, "default").await.is_err());
    let css = registry
        .get_theme("benri")
        .await
        .unwrap()
        .get_full_css(&["feature-grid"]);
    assert!(
        !css.contains("padding:73px"),
        "Dependent theme must not advance using stale base"
    );
    fs::write(
        fixture.0.join("default/theme.json"),
        json!({"name":"Base", "version":"1.0.0"}).to_string(),
    )
    .unwrap();
    reload_theme(&registry, "default").await.unwrap();
    let css = registry
        .get_theme("benri")
        .await
        .unwrap()
        .get_full_css(&["feature-grid"]);
    assert!(css.contains("padding:73px"));
}
