use super::*;
use serde_json::json;

struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        let path =
            std::env::temp_dir().join(format!("benri-theme-contract-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }
    fn theme(&self, id: &str, config: Value) -> PathBuf {
        let path = self.0.join(id);
        fs::create_dir_all(&path).unwrap();
        fs::write(path.join("theme.json"), config.to_string()).unwrap();
        path
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn merging_partial_theme_inherits_unspecified_values_but_preserves_child_overrides() {
    let base: ThemeConfig = serde_json::from_value(json!({
        "name": "Base", "version": "1", "spacing": ThemeSpacing::default(),
        "plugin_styles": {"image": "image.css", "button": "button.css"},
        "templates": {"home": "home.json", "about": "about.json"},
        "global_styles": ["base.css"], "metadata": {"license": "GPL"}
    }))
    .unwrap();
    let child: ThemeConfig = serde_json::from_value(json!({
        "name": "Child", "version": "2", "colors": {"primary": "#123456"},
        "fonts": {"body": "Brand Sans"}, "plugin_styles": {"button": "child-button.css"},
        "templates": {"home": "child-home.json"}
    }))
    .unwrap();
    let merged = child.merge_with_base(&base);
    assert_eq!(merged.colors.primary.as_deref(), Some("#123456"));
    let mut expected_colors = serde_json::to_value(&base.colors).unwrap();
    expected_colors["primary"] = json!("#123456");
    assert_eq!(
        serde_json::to_value(&merged.colors).unwrap(),
        expected_colors
    );
    assert_eq!(merged.fonts.body.as_deref(), Some("Brand Sans"));
    assert_eq!(merged.fonts.heading, base.fonts.heading);
    assert_eq!(merged.fonts.mono, base.fonts.mono);
    assert_eq!(merged.plugin_styles["button"], "child-button.css");
    assert_eq!(merged.plugin_styles["image"], "image.css");
    assert_eq!(merged.templates["home"], "child-home.json");
    assert_eq!(merged.templates["about"], "about.json");
    assert_eq!(merged.global_styles, vec!["base.css"]);
    assert_eq!(merged.metadata, base.metadata);
    assert_eq!(
        serde_json::to_value(merged.spacing).unwrap(),
        serde_json::to_value(&base.spacing).unwrap()
    );

    let explicit: ThemeConfig = serde_json::from_value(json!({
        "name": "Child", "version": "1", "global_styles": ["child.css"],
        "spacing": {"md": "2rem"}, "metadata": {"author": "Child"}
    }))
    .unwrap();
    let merged = explicit.merge_with_base(&base);
    assert_eq!(merged.global_styles, vec!["child.css"]);
    assert_eq!(merged.metadata.unwrap()["author"], "Child");
    assert_eq!(merged.spacing.unwrap().md.as_deref(), Some("2rem"));
}

#[test]
fn loading_assets_skips_missing_or_invalid_files_and_only_emits_requested_plugin_styles() {
    let fixture = Fixture::new();
    let path = fixture.theme(
        "light",
        json!({
            "name": "Light", "version": "1", "spacing": ThemeSpacing::default(),
            "global_styles": ["global.css", "missing.css"],
            "plugin_styles": {"button": "button.css", "missing": "absent.css"},
            "templates": {"home": "home.json", "broken": "broken.json", "missing": "missing.json"}
        }),
    );
    fs::write(
        path.join("global.css"),
        " /* comment */ body { margin: 0; } ",
    )
    .unwrap();
    fs::write(path.join("button.css"), ".button { padding: 3px; }").unwrap();
    fs::write(path.join("home.json"), json!({"name":"Home", "description":"Start here", "icon":"home", "layout":{"root":{"type":"container","children":[]}}}).to_string()).unwrap();
    fs::write(path.join("broken.json"), "not JSON").unwrap();
    fs::create_dir_all(path.join("plugin_styles")).unwrap();
    fs::write(
        path.join("plugin_styles/gallery.css"),
        ".gallery { gap: 7px; }",
    )
    .unwrap();
    fs::write(path.join("plugin_styles/ignore.txt"), "ignored").unwrap();
    let theme = Theme::load(&path).unwrap();
    assert_eq!(theme.id, "light");
    assert!(theme.get_template("home").is_some());
    assert!(theme.get_template("broken").is_none());
    assert_eq!(
        theme.list_templates(),
        vec![json!({"id":"home", "name":"Home", "description":"Start here", "icon":"home"})]
    );
    assert_eq!(
        theme.get_plugins_css(&["gallery", "unknown"]),
        ".gallery{gap:7px}"
    );
    assert!(theme.get_plugin_css("missing").is_none());
    let css = theme.get_full_css(&["button"]);
    assert!(css.contains("--theme-primary:"));
    assert!(css.contains("--theme-spacing-3xl:"));
    assert!(css.contains("margin:0"));
    assert!(css.contains("padding:3px"));
    assert!(!css.contains("gap:7px"));
    assert!(!css.contains("/* comment */"));
    assert!(!theme.get_plugins_css(&["button"]).contains(":root"));
    let response = theme.to_api_response();
    assert_eq!(response["id"], "light");
    assert_eq!(response["name"], "Light");
    assert_eq!(response["templates"][0]["id"], "home");
}

#[test]
fn empty_config_does_not_invent_optional_css_variables() {
    let config: ThemeConfig =
        serde_json::from_value(json!({"name":"Minimal", "version":"1", "colors":{}, "fonts":{}}))
            .unwrap();
    assert_eq!(Theme::generate_css_variables(&config), ":root {\n}\n");
    assert!(minify_css(" \n ").is_empty());
    let fixture = Fixture::new();
    assert!(Theme::load(&fixture.0).is_err());
    fs::write(fixture.0.join("theme.json"), "{invalid").unwrap();
    assert!(
        Theme::load(&fixture.0)
            .unwrap_err()
            .to_string()
            .contains("parse theme.json")
    );
}

#[tokio::test]
async fn registry_keeps_active_selection_and_reports_cycles_missing_bases_and_invalid_configs() {
    let fixture = Fixture::new();
    let registry = ThemeRegistry::new(&fixture.0).unwrap();
    assert!(registry.get_active_theme_css(&[]).await.is_none());
    assert!(registry.get_active_theme_template("home").await.is_none());
    assert!(registry.list_active_theme_templates().await.is_empty());
    assert!(registry.set_active_theme("missing").await.is_err());
    assert_eq!(registry.total_count().await, 0);
    fixture.theme(
        "valid",
        json!({"name":"Valid", "version":"1", "templates":{"home":"home.json"}}),
    );
    fs::write(
        fixture.0.join("valid/home.json"),
        json!({"name":"Home", "layout":{}}).to_string(),
    )
    .unwrap();
    fixture.theme(
        "cycle-a",
        json!({"name":"A", "version":"1", "extends":"cycle-b"}),
    );
    fixture.theme(
        "cycle-b",
        json!({"name":"B", "version":"1", "extends":"cycle-a"}),
    );
    fixture.theme(
        "orphan",
        json!({"name":"Orphan", "version":"1", "extends":"absent"}),
    );
    let invalid = fixture.theme("invalid", json!({"name":"Invalid", "version":"1"}));
    fs::write(invalid.join("theme.json"), "{").unwrap();
    fs::write(fixture.0.join("README"), "not a theme").unwrap();
    fs::create_dir_all(fixture.0.join("assets-only")).unwrap();
    let report = registry.load_themes().await.unwrap();
    assert_eq!(report.loaded, vec!["valid"]);
    let mut failed = report.failed;
    failed.sort();
    assert_eq!(failed, vec!["cycle-a", "cycle-b", "invalid", "orphan"]);
    registry.set_active_theme("valid").await.unwrap();
    assert_eq!(
        registry.get_active_theme_id().await.as_deref(),
        Some("valid")
    );
    assert_eq!(
        registry.list_themes().await,
        vec![("valid".into(), "Valid".into(), "1".into())]
    );
    assert_eq!(registry.list_themes_full().await[0]["id"], "valid");
    assert!(registry.get_template("valid", "home").await.is_some());
    assert!(registry.get_template("unknown", "home").await.is_none());
    assert_eq!(
        registry.list_active_theme_templates().await[0]["name"],
        "Home"
    );
    let revision = registry.revision();
    registry.load_themes().await.unwrap();
    assert!(registry.revision() > revision);
    assert_eq!(
        registry.get_active_theme_id().await.as_deref(),
        Some("valid")
    );
    assert_eq!(registry.themes_dir(), fixture.0.canonicalize().unwrap());
}
