//! Exercise built-ins through the same Renderer used by Builder and published pages.
//! The plugin directory is deliberately empty and any plugin DB access fails.
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};

use anyhow::Result;
use serde_json::{Value, json};

use crate::content_repository::{ContentRepository, SitemapPageRecord};
use crate::global_extensions::GlobalExtensionRegistry;
use crate::plugin::PluginRegistry;
use crate::plugin_repository::PluginRepository;
use crate::renderer::Renderer;
use crate::settings_repository::SettingsRepository;
use crate::theme::ThemeRegistry;

macro_rules! unused_methods {
    ($(fn $name:ident($($arg:ident: $arg_type:ty),*) -> $result:ty;)*) => {
        $(fn $name(&self, $($arg: $arg_type),*) -> $result {
            panic!("Unexpected repository call: {}", stringify!($name))
        })*
    };
}

#[derive(Default)]
pub(crate) struct Settings(
    RwLock<HashMap<String, String>>,
    std::sync::atomic::AtomicBool,
);

impl SettingsRepository for Settings {
    fn apply_site_palette(&self, _colors: &Value, overrides: Option<&Value>) -> Result<()> {
        // Handler fixtures model explicit overrides/revision persistence only.
        // PostgreSQL contracts verify actual recoloring and transaction rollback.
        let mut values = self.0.write().unwrap();
        let revision = values.get(crate::settings_repository::PALETTE_REVISION_SETTING)
            .map(|value| value.parse::<u64>()).transpose()?.unwrap_or(0)
            .checked_add(1).ok_or_else(|| anyhow::anyhow!("Palette revision exhausted"))?;
        if let Some(overrides) = overrides {
            values.insert(crate::api::THEME_COLOR_OVERRIDES_SETTING.into(), serde_json::to_string(overrides)?);
        } else {
            values.remove(crate::api::THEME_COLOR_OVERRIDES_SETTING);
        }
        values.insert(crate::settings_repository::PALETTE_REVISION_SETTING.into(), revision.to_string());
        Ok(())
    }
    fn get_setting(&self, key: &str) -> Result<Option<String>> {
        if key == "site_navigation" && self.1.load(std::sync::atomic::Ordering::Relaxed) {
            anyhow::bail!("Navigation settings unavailable");
        }
        Ok(self.0.read().unwrap().get(key).cloned())
    }
    fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.0.write().unwrap().insert(key.into(), value.into());
        Ok(())
    }
    fn compare_and_set_setting(
        &self,
        key: &str,
        expected: Option<&str>,
        value: &str,
    ) -> Result<bool> {
        let mut values = self.0.write().unwrap();
        if values.get(key).map(String::as_str) != expected {
            return Ok(false);
        }
        values.insert(key.into(), value.into());
        Ok(true)
    }
    fn delete_setting(&self, key: &str) -> Result<()> {
        self.0.write().unwrap().remove(key);
        Ok(())
    }
    fn list_settings(&self) -> Result<Vec<(String, String)>> {
        Ok(self
            .0
            .read()
            .unwrap()
            .iter()
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect())
    }
}

pub(crate) struct Content(pub(crate) Value);

#[allow(unused_variables)]
impl ContentRepository for Content {
    fn get_page(&self, id: &str) -> Result<Option<(String, Value)>> {
        Ok((id == "fixture").then(|| ("/builtin-fixture".into(), self.0.clone())))
    }
    fn list_pages(&self) -> Result<Vec<(String, String, Option<String>)>> {
        Ok(vec![(
            "fixture".into(),
            "/builtin-fixture".into(),
            Some("Built-in fixture".into()),
        )])
    }
    unused_methods! {
        fn create_page(id: &str, path: &str, layout: &Value) -> Result<()>;
        fn get_page_by_path(path: &str) -> Result<Option<(String, Value)>>;
        fn list_pages_paginated(limit: Option<u32>, offset: Option<u32>) -> Result<Vec<(String, String, Option<String>)>>;
        fn count_pages() -> Result<u64>;
        fn list_sitemap_pages(limit: u32, offset: u32) -> Result<Vec<SitemapPageRecord>>;
        fn update_page(id: &str, layout: &Value) -> Result<()>;
        fn update_page_full(id: &str, path: Option<&str>, layout: &Value) -> Result<u64>;
        fn update_page_preserving_site_elements(id: &str, path: Option<&str>, layout: &Value, expected: Option<&Value>) -> Result<u64>;
        fn delete_page(id: &str) -> Result<()>;
        fn create_collection(name: &str, schema: &Value) -> Result<()>;
        fn get_collection(name: &str) -> Result<Option<Value>>;
        fn list_collections() -> Result<Vec<String>>;
        fn create_collection_item(id: &str, collection_name: &str, data: &Value) -> Result<()>;
        fn get_collection_item(collection_name: &str, id: &str) -> Result<Option<Value>>;
        fn list_collection_items(collection_name: &str) -> Result<Vec<(String, Value)>>;
        fn list_collection_items_paginated(collection_name: &str, limit: Option<u32>, offset: Option<u32>) -> Result<Vec<(String, Value)>>;
        fn count_collection_items(collection_name: &str) -> Result<u64>;
        fn update_collection_item(collection_name: &str, id: &str, data: &Value) -> Result<()>;
        fn delete_collection_item(collection_name: &str, id: &str) -> Result<()>;
    }
}

pub(crate) struct NoPluginDatabase;

#[allow(unused_variables)]
impl PluginRepository for NoPluginDatabase {
    unused_methods! {
        fn register_plugin(id: &str, name: &str, version: &str, wasm_path: &str, metadata: &Value, schema: &Value, ui_config: &Value) -> Result<()>;
        fn get_plugin(id: &str) -> Result<Option<(String, Value, Value, Value)>>;
        fn list_plugins() -> Result<Vec<(String, String, String)>>;
        fn is_table_owned_by_plugin(plugin_id: &str, table_name: &str) -> Result<bool>;
        fn get_table_owner(table_name: &str) -> Result<Option<String>>;
        fn get_plugin_table_schemas(plugin_id: &str) -> Result<HashMap<String, Value>>;
        fn ensure_plugin_table(plugin_id: &str, schema_json: &str) -> Result<bool>;
        fn insert_plugin_table(plugin_id: &str, table_name: &str, id: &str, data: &Value) -> Result<()>;
        fn update_plugin_table(plugin_id: &str, table_name: &str, id: &str, data: &Value) -> Result<bool>;
        fn delete_plugin_table(plugin_id: &str, table_name: &str, id: &str) -> Result<bool>;
        fn insert_plugin_record(plugin_id: &str, table_name: &str, data: &Value) -> Result<String>;
        fn find_plugin_records(plugin_id: &str, table_name: &str, query: &Value) -> Result<Vec<Value>>;
        fn count_plugin_records(plugin_id: &str, table_name: &str, query: &Value) -> Result<u64>;
        fn find_plugin_record_by_id(plugin_id: &str, table_name: &str, id: &str) -> Result<Option<Value>>;
        fn update_plugin_record(plugin_id: &str, table_name: &str, id: &str, data: &Value) -> Result<bool>;
        fn delete_plugin_record(plugin_id: &str, table_name: &str, id: &str) -> Result<bool>;
        fn list_plugin_table_items_paginated(table_name: &str, limit: Option<u32>, offset: Option<u32>) -> Result<Vec<(String, Value)>>;
        fn count_plugin_table_items(table_name: &str) -> Result<u64>;
    }
}

pub(crate) struct Fixture {
    pub(crate) renderer: Renderer,
    pub(crate) content: Arc<Content>,
    pub(crate) plugins: Arc<PluginRegistry>,
    pub(crate) themes: Arc<ThemeRegistry>,
    pub(crate) settings: Arc<Settings>,
    pub(crate) directory: PathBuf,
}

impl Fixture {
    pub(crate) async fn new(layout: Value) -> Self {
        let directory =
            std::env::temp_dir().join(format!("benri-builtins-{}", uuid::Uuid::new_v4()));
        let content = Arc::new(Content(layout));
        let plugin_db = Arc::new(NoPluginDatabase);
        let settings = Arc::new(Settings::default());
        let mut registry = PluginRegistry::new(&directory).unwrap();
        registry.set_repositories(content.clone(), plugin_db.clone());
        registry.load_plugins().await.unwrap();
        let plugins = Arc::new(registry);
        let themes = Arc::new(
            ThemeRegistry::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../themes")).unwrap(),
        );
        themes.load_themes().await.unwrap();
        themes.set_active_theme("default").await.unwrap();
        let extensions = Arc::new(GlobalExtensionRegistry::new(
            settings.clone(),
            plugins.clone(),
            Vec::new(),
        ));
        let renderer = Renderer::new(
            content.clone(),
            plugin_db,
            settings.clone(),
            plugins.clone(),
            themes.clone(),
            extensions,
        );
        Self {
            renderer,
            content,
            plugins,
            themes,
            settings,
            directory,
        }
    }
}

// External components are built separately from Core. Run this explicitly after
// building the product homepage's six components; ordinary unit tests stay
// independent of ignored/local WASM artifacts.
#[tokio::test]
#[ignore = "requires built hero/nav-bar/feature-grid/data-table/faq/footer WASM artifacts"]
async fn benri_homepage_starters_render_with_real_components() {
    let repository = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..");
    let registry = ThemeRegistry::new(repository.join("themes")).unwrap();
    registry.load_themes().await.unwrap();
    for (template_id, title, promise) in [
        ("benri-home", "Build freely. Host your way.", "Free forever"),
        ("benri-home-pl", "Twórz swobodnie.", "Za darmo. Na zawsze."),
    ] {
        let template = registry.get_template("benri", template_id).await.unwrap();
        let site_elements = template.site_elements.unwrap();
        let mut layout = template.layout;
        let language = crate::site_identity::page_language(&layout).to_string();
        // Previously saved local navigation/footer remain authored page content.
        layout["localization"] = json!({"site_elements":site_elements.clone()});
        let fixture = Fixture::new(layout).await;
        for (field, setting) in [
            ("navigation", "site_navigation"),
            ("footer", "site_footer_block"),
        ] {
            let mut global = site_elements[field].clone();
            global["logo_text"] = json!("Global-only label");
            crate::api::save_site_element(&*fixture.settings, setting, &global, true)
                .unwrap();
        }
        fixture.themes.set_active_theme("benri").await.unwrap();
        for plugin_id in ["hero", "nav-bar", "feature-grid", "data-table", "faq", "footer"] {
            let source = repository.join("plugins").join(plugin_id);
            let manifest: Value =
                serde_json::from_slice(&std::fs::read(source.join("plugin.json")).unwrap())
                    .unwrap();
            let artifact = manifest["wasm"].as_str().unwrap();
            let destination = fixture.directory.join(plugin_id);
            std::fs::create_dir_all(&destination).unwrap();
            for name in ["plugin.json", artifact] {
                std::fs::copy(source.join(name), destination.join(name)).unwrap();
            }
        }
        fixture.plugins.load_plugins().await.unwrap();
        for preview in [false, true] {
            let html = fixture
                .renderer
                .render_page("fixture", HashMap::new(), HashMap::new(), preview)
                .await
                .unwrap();
            assert!(!html.contains("Render error"), "{html}");
            assert!(!html.contains("Global-only label"), "Localized site elements must override global content");
            assert!(html.contains(&format!("<html lang=\"{language}\">")));
            assert!(!html.contains("cms-language-switcher"));
            assert!(!html.contains("hreflang="));
            assert!(html.contains("data-cms-appearance"));
            assert_eq!(html.matches("data-cms-appearance role=\"switch\"").count(), 1);
            assert!(html.contains("data-navbar-element-key=\"appearance\""));
            assert!(html.contains("Release the scroll lock") || html.contains("closest(\"a[href]\")") || html.contains("closest('a[href]')"));
            assert!(
                html.contains(title),
                "Missing homepage title in {template_id}"
            );
            assert!(
                html.contains(promise),
                "Missing free self-hosting promise in {template_id}"
            );
            assert!(html.contains("https://docs.benri.com"));
            assert!(html.contains("id=\"hosting\""));
            assert_eq!(html.matches("<ul class=\"plan-comparison__list\"").count(), 4);
            assert_eq!(html.matches("<article class=\"plan-comparison__card").count(), 2);
            for class in [
                "hero__",
                "navbar__",
                "feature-grid__",
                "faq__",
                "footer__",
                "plan-comparison__cards",
                "plan-comparison__list",
                "plan-comparison__note",
            ] {
                assert!(html.contains(class), "Missing {class} in {template_id}");
            }
            // Global navigation/footer are rendered without page preview wrappers;
            // ordinary page blocks still receive editing markers in preview mode.
            assert_eq!(html.contains("data-block-id="), preview);
            if !preview {
                if let Ok(directory) = std::env::var("CMS_WEBSITE_FIXTURE_DIR") {
                    std::fs::create_dir_all(&directory).unwrap();
                    std::fs::write(
                        PathBuf::from(directory).join(format!("{template_id}.html")),
                        &html,
                    )
                    .unwrap();
                }
            }
        }
    }
}

#[test]
fn template_site_elements_only_initialize_absent_settings() {
    let settings = Settings::default();
    let key = "site_navigation";
    crate::api::save_site_element(&settings, key, &json!({"logo_text":"starter"}), true).unwrap();
    assert_eq!(
        settings.get_setting(key).unwrap().unwrap(),
        r#"{"logo_text":"starter"}"#
    );
    crate::api::save_site_element(&settings, key, &json!({"logo_text":"replacement"}), true)
        .unwrap();
    assert_eq!(
        settings.get_setting(key).unwrap().unwrap(),
        r#"{"logo_text":"starter"}"#
    );
    settings.set_setting(key, "{}").unwrap();
    crate::api::save_site_element(&settings, key, &json!({"logo_text":"replacement"}), true)
        .unwrap();
    assert_eq!(settings.get_setting(key).unwrap().unwrap(), "{}");
    crate::api::save_site_element(
        &settings,
        key,
        &json!({"logo_text":"authored update"}),
        false,
    )
    .unwrap();
    assert_eq!(
        settings.get_setting(key).unwrap().unwrap(),
        r#"{"logo_text":"authored update"}"#
    );
}

#[tokio::test]
#[ignore = "requires built nav-bar WASM artifact"]
async fn published_navigation_applies_defaults_and_preserves_saved_choices() {
    let fixture = Fixture::new(json!({
        "hideFooter":true,
        "root":{"type":"container","id":"root","flex":{},"children":[]}
    }))
    .await;
    let source = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../plugins/nav-bar");
    let manifest: Value =
        serde_json::from_slice(&std::fs::read(source.join("plugin.json")).unwrap()).unwrap();
    let artifact = manifest["wasm"].as_str().unwrap();
    let destination = fixture.directory.join("nav-bar");
    std::fs::create_dir_all(&destination).unwrap();
    for name in ["plugin.json", artifact] {
        std::fs::copy(source.join(name), destination.join(name)).unwrap();
    }
    fixture.plugins.load_plugins().await.unwrap();

    let render = || {
        fixture
            .renderer
            .render_page("fixture", HashMap::new(), HashMap::new(), true)
    };
    let html = render().await.unwrap();
    assert!(html.contains("navbar__logo"));
    assert!(html.contains("Brand Name"));
    assert!(html.contains("href=\"/about\""));
    assert!(
        fixture
            .settings
            .get_setting("site_navigation")
            .unwrap()
            .is_none()
    );

    fixture
        .settings
        .set_setting(
            "site_navigation",
            r#"{"logo_text":"My saved brand","menu_items":[],"cta_enabled":false}"#,
        )
        .unwrap();
    let html = render().await.unwrap();
    assert!(html.contains("My saved brand"));
    assert!(!html.contains("href=\"/about\""));
    assert!(!html.contains("class=\"navbar__cta"));

    fixture
        .settings
        .set_setting(
            "site_navigation",
            r#"{"logo_text":"","logo_image_url":"","menu_items":[]}"#,
        )
        .unwrap();
    let html = render().await.unwrap();
    assert!(!html.contains("class=\"navbar__logo-text\""));
    assert!(!html.contains(">Brand Name<"));
    assert!(!html.contains("href=\"/about\""));
}

impl Fixture {
    async fn install_iframe_component(&self, plugin_id: &str) {
        let external = self.directory.join(plugin_id);
        std::fs::create_dir(&external).unwrap();
        // Minimal WIT-compatible render function; no Rust plugin compiler is needed.
        std::fs::write(
            external.join("external.wasm"),
            r#"(component
      (core module $m
        (memory (export "memory") 1)
        (data (i32.const 16) "<iframe src='/external-widget'></iframe>")
        (func (export "realloc") (param i32 i32 i32 i32) (result i32)
          i32.const 512)
        (func (export "render") (param i32 i32 i32 i32) (result i32)
          i32.const 0 i32.const 16 i32.store
          i32.const 4 i32.const 40 i32.store
          i32.const 0))
      (core instance $i (instantiate $m))
      (func (export "render") (param "data" string) (param "context" string) (result string)
        (canon lift (core func $i "render")
          (memory $i "memory") (realloc (func $i "realloc")))))"#,
        )
        .unwrap();
        std::fs::write(
            external.join("plugin.json"),
            json!({
                "id":plugin_id, "name":"External Test", "version":"1.0.0",
                "wasm":"external.wasm", "schema":{"type":"object"}, "ui_config":{},
                "capabilities":{"ui":true,"db":[],"http":false,"fs":false,"js":false}
            })
            .to_string(),
        )
        .unwrap();
        self.plugins.load_manifests().await.unwrap();
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.directory);
    }
}

fn blocks() -> Vec<Value> {
    vec![
        json!({"type":"block", "id":"button-1", "plugin":"button", "data":{"text":"Open details", "url":"/details", "new_tab":true}}),
        json!({"type":"block", "id":"text-1", "plugin":"text-block", "data":{"content":"<h2>Native heading</h2>"}}),
        json!({"type":"block", "id":"raw-1", "plugin":"raw-html", "data":{"html":"<aside>Raw content</aside>"}}),
        json!({"type":"block", "id":"separator-1", "plugin":"separator", "data":{"type":"divider", "height":"md"}}),
        json!({"type":"block", "id":"badge-1", "plugin":"badge", "data":{"text":"New"}}),
        json!({"type":"block", "id":"image-1", "plugin":"image-block", "data":{"url":"/uploads/example.png", "alt":"Example image", "caption":"Native image"}}),
    ]
}

#[tokio::test]
async fn builder_and_published_blocks_render_without_artifacts_or_plugin_database_access() {
    let fixture = Fixture::new(json!({})).await;
    let cases = blocks();
    let markers = [
        "button__text",
        "Native heading",
        "Raw content",
        "separator--type-divider",
        "badge__control",
        "Example image",
    ];
    for (block, marker) in cases.iter().zip(markers) {
        let published = fixture
            .renderer
            .render_block(block, &HashMap::new(), &HashMap::new(), false)
            .await
            .unwrap();
        let preview = fixture
            .renderer
            .render_block(block, &HashMap::new(), &HashMap::new(), true)
            .await
            .unwrap();
        assert!(published.contains(marker), "Missing {marker}: {published}");
        assert!(preview.contains(&published));
        assert!(preview.contains(&format!(
            "data-block-id=\"{}\"",
            block["id"].as_str().unwrap()
        )));
        assert!(preview.contains(&format!(
            "data-plugin=\"{}\"",
            block["plugin"].as_str().unwrap()
        )));
        assert!(!published.contains("data-block-id="));
    }
    let button = fixture
        .renderer
        .render_block(&cases[0], &HashMap::new(), &HashMap::new(), true)
        .await
        .unwrap();
    assert!(button.contains("data-button-element-key=\"label\""));
    assert!(button.contains("target=\"_blank\" rel=\"noopener noreferrer\""));
    assert_eq!(fixture.plugins.loaded_count().await, 0);
    assert_eq!(std::fs::read_dir(&fixture.directory).unwrap().count(), 0);
}

#[tokio::test]
async fn saved_nested_layout_keeps_builtin_theme_css_and_inline_editing_markers() {
    let fixture = Fixture::new(json!({
        "title":"Built-in fixture", "hideNavigation":true, "hideFooter":true,
        "root":{"type":"container", "id":"outer", "flex":{"flexDirection":"column"}, "children":[
            {"type":"container", "id":"inner", "flex":{"flexDirection":"column"}, "children":blocks()}
        ]}
    }))
    .await;
    for preview in [false, true] {
        let html = fixture
            .renderer
            .render_page("fixture", HashMap::new(), HashMap::new(), preview)
            .await
            .unwrap();
        assert!(html.contains("<!DOCTYPE html>"));
        assert!(!html.contains("Render error"), "{html}");
        for marker in [
            "Native heading",
            "Raw content",
            "Example image",
            "badge__control",
            "separator--type-divider",
            "data-button-element-key=\"label\"",
            "data-text-block-editable=\"content\"",
        ] {
            assert!(html.contains(marker), "Missing {marker}");
        }
        let style_end = html.find("</head>").unwrap();
        let head = &html[..style_end];
        for selector in [
            ".button__control",
            ".text-block",
            ".badge__control",
            ".image-block",
            ".separator",
        ] {
            assert!(head.contains(selector), "Missing theme CSS for {selector}");
        }
        assert_eq!(html.contains("data-block-id=\"button-1\""), preview);
    }
    assert_eq!(fixture.plugins.loaded_count().await, 0);
}

#[tokio::test]
async fn builtins_preserve_script_capabilities_and_consent_filtering() {
    let fixture = Fixture::new(json!({})).await;
    let raw = json!({"plugin":"raw-html", "data":{"html":"<p>Before</p><script>window.builtinRawExecuted = 1;</script><p>After</p>"}});
    let text = json!({"plugin":"text-block", "data":{"content":"<p>Safe text</p><script>window.builtinTextExecuted = 1;</script>"}});
    let raw_html = fixture
        .renderer
        .render_block(&raw, &HashMap::new(), &HashMap::new(), false)
        .await
        .unwrap();
    let text_html = fixture
        .renderer
        .render_block(&text, &HashMap::new(), &HashMap::new(), false)
        .await
        .unwrap();
    assert!(raw_html.contains("builtinRawExecuted"));
    assert!(!text_html.contains("builtinTextExecuted"));
    assert!(text_html.contains("Safe text"));
    fixture
        .settings
        .set_setting(
            crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING,
            "[\"cookie-consent\"]",
        )
        .unwrap();
    fixture
        .settings
        .set_setting(
            crate::api::COOKIE_CONSENT_SETTING,
            r#"{"unclassified_script_policy":"block"}"#,
        )
        .unwrap();
    let filtered = fixture
        .renderer
        .render_block(&raw, &HashMap::new(), &HashMap::new(), false)
        .await
        .unwrap();
    assert_eq!(filtered, "<p>Before</p><p>After</p>");
    let classified = json!({"plugin":"raw-html", "data":{"html":"<script type=\"text/plain\" data-consent-category=\"analytics\">window.classifiedBuiltin = 1;</script>"}});
    let classified_html = fixture
        .renderer
        .render_block(&classified, &HashMap::new(), &HashMap::new(), true)
        .await
        .unwrap();
    assert!(classified_html.contains("classifiedBuiltin"));
    assert!(classified_html.contains("data-consent-category=\"analytics\""));
}

#[tokio::test]
async fn public_iframe_defaults_preserve_saved_markup_and_builder_preview() {
    let source = "<iframe src='https://widgets.example/campaign' title='Campaign'></iframe><iframe src='/priority-widget' loading='eager'></iframe>";
    let layout = json!({"hideNavigation":true,"hideFooter":true,"root":{
        "type":"container","id":"root","flex":{},"children":[
            {"type":"block","id":"widgets","plugin":"raw-html","data":{"html":source}}
        ]
    }});
    let fixture = Fixture::new(layout.clone()).await;
    let public = fixture
        .renderer
        .render_page("fixture", HashMap::new(), HashMap::new(), false)
        .await
        .unwrap();
    let preview = fixture
        .renderer
        .render_page("fixture", HashMap::new(), HashMap::new(), true)
        .await
        .unwrap();
    assert!(public.contains("title='Campaign' loading=\"lazy\""));
    assert!(public.contains("src='/priority-widget' loading='eager'"));
    assert!(preview.contains(source));
    assert!(!preview.contains("loading=\"lazy\""));
    assert_eq!(
        fixture.content.get_page("fixture").unwrap().unwrap().1,
        layout
    );
}

#[tokio::test]
async fn saved_site_elements_keep_preview_loading_without_editor_wrappers() {
    let layout = json!({"root":{"type":"container","id":"root","flex":{},"children":[
        {"type":"block","id":"body-widget","plugin":"raw-html","data":{
            "html":"<iframe src='/body-widget'></iframe>"
        }}
    ]}});
    let fixture = Fixture::new(layout.clone()).await;
    for plugin_id in ["nav-bar", "footer"] {
        fixture.install_iframe_component(plugin_id).await;
    }
    let source = "<iframe src='/external-widget'></iframe>";
    let preview = fixture
        .renderer
        .render_page("fixture", HashMap::new(), HashMap::new(), true)
        .await
        .unwrap();
    assert_eq!(preview.matches(source).count(), 2);
    assert!(!preview.contains("loading=\"lazy\""));
    assert!(!preview.contains("data-block-id=\"global-navigation\""));
    assert!(!preview.contains("data-block-id=\"global-footer\""));
    assert!(preview.contains("data-block-id=\"body-widget\""));

    let public = fixture
        .renderer
        .render_page("fixture", HashMap::new(), HashMap::new(), false)
        .await
        .unwrap();
    assert_eq!(public.matches("loading=\"lazy\"").count(), 3);

    let elements = json!({"navigation":{},"footer":{}});
    let editable = fixture
        .renderer
        .render_unsaved_preview("fixture", "/fixture", &layout, Some(&elements))
        .await
        .unwrap();
    assert_eq!(editable.matches(source).count(), 2);
    assert!(!editable.contains("loading=\"lazy\""));
    assert!(editable.contains("data-block-id=\"global-navigation\""));
    assert!(editable.contains("data-block-id=\"global-footer\""));
}

#[tokio::test]
async fn external_wasm_component_still_renders_alongside_builtins() {
    let fixture = Fixture::new(json!({})).await;
    fixture.install_iframe_component("external-test").await;
    let block = json!({"plugin":"external-test","id":"external-1","data":{}});
    let html = fixture
        .renderer
        .render_block(&block, &HashMap::new(), &HashMap::new(), false)
        .await
        .unwrap();
    assert_eq!(
        html,
        "<iframe src='/external-widget' loading=\"lazy\"></iframe>"
    );
    let preview = fixture
        .renderer
        .render_block(&block, &HashMap::new(), &HashMap::new(), true)
        .await
        .unwrap();
    assert_eq!(
        preview,
        "<div data-block-id=\"external-1\" data-plugin=\"external-test\"><iframe src='/external-widget'></iframe></div>"
    );
    assert_eq!(fixture.plugins.loaded_count().await, 1);
    let builtin = fixture
        .renderer
        .render_block(&blocks()[0], &HashMap::new(), &HashMap::new(), false)
        .await
        .unwrap();
    assert!(builtin.contains("button__text"));
    assert_eq!(fixture.plugins.loaded_count().await, 1);
}

#[tokio::test]
async fn saved_pages_preserve_anchors_and_appearance_without_language_switchers() {
    let layout = json!({
        "localization":{"language":"pl","translations":[
            {"language":"en","page_id":"english"},
            {"language":"de","page_id":"deleted"},
            {"language":"fr","page_id":"mismatched"}
        ]},
        "appearance":{"enabled":true,"default_mode":"system"},
        "root":{"type":"container","id":"root","flex":{},"children":[
            {"type":"block","id":"section-features","plugin":"text-block","data":{"content":"Features"}}
        ]}
    });
    let fixture = Fixture::new(layout).await;
    for preview in [false, true] {
        let html = fixture.renderer.render_page("fixture", HashMap::new(), HashMap::new(), preview).await.unwrap();
        assert!(html.contains("<html lang=\"pl\">"));
        assert!(!html.contains("hreflang="));
        assert!(!html.contains("cms-language-switcher"));
        assert!(!html.contains("href=\"/not-french\""));
        assert!(!html.contains("hreflang=\"de\""));
        assert!(html.contains("id=\"section-features\""), "{html}");
        assert!(html.contains("cmsAppearanceDefault='system'"));
    }
}

#[tokio::test]
async fn supplied_navigation_skips_unavailable_global_navigation_setting() {
    let layout = json!({"root": {"type": "container", "children": []}});
    let fixture = Fixture::new(layout.clone()).await;
    fixture
        .settings
        .1
        .store(true, std::sync::atomic::Ordering::Relaxed);
    let site_elements =
        json!({"navigation": {"appearance": {"enabled": true, "default_mode": "dark"}}});
    let html = fixture
        .renderer
        .render_unsaved_preview("fixture", "/builtin-fixture", &layout, Some(&site_elements))
        .await
        .unwrap();
    assert!(html.contains("cmsAppearanceDefault"));
    assert!(html.contains("dark"));
    // The global setting remains the source of truth when no override exists.
    assert!(
        fixture
            .renderer
            .render_unsaved_preview("fixture", "/builtin-fixture", &layout, None)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn public_font_loading_follows_site_choice_and_rendered_rich_text() {
    let fixture = Fixture::new(json!({
        "title":"Font fixture", "hideNavigation":true, "hideFooter":true,
        "language":"pl",
        "root":{"type":"container", "id":"root", "flex":{}, "children":[
            {"type":"block", "id":"text", "plugin":"raw-html", "data":{
                "html":"<p class=\"ql-font-lato\">Zażółć gęślą jaźń</p><p style=\"--faq-heading-font:'Montserrat',sans-serif\">Test</p>"
            }}
        ]}
    })).await;
    fixture
        .settings
        .set_setting(crate::api::THEME_SITE_FONT_SETTING, "\"inter\"")
        .unwrap();
    for preview in [false, true] {
        let html = fixture
            .renderer
            .render_page("fixture", HashMap::new(), HashMap::new(), preview)
            .await
            .unwrap();
        let head = html.split_once("</head>").unwrap().0;
        assert!(head.contains("rel=\"preload\" as=\"style\""));
        assert!(!head.contains("@import"));
        assert!(head.contains("family=Inter"));
        assert!(head.contains("family=Lato"));
        assert!(head.contains("family=Montserrat"));
        assert!(!head.contains("family=Roboto"));
        assert!(!head.contains("family=Outfit"));
        assert!(!head.contains("family=JetBrains"));
        assert!(html.contains("Zażółć gęślą jaźń"));
    }
}

#[tokio::test]
async fn legacy_appearance_values_cannot_escape_the_public_stylesheet() {
    let fixture = Fixture::new(json!({"title":"Safe page", "root":{"type":"container","children":[]}})).await;
    fixture.settings.set_setting(crate::api::THEME_COLOR_OVERRIDES_SETTING, &json!({
        "primary":"red/*</StYlE><img src=x onerror=alert(1)>*/"
    }).to_string()).unwrap();
    // Exercise the final HTML boundary independently of the color validator.
    fixture.settings.set_setting(crate::api::THEME_CUSTOM_FONT_SETTING, &json!({
        "source":"google", "family":"</StYlE><img src=x onerror=alert(2)>"
    }).to_string()).unwrap();
    fixture.settings.set_setting(crate::api::COOKIE_CONSENT_SETTING, &json!({"unclassified_script_policy":"block"}).to_string()).unwrap();
    let html = fixture.renderer.render_page("fixture", HashMap::new(), HashMap::new(), false).await.unwrap();
    assert!(!html.contains("</StYlE>"));
    assert!(!html.contains("<img src=x"));
    assert!(html.contains("\\3c /StYlE>"));
    assert!(html.contains("Safe page"));
}
