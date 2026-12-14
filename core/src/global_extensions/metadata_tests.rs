use super::*;
use crate::content_repository::SitemapPageRecord;
use std::sync::RwLock;

struct TestSettings {
    values: RwLock<HashMap<String, String>>,
}

impl TestSettings {
    fn with(values: &[(&str, &str)]) -> Self {
        Self {
            values: RwLock::new(
                values
                    .iter()
                    .map(|(key, value)| (key.to_string(), value.to_string()))
                    .collect(),
            ),
        }
    }
}

impl SettingsRepository for TestSettings {
    fn get_setting(&self, key: &str) -> Result<Option<String>> {
        Ok(self.values.read().unwrap().get(key).cloned())
    }

    fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.values
            .write()
            .unwrap()
            .insert(key.to_string(), value.to_string());
        Ok(())
    }

    fn compare_and_set_setting(
        &self,
        key: &str,
        expected_value: Option<&str>,
        value: &str,
    ) -> Result<bool> {
        let mut values = self.values.write().unwrap();
        if values.get(key).map(String::as_str) != expected_value {
            return Ok(false);
        }
        values.insert(key.to_string(), value.to_string());
        Ok(true)
    }

    fn delete_setting(&self, key: &str) -> Result<()> {
        self.values.write().unwrap().remove(key);
        Ok(())
    }

    fn list_settings(&self) -> Result<Vec<(String, String)>> {
        Ok(self
            .values
            .read()
            .unwrap()
            .iter()
            .map(|(key, value)| (key.clone(), value.clone()))
            .collect())
    }
}

struct TestContent {
    pages: Vec<(String, String, Option<String>)>,
    layouts: HashMap<String, (String, Value)>,
    sitemap_pages: Vec<SitemapPageRecord>,
}

impl ContentRepository for TestContent {
    fn create_page(&self, _: &str, _: &str, _: &Value) -> Result<()> { anyhow::bail!("unused") }
    fn get_page(&self, id: &str) -> Result<Option<(String, Value)>> { Ok(self.layouts.get(id).cloned()) }
    fn get_page_by_path(&self, _: &str) -> Result<Option<(String, Value)>> { anyhow::bail!("unused") }
    fn list_pages(&self) -> Result<Vec<(String, String, Option<String>)>> { Ok(self.pages.clone()) }
    fn list_pages_paginated(&self, _: Option<u32>, _: Option<u32>) -> Result<Vec<(String, String, Option<String>)>> { anyhow::bail!("unused") }
    fn count_pages(&self) -> Result<u64> { Ok(self.pages.len() as u64) }
    fn list_sitemap_pages(&self, limit: u32, offset: u32) -> Result<Vec<SitemapPageRecord>> {
        Ok(self.sitemap_pages.iter().skip(offset as usize).take(limit as usize).cloned().collect())
    }
    fn update_page(&self, _: &str, _: &Value) -> Result<()> { anyhow::bail!("unused") }
    fn update_page_full(&self, _: &str, _: Option<&str>, _: &Value) -> Result<u64> { anyhow::bail!("unused") }
    fn update_page_preserving_site_elements(&self, _: &str, _: Option<&str>, _: &Value, _: Option<&Value>) -> Result<u64> { anyhow::bail!("unused") }
    fn delete_page(&self, _: &str) -> Result<()> { anyhow::bail!("unused") }
    fn create_collection(&self, _: &str, _: &Value) -> Result<()> { anyhow::bail!("unused") }
    fn get_collection(&self, _: &str) -> Result<Option<Value>> { anyhow::bail!("unused") }
    fn list_collections(&self) -> Result<Vec<String>> { anyhow::bail!("unused") }
    fn create_collection_item(&self, _: &str, _: &str, _: &Value) -> Result<()> { anyhow::bail!("unused") }
    fn get_collection_item(&self, _: &str, _: &str) -> Result<Option<Value>> { anyhow::bail!("unused") }
    fn list_collection_items(&self, _: &str) -> Result<Vec<(String, Value)>> { anyhow::bail!("unused") }
    fn list_collection_items_paginated(&self, _: &str, _: Option<u32>, _: Option<u32>) -> Result<Vec<(String, Value)>> { anyhow::bail!("unused") }
    fn count_collection_items(&self, _: &str) -> Result<u64> { anyhow::bail!("unused") }
    fn update_collection_item(&self, _: &str, _: &str, _: &Value) -> Result<()> { anyhow::bail!("unused") }
    fn delete_collection_item(&self, _: &str, _: &str) -> Result<()> { anyhow::bail!("unused") }
}

struct TestBlogRepository {
    posts: Vec<Value>,
}

impl BlogMetadataRepository for TestBlogRepository {
    fn published_post(&self, slug: &str) -> Result<Option<Value>> {
        Ok(self.posts.iter().find(|post| {
            post["slug"].as_str() == Some(slug) && post["status"].as_str() == Some("published")
        }).cloned())
    }

    fn sitemap_posts(&self, limit: u32, offset: u32) -> Result<Vec<Value>> {
        Ok(self.posts.iter().skip(offset as usize).take(limit as usize).cloned().collect())
    }
}

struct TestProvider {
    paths: &'static [&'static str],
}

struct FailingMetadataProvider;
struct PrefixProvider;

impl GlobalExtensionProvider for PrefixProvider {
    fn plugin_id(&self) -> &'static str { "seo" }
    fn kinds(&self) -> &'static [GlobalExtensionKind] { &[GlobalExtensionKind::PublicRoutes] }
    fn reserved_public_prefixes(&self) -> &'static [&'static str] { &["/sitemap-"] }
}

impl GlobalExtensionProvider for FailingMetadataProvider {
    fn plugin_id(&self) -> &'static str { "seo" }
    fn kinds(&self) -> &'static [GlobalExtensionKind] { &[GlobalExtensionKind::DocumentHead] }
    fn document_metadata(&self, _: &DocumentContext<'_>) -> Result<Option<DocumentMetadata>> {
        anyhow::bail!("simulated provider failure")
    }
}

impl GlobalExtensionProvider for TestProvider {
    fn plugin_id(&self) -> &'static str {
        "seo"
    }

    fn kinds(&self) -> &'static [GlobalExtensionKind] {
        &[GlobalExtensionKind::DocumentHead, GlobalExtensionKind::PublicRoutes]
    }

    fn document_metadata(
        &self,
        _context: &DocumentContext<'_>,
    ) -> Result<Option<DocumentMetadata>> {
        Ok(Some(DocumentMetadata {
            title: Some("Plugin title".to_string()),
            description: Some("A <safe> description".to_string()),
            ..DocumentMetadata::default()
        }))
    }

    fn public_paths(&self) -> &'static [&'static str] {
        self.paths
    }
}

#[test]
fn typed_metadata_is_escaped_and_falls_back_without_a_provider() {
    let metadata = DocumentMetadata {
        title: Some("A <title>".to_string()),
        description: Some("Fish & chips".to_string()),
        canonical_url: Some("https://example.com/?a=1&b=2".to_string()),
        open_graph: Some(OpenGraphMetadata {
            site_name: Some("Example & Co".to_string()),
            locale: Some("en_US".to_string()),
            article_published_time: Some("2026-08-01T10:00:00+00:00".to_string()),
            article_modified_time: Some("2026-08-02T11:30:00+00:00".to_string()),
            ..OpenGraphMetadata::default()
        }),
        ..DocumentMetadata::default()
    };
    let html = serialize_document_metadata(Some(&metadata), Some("Fallback"));
    assert!(html.contains("<title>A &lt;title&gt;</title>"));
    assert!(html.contains("Fish &amp; chips"));
    assert!(html.contains("a=1&amp;b=2"));
    assert!(html.contains("property=\"og:site_name\" content=\"Example &amp; Co\""));
    assert!(html.contains("property=\"og:locale\" content=\"en_US\""));
    assert!(html.contains("property=\"article:published_time\" content=\"2026-08-01T10:00:00+00:00\""));
    assert!(html.contains("property=\"article:modified_time\" content=\"2026-08-02T11:30:00+00:00\""));
    assert_eq!(
        serialize_document_metadata(None, Some("Fallback")),
        "<title>Fallback</title>\n"
    );
}

#[test]
fn plugin_detection_is_structural_and_origins_are_exact() {
    let layout = serde_json::json!({
        "root": { "children": [{ "type": "block", "plugin": "blog-post" }] }
    });
    assert!(layout_uses_plugin(&layout, "blog-post"));
    assert!(!layout_uses_plugin(&layout, "blog"));
    assert!(same_origin(
        &Url::parse("https://example.com/about").unwrap(),
        &Url::parse("https://example.com").unwrap()
    ));
    assert!(!same_origin(
        &Url::parse("https://example.com.evil/about").unwrap(),
        &Url::parse("https://example.com").unwrap()
    ));
    assert!(same_origin(
        &Url::parse("https://example.com:443/about").unwrap(),
        &Url::parse("https://example.com").unwrap()
    ));
    assert!(!same_origin(
        &Url::parse("https://example.com:444/about").unwrap(),
        &Url::parse("https://example.com").unwrap()
    ));
}

#[test]
fn public_url_policy_normalizes_canonicals_and_social_images() {
    let policy = PublicUrlPolicy::new("https://example.com");
    assert_eq!(
        policy.canonical_for_path("/about/"),
        Some("https://example.com/about/".to_string())
    );
    assert_eq!(
        policy.canonical_for_path("//about///team"),
        Some("https://example.com/about/team".to_string())
    );
    assert_eq!(
        policy.normalize_canonical("https://example.com/about#team"),
        Some("https://example.com/about".to_string())
    );
    assert_eq!(
        policy.normalize_social_image("/images/card.jpg#preview"),
        Some("https://example.com/images/card.jpg".to_string())
    );
    assert!(policy.normalize_social_image("//evil.example/card.jpg").is_none());
    assert!(policy
        .normalize_social_image("https://user:secret@example.com/card.jpg")
        .is_none());
}

#[test]
fn blog_content_adapter_maps_all_overrides_and_fallbacks() {
    let metadata = blog_post_metadata(&serde_json::json!({
        "title": "Post title",
        "excerpt": "Post excerpt",
        "featured_image": "/featured.jpg",
        "seo_title": "Search title",
        "seo_description": "Search description",
        "canonical_url": "https://example.com/blog/post",
        "social_title": "Social title",
        "social_description": "Social description",
        "social_image": "/social.jpg",
        "seo_index": false,
        "seo_follow": false,
        "published_at": "2026-08-01T10:00:00Z",
        "updated_at": 1785668400
    }));
    assert_eq!(metadata.kind.as_deref(), Some("article"));
    assert_eq!(metadata.title.as_deref(), Some("Search title"));
    assert_eq!(metadata.description.as_deref(), Some("Search description"));
    assert_eq!(metadata.social_title.as_deref(), Some("Social title"));
    assert_eq!(
        metadata.social_description.as_deref(),
        Some("Social description")
    );
    assert_eq!(metadata.social_image.as_deref(), Some("/social.jpg"));
    assert_eq!(metadata.index, Some(false));
    assert_eq!(metadata.follow, Some(false));
    assert_eq!(metadata.published_time.as_deref(), Some("2026-08-01T10:00:00+00:00"));
    assert!(metadata.modified_time.as_deref().is_some_and(|value| value.ends_with("+00:00")));

    let fallback = blog_post_metadata(&serde_json::json!({
        "title": "Post title",
        "excerpt": "Post excerpt",
        "featured_image": "/featured.jpg"
    }));
    assert_eq!(fallback.title.as_deref(), Some("Post title"));
    assert_eq!(fallback.description.as_deref(), Some("Post excerpt"));
    assert_eq!(fallback.social_image.as_deref(), Some("/featured.jpg"));
}

#[test]
fn blog_sitemap_adapter_honors_controls_and_canonical_origin() {
    let entry = blog_sitemap_entry(
        &serde_json::json!({
            "status": "published",
            "slug": "hello",
            "canonical_url": "https://example.com/articles/hello",
            "sitemap_priority": 0.8,
            "change_frequency": "weekly",
            "updated_at": "2026-08-03T12:00:00Z"
        }),
        "/blog/:slug",
        "https://example.com",
    )
    .unwrap();
    assert_eq!(entry.location, "https://example.com/articles/hello");
    assert_eq!(entry.priority, Some(0.8));
    assert_eq!(entry.change_frequency.as_deref(), Some("weekly"));
    assert_eq!(entry.last_modified.as_deref(), Some("2026-08-03T12:00:00+00:00"));

    let external = blog_sitemap_entry(
        &serde_json::json!({
            "status": "published",
            "slug": "hello",
            "canonical_url": "https://outside.example/hello"
        }),
        "/blog/:slug",
        "https://example.com",
    )
    .unwrap();
    assert_eq!(external.location, "https://example.com/blog/hello");
    assert!(blog_sitemap_entry(
        &serde_json::json!({ "status": "draft", "slug": "draft" }),
        "/blog/:slug",
        "https://example.com"
    )
    .is_none());
}

#[test]
fn sitemap_xml_writer_emits_lastmod_and_enforces_byte_limit() {
    let entry = SitemapEntry {
        location: "https://example.com/a&b".to_string(),
        last_modified: Some("2026-08-03".to_string()),
        priority: Some(0.7),
        change_frequency: Some("weekly".to_string()),
    };
    let mut writer = BoundedXmlWriter::new(512);
    writer.push_url(&entry).unwrap();
    let xml = writer.finish();
    assert!(xml.contains("<loc>https://example.com/a&amp;b</loc>"));
    assert!(xml.contains("<lastmod>2026-08-03</lastmod>"));

    let mut writer = BoundedXmlWriter::new(8);
    assert!(writer.push_url(&entry).is_err());
}

#[test]
fn sitemap_builder_creates_an_index_and_bounded_shards() {
    let entries = (0..50_001)
        .map(|index| SitemapEntry {
            location: format!("https://example.com/page-{index}"),
            last_modified: None,
            priority: None,
            change_frequency: None,
        })
        .collect();
    let documents = build_sitemap_documents("https://example.com", entries).unwrap();
    assert_eq!(documents.len(), 3);
    let index = &documents["/sitemap.xml"].body;
    assert!(index.contains("<sitemapindex"));
    assert!(index.contains("https://example.com/sitemap-1.xml"));
    assert!(index.contains("https://example.com/sitemap-2.xml"));
    assert!(documents["/sitemap-1.xml"].body.len() <= SITEMAP_MAX_BYTES);
    assert!(documents["/sitemap-2.xml"].body.len() <= SITEMAP_MAX_BYTES);
}

#[test]
fn dynamic_blog_provider_resolves_article_metadata_from_route_context() {
    let content = Arc::new(TestContent {
        pages: Vec::new(),
        layouts: HashMap::new(),
        sitemap_pages: Vec::new(),
    });
    let provider = Arc::new(BlogContentMetadataProvider {
        content_db: content.clone(),
        blog_db: Arc::new(TestBlogRepository {
            posts: vec![serde_json::json!({
                "slug": "hello",
                "status": "published",
                "title": "Hello",
                "seo_title": "Hello search",
                "social_title": "Hello social",
                "published_at": "2026-08-01T10:00:00Z"
            })],
        }),
    });
    let layout = serde_json::json!({
        "root": { "children": [{ "type": "block", "plugin": "blog-post" }] }
    });
    let route_params = HashMap::from([("slug".to_string(), "hello".to_string())]);
    let metadata = provider
        .resolve(&DocumentContext {
            layout: &layout,
            page_path: "/blog/:slug",
            route_params: &route_params,
            preview_mode: false,
        })
        .unwrap()
        .unwrap();
    assert_eq!(metadata.kind.as_deref(), Some("article"));
    assert_eq!(metadata.title.as_deref(), Some("Hello search"));
    assert_eq!(metadata.social_title.as_deref(), Some("Hello social"));
    assert_eq!(metadata.published_time.as_deref(), Some("2026-08-01T10:00:00+00:00"));

    let settings_json = serde_json::json!({
        "site_url": "https://example.com",
        "site_name": "Example"
    });
    let extension = SeoExtension {
        content_db: content,
        settings_db: Arc::new(TestSettings::with(&[(
            crate::api::SEO_SETTING,
            &settings_json.to_string(),
        )])),
        content_providers: vec![provider],
        sitemap_cache: Mutex::new(None),
    };
    let document = extension
        .document_metadata(&DocumentContext {
            layout: &layout,
            page_path: "/blog/:slug",
            route_params: &route_params,
            preview_mode: false,
        })
        .unwrap()
        .unwrap();
    let html = serialize_document_metadata(Some(&document), None);
    assert!(html.contains("<title>Hello search</title>"));
    assert!(html.contains("property=\"og:type\" content=\"article\""));
    assert!(html.contains("property=\"article:published_time\""));
    assert!(html.contains("https://example.com/blog/hello"));
}

#[test]
fn metadata_composition_uses_configured_origin_and_emits_each_tag_once() {
    let settings_json = serde_json::json!({
        "site_name": "Example",
        "site_url": "https://example.com",
        "locale": "en_US"
    });
    let extension = SeoExtension {
        content_db: Arc::new(TestContent {
            pages: Vec::new(),
            layouts: HashMap::new(),
            sitemap_pages: Vec::new(),
        }),
        settings_db: Arc::new(TestSettings::with(&[(
            crate::api::SEO_SETTING,
            &settings_json.to_string(),
        )])),
        content_providers: Vec::new(),
        sitemap_cache: Mutex::new(None),
    };
    let layout = serde_json::json!({
        "title": "About",
        "seo": { "description": "About the company" }
    });
    let metadata = extension
        .document_metadata(&DocumentContext {
            layout: &layout,
            page_path: "/about",
            route_params: &HashMap::new(),
            preview_mode: false,
        })
        .unwrap()
        .unwrap();
    let html = serialize_document_metadata(Some(&metadata), None);
    assert_eq!(html.matches("<title>").count(), 1);
    assert_eq!(html.matches("rel=\"canonical\"").count(), 1);
    assert_eq!(html.matches("property=\"og:url\"").count(), 1);
    assert!(html.contains("https://example.com/about"));
    assert!(!html.contains("spoofed.example"));
}

#[test]
fn sitemap_composition_includes_eligible_content_and_response_metadata() {
    let settings_json = serde_json::json!({
        "site_url": "https://example.com",
        "sitemap_enabled": true
    });
    let settings = Arc::new(TestSettings::with(&[(
        crate::api::SEO_SETTING,
        &settings_json.to_string(),
    )]));
    let content = Arc::new(TestContent {
        pages: vec![("blog".to_string(), "/blog/:slug".to_string(), None)],
        layouts: HashMap::from([(
            "blog".to_string(),
            (
                "/blog/:slug".to_string(),
                serde_json::json!({ "root": { "plugin": "blog-post" } }),
            ),
        )]),
        sitemap_pages: vec![SitemapPageRecord {
            path: "/about".to_string(),
            seo: Some(serde_json::json!({ "change_frequency": "monthly", "sitemap_priority": 0.6 })),
            updated_at: 1_753_660_800,
        }],
    });
    let extension = SeoExtension {
        content_db: content.clone(),
        settings_db: settings,
        content_providers: vec![Arc::new(BlogContentMetadataProvider {
            content_db: content,
            blog_db: Arc::new(TestBlogRepository {
                posts: vec![
                    serde_json::json!({ "slug": "published", "status": "published", "updated_at": "2026-08-01T10:00:00Z" }),
                    serde_json::json!({ "slug": "draft", "status": "draft" }),
                    serde_json::json!({ "slug": "hidden", "status": "published", "seo_index": false }),
                    serde_json::json!({ "slug": "excluded", "status": "published", "include_in_sitemap": false })
                ],
            }),
        })],
        sitemap_cache: Mutex::new(None),
    };
    let response = extension.render_public_route("/sitemap.xml").unwrap().unwrap();
    assert_eq!(response.status, StatusCode::OK);
    assert_eq!(response.content_type, "application/xml; charset=utf-8");
    assert!(response.cache_control.contains("max-age=300"));
    assert!(response.etag.as_deref().is_some_and(|etag| etag.starts_with('"')));
    assert!(response.body.contains("https://example.com/about"));
    assert!(response.body.contains("https://example.com/blog/published"));
    assert!(response.body.contains("<lastmod>"));
    assert!(!response.body.contains("/blog/draft"));
    assert!(!response.body.contains("/blog/hidden"));
    assert!(!response.body.contains("/blog/excluded"));
}

#[test]
fn registration_rejects_reserved_and_conflicting_routes() {
    let settings: Arc<dyn SettingsRepository> = Arc::new(TestSettings::with(&[]));
    let plugins = Arc::new(PluginRegistry::new("../plugins").unwrap());
    let mut registry = GlobalExtensionRegistry::new(settings, plugins, Vec::new());
    assert!(registry
        .register(Arc::new(TestProvider { paths: &["/robots.txt"] }))
        .is_ok());
    assert!(registry
        .register(Arc::new(TestProvider { paths: &["/robots.txt"] }))
        .is_err());

    let settings: Arc<dyn SettingsRepository> = Arc::new(TestSettings::with(&[]));
    let plugins = Arc::new(PluginRegistry::new("../plugins").unwrap());
    let mut registry = GlobalExtensionRegistry::new(
        settings,
        plugins,
        vec!["/sitemap-2.xml".to_string()],
    );
    assert!(registry.register(Arc::new(PrefixProvider)).is_err());

    let settings: Arc<dyn SettingsRepository> = Arc::new(TestSettings::with(&[]));
    let plugins = Arc::new(PluginRegistry::new("../plugins").unwrap());
    let mut registry = GlobalExtensionRegistry::new(settings, plugins, Vec::new());
    assert!(registry
        .register(Arc::new(TestProvider { paths: &["/api/private"] }))
        .is_err());
    assert!(registry
        .register(Arc::new(TestProvider { paths: &["/admin"] }))
        .is_err());

    let settings: Arc<dyn SettingsRepository> = Arc::new(TestSettings::with(&[]));
    let plugins = Arc::new(PluginRegistry::new("../plugins").unwrap());
    let mut registry = GlobalExtensionRegistry::new(
        settings,
        plugins,
        vec!["/robots.txt".to_string()],
    );
    assert!(registry
        .register(Arc::new(TestProvider { paths: &["/robots.txt"] }))
        .is_err());
}

#[tokio::test]
async fn manifest_and_lifecycle_gate_provider_output() {
    let settings = Arc::new(TestSettings::with(&[
        (
            crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING,
            "[]",
        ),
        (crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING, "[]"),
    ]));
    let plugins = Arc::new(PluginRegistry::new("../plugins").unwrap());
    plugins.load_manifests().await.unwrap();
    let mut registry =
        GlobalExtensionRegistry::new(settings.clone(), plugins, Vec::new());
    registry
        .register(Arc::new(TestProvider { paths: &["/robots.txt"] }))
        .unwrap();
    let layout = serde_json::json!({ "title": "Fallback" });
    let context = DocumentContext {
        layout: &layout,
        page_path: "/",
        route_params: &HashMap::new(),
        preview_mode: false,
    };
    let absent = registry
        .render_document_head(&context, Some("Fallback"))
        .await
        .unwrap();
    assert_eq!(absent, "<title>Fallback</title>\n");
    assert!(registry.render_public_route("/robots.txt").await.unwrap().is_none());

    settings
        .set_setting(crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING, "[\"seo\"]")
        .unwrap();
    let enabled = registry
        .render_document_head(&context, Some("Fallback"))
        .await
        .unwrap();
    assert!(enabled.contains("Plugin title"));
    assert!(enabled.contains("A &lt;safe&gt; description"));

    settings
        .set_setting(
            crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING,
            "[\"seo\"]",
        )
        .unwrap();
    let disabled = registry
        .render_document_head(&context, Some("Fallback"))
        .await
        .unwrap();
    assert_eq!(disabled, "<title>Fallback</title>\n");
    assert!(registry
        .render_public_route("/robots.txt")
        .await
        .unwrap()
        .is_none());

    settings
        .set_setting(crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING, "[]")
        .unwrap();
    settings
        .set_setting(crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING, "[]")
        .unwrap();
    let uninstalled = registry
        .render_document_head(&context, Some("Fallback"))
        .await
        .unwrap();
    assert_eq!(uninstalled, "<title>Fallback</title>\n");
    assert!(registry.render_public_route("/robots.txt").await.unwrap().is_none());
}

#[tokio::test]
async fn metadata_provider_failure_degrades_to_the_safe_page_title() {
    let settings = Arc::new(TestSettings::with(&[
        (crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING, "[\"seo\"]"),
        (crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING, "[]"),
    ]));
    let plugins = Arc::new(PluginRegistry::new("../plugins").unwrap());
    plugins.load_manifests().await.unwrap();
    let mut registry = GlobalExtensionRegistry::new(settings, plugins, Vec::new());
    registry.register(Arc::new(FailingMetadataProvider)).unwrap();
    let layout = serde_json::json!({ "title": "Safe title" });
    let html = registry
        .render_document_head(
            &DocumentContext {
                layout: &layout,
                page_path: "/",
                route_params: &HashMap::new(),
                preview_mode: false,
            },
            Some("Safe title"),
        )
        .await
        .unwrap();
    assert_eq!(html, "<title>Safe title</title>\n");
}

#[tokio::test]
async fn seo_install_disable_and_uninstall_control_real_public_output() {
    let seo_json = serde_json::json!({
        "site_name": "Example",
        "site_url": "https://example.com"
    });
    let settings = Arc::new(TestSettings::with(&[
        (crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING, "[]"),
        (crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING, "[]"),
        (crate::api::SEO_SETTING, &seo_json.to_string()),
    ]));
    let plugins = Arc::new(PluginRegistry::new("../plugins").unwrap());
    plugins.load_manifests().await.unwrap();
    let content = Arc::new(TestContent {
        pages: Vec::new(),
        layouts: HashMap::new(),
        sitemap_pages: Vec::new(),
    });
    let mut registry = GlobalExtensionRegistry::new(settings.clone(), plugins, Vec::new());
    registry
        .register(Arc::new(SeoExtension {
            content_db: content,
            settings_db: settings.clone(),
            content_providers: Vec::new(),
            sitemap_cache: Mutex::new(None),
        }))
        .unwrap();
    assert!(registry.claims_public_path("/sitemap-2.xml"));
    let layout = serde_json::json!({ "title": "Home" });
    let context = DocumentContext {
        layout: &layout,
        page_path: "/",
        route_params: &HashMap::new(),
        preview_mode: false,
    };

    assert_eq!(registry.render_document_head(&context, Some("Home")).await.unwrap(), "<title>Home</title>\n");
    assert!(registry.render_public_route("/robots.txt").await.unwrap().is_none());
    settings.set_setting(crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING, "[\"seo\"]").unwrap();
    assert!(registry.render_document_head(&context, Some("Home")).await.unwrap().contains("Home | Example"));
    assert_eq!(registry.render_public_route("/robots.txt").await.unwrap().unwrap().status, StatusCode::OK);
    settings.set_setting(crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING, "[\"seo\"]").unwrap();
    assert!(registry.render_public_route("/robots.txt").await.unwrap().is_none());
    settings.set_setting(crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING, "[]").unwrap();
    settings.set_setting(crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING, "[]").unwrap();
    assert_eq!(registry.render_document_head(&context, Some("Home")).await.unwrap(), "<title>Home</title>\n");
    assert!(registry.render_public_route("/sitemap.xml").await.unwrap().is_none());
}
#[tokio::test]
async fn core_identity_and_page_browser_title_work_with_and_without_seo() {
    for seo_enabled in [false, true] {
        let settings = Arc::new(TestSettings::with(&[
            (crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING, if seo_enabled { "[\"seo\"]" } else { "[]" }),
            (crate::api::SEO_SETTING, r#"{"site_name":"Legacy site","title_template":"%page% | %site%"}"#),
            (crate::site_identity::SETTING_KEY, r#"{"title":"Website & <brand>","favicon_url":"/uploads/icon.ico?v=1&size=32"}"#),
        ]));
        let plugins = Arc::new(PluginRegistry::new("../plugins").unwrap());
        plugins.load_manifests().await.unwrap();
        let mut registry = GlobalExtensionRegistry::new(settings.clone(), plugins, Vec::new());
        registry.register(Arc::new(SeoExtension {
            content_db: Arc::new(TestContent { pages: Vec::new(), layouts: HashMap::new(), sitemap_pages: Vec::new() }),
            settings_db: settings.clone(), content_providers: Vec::new(), sitemap_cache: Mutex::new(None),
        })).unwrap();
        for preview_mode in [false, true] {
            let mut layout = serde_json::json!({"title":"Working label","browser_title":"Page <tab> & \"name\"","seo":{"title":"Search title"}});
            let params = HashMap::new();
            let html = registry.render_document_head(&DocumentContext { layout: &layout, page_path: "/", route_params: &params, preview_mode }, Some("Working label")).await.unwrap();
            assert_eq!(html.matches("<title>").count(), 1);
            assert!(html.contains("<title>Page &lt;tab&gt; &amp; &quot;name&quot;</title>"), "{html}");
            assert!(html.contains("<link rel=\"icon\" href=\"/uploads/icon.ico?v=1&amp;size=32\">"));
            layout.as_object_mut().unwrap().remove("browser_title");
            let html = registry.render_document_head(&DocumentContext { layout: &layout, page_path: "/", route_params: &params, preview_mode }, Some("Working label")).await.unwrap();
            assert!(html.contains(if seo_enabled { "<title>Search title</title>" } else { "<title>Website &amp; &lt;brand&gt;</title>" }), "{html}");
            layout.as_object_mut().unwrap().remove("seo");
            let html = registry.render_document_head(&DocumentContext { layout: &layout, page_path: "/", route_params: &params, preview_mode }, Some("Working label")).await.unwrap();
            assert!(html.contains("<title>Website &amp; &lt;brand&gt;</title>"), "{html}");
            assert!(!html.contains("Website &amp; &lt;brand&gt; | Legacy site"));
        }
        settings.delete_setting(crate::site_identity::SETTING_KEY).unwrap();
        let layout = serde_json::json!({"title":"Working label"});
        let html = registry.render_document_head(&DocumentContext { layout: &layout, page_path:"/", route_params:&HashMap::new(), preview_mode:false }, Some("Working label")).await.unwrap();
        assert!(html.contains(if seo_enabled { "<title>Working label | Legacy site</title>" } else { "<title>Working label</title>" }), "{html}");
        assert!(!html.contains("rel=\"icon\""));
    }
}

#[tokio::test]
async fn core_content_title_wins_over_browser_and_identity_even_without_seo() {
    let settings = Arc::new(TestSettings::with(&[(crate::site_identity::SETTING_KEY, r#"{"title":"Website","favicon_url":"https://example.com/favicon.png"}"#)]));
    let plugins = Arc::new(PluginRegistry::new("../plugins").unwrap());
    let mut registry = GlobalExtensionRegistry::new(settings, plugins, Vec::new());
    registry.content_providers.push(Arc::new(BlogContentMetadataProvider {
        content_db: Arc::new(TestContent { pages:Vec::new(), layouts:HashMap::new(), sitemap_pages:Vec::new() }),
        blog_db: Arc::new(TestBlogRepository { posts: vec![serde_json::json!({ "slug":"hello", "status":"published", "title":"Article & <title>" })] }),
    }));
    let layout = serde_json::json!({"title":"Blog template", "browser_title":"Browser title", "root":{"plugin":"blog-post"}});
    let params = HashMap::from([("slug".to_string(),"hello".to_string())]);
    let html = registry.render_document_head(&DocumentContext { layout:&layout, page_path:"/blog/:slug", route_params:&params, preview_mode:false }, Some("Blog template")).await.unwrap();
    assert_eq!(html.matches("<title>").count(),1);
    assert!(html.contains("<title>Article &amp; &lt;title&gt;</title>"), "{html}");
    assert!(html.contains("rel=\"icon\""));
}

#[tokio::test]
async fn identity_read_failure_preserves_legacy_public_page_head() {
    struct UnavailableSettings;
    impl SettingsRepository for UnavailableSettings {
        fn get_setting(&self, _: &str) -> Result<Option<String>> { anyhow::bail!("settings unavailable") }
        fn set_setting(&self, _: &str, _: &str) -> Result<()> { anyhow::bail!("unused") }
        fn compare_and_set_setting(&self, _: &str, _: Option<&str>, _: &str) -> Result<bool> { anyhow::bail!("unused") }
        fn delete_setting(&self, _: &str) -> Result<()> { anyhow::bail!("unused") }
        fn list_settings(&self) -> Result<Vec<(String, String)>> { anyhow::bail!("unused") }
    }
    let registry = GlobalExtensionRegistry::new(Arc::new(UnavailableSettings), Arc::new(PluginRegistry::new("../plugins").unwrap()), Vec::new());
    let layout = serde_json::json!({"title":"Legacy page"});
    let html = registry.render_document_head(&DocumentContext { layout:&layout, page_path:"/", route_params:&HashMap::new(), preview_mode:false }, Some("Legacy page")).await.unwrap();
    assert_eq!(html, "<title>Legacy page</title>\n");
}
