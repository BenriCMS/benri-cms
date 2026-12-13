mod fonts;

use anyhow::Result;
use futures::future::join_all;
use serde_json::Value;
use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, HashSet};
use std::hash::{Hash, Hasher};
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use crate::content_repository::ContentRepository;
use crate::global_extensions::{DocumentContext, GlobalExtensionRegistry};
use crate::plugin::{PluginContext, PluginRegistry};
use crate::plugin_repository::PluginRepository;
use crate::settings_repository::SettingsRepository;
use crate::theme::ThemeRegistry;

const SITE_NAVIGATION_SETTING: &str = "site_navigation";
const SITE_FOOTER_SETTING: &str = "site_footer_block";
const COOKIE_CONSENT_PLUGIN: &str = "cookie-consent";

const PAGE_BASE_CSS: &str = r#"
:root {
  --theme-primary: #2563eb;
  --theme-secondary: #7c3aed;
  --theme-accent: #06b6d4;
  --theme-background: #ffffff;
  --theme-surface: #f8fafc;
  --theme-surface-elevated: #ffffff;
  --theme-text: #0f172a;
  --theme-text-muted: #64748b;
  --theme-border: #e2e8f0;
  --theme-error: #dc2626;
  --theme-success: #16a34a;
  --theme-warning: #d97706;
  --theme-font-heading: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --theme-font-body: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --theme-font-mono: ui-monospace, SFMono-Regular, "SF Mono", Consolas, "Liberation Mono", monospace;
  --theme-spacing-xs: 0.25rem;
  --theme-spacing-sm: 0.5rem;
  --theme-spacing-md: 1rem;
  --theme-spacing-lg: 1.5rem;
  --theme-spacing-xl: 2.5rem;
  --theme-spacing-2xl: 4rem;
  --theme-spacing-3xl: 6rem;
}
"#;

const PAGE_CONTENT_CSS: &str = r#"
.page-content {
  width: 100%;
  max-width: 1280px;
  margin-inline: auto;
  box-sizing: border-box;
}
"#;

// Global cache for minified scripts (hash of original -> minified)
static SCRIPT_CACHE: std::sync::LazyLock<RwLock<HashMap<u64, String>>> =
    std::sync::LazyLock::new(|| RwLock::new(HashMap::new()));

/// Cache entry for rendered pages
struct PageCacheEntry {
    html: String,
    rendered_at: Instant,
}

/// Page render cache with TTL-based expiration and size limit
pub struct PageCache {
    entries: RwLock<HashMap<u64, PageCacheEntry>>,
    generation: std::sync::atomic::AtomicU64,
    ttl: Duration,
    max_entries: usize,
}

impl PageCache {
    pub fn new(ttl_secs: u64) -> Self {
        Self {
            entries: RwLock::new(HashMap::new()),
            generation: std::sync::atomic::AtomicU64::new(0),
            ttl: Duration::from_secs(ttl_secs),
            max_entries: 1000, // Limit cache to 1000 pages
        }
    }

    fn generation(&self) -> u64 {
        self.generation.load(std::sync::atomic::Ordering::Acquire)
    }

    /// Generate cache key from page_id, route params, and query params
    fn cache_key(
        page_id: &str,
        route_params: &HashMap<String, String>,
        query_params: &HashMap<String, String>,
    ) -> u64 {
        let mut hasher = DefaultHasher::new();
        page_id.hash(&mut hasher);

        // Sort params for consistent hashing
        let mut route_items: Vec<_> = route_params.iter().collect();
        route_items.sort_by_key(|(k, _)| *k);
        for (k, v) in route_items {
            k.hash(&mut hasher);
            v.hash(&mut hasher);
        }

        let mut query_items: Vec<_> = query_params.iter().collect();
        query_items.sort_by_key(|(k, _)| *k);
        for (k, v) in query_items {
            k.hash(&mut hasher);
            v.hash(&mut hasher);
        }

        hasher.finish()
    }

    /// Try to get cached page if not expired
    pub fn get(
        &self,
        page_id: &str,
        route_params: &HashMap<String, String>,
        query_params: &HashMap<String, String>,
    ) -> Option<String> {
        let key = Self::cache_key(page_id, route_params, query_params);
        let entries = self.entries.read().ok()?;

        if let Some(entry) = entries.get(&key) {
            if entry.rendered_at.elapsed() < self.ttl {
                return Some(entry.html.clone());
            }
        }
        None
    }

    /// Store rendered page in cache
    pub fn set(
        &self,
        page_id: &str,
        route_params: &HashMap<String, String>,
        query_params: &HashMap<String, String>,
        html: String,
        generation: u64,
    ) {
        let key = Self::cache_key(page_id, route_params, query_params);
        if let Ok(mut entries) = self.entries.write() {
            // Invalidation and publication share this lock. A render paused at
            // any await cannot publish an older document after a page save.
            if self.generation() != generation { return; }
            // Evict expired entries if cache is getting full
            if entries.len() >= self.max_entries {
                self.evict_expired_entries(&mut entries);
            }

            // If still full, remove oldest entries
            if entries.len() >= self.max_entries {
                let oldest_keys: Vec<u64> = entries
                    .iter()
                    .map(|(k, v)| (*k, v.rendered_at))
                    .collect::<Vec<_>>()
                    .into_iter()
                    .take(self.max_entries / 4) // Remove 25% oldest
                    .map(|(k, _)| k)
                    .collect();

                for key in oldest_keys {
                    entries.remove(&key);
                }
            }

            entries.insert(
                key,
                PageCacheEntry {
                    html,
                    rendered_at: Instant::now(),
                },
            );
        }
    }

    /// Remove expired entries from cache
    fn evict_expired_entries(&self, entries: &mut HashMap<u64, PageCacheEntry>) {
        let expired_keys: Vec<u64> = entries
            .iter()
            .filter(|(_, v)| v.rendered_at.elapsed() >= self.ttl)
            .map(|(k, _)| *k)
            .collect();

        for key in expired_keys {
            entries.remove(&key);
        }
    }

    /// Invalidate all cache entries (call when pages are modified)
    pub fn invalidate_all(&self) {
        if let Ok(mut entries) = self.entries.write() {
            self.generation.fetch_add(1, std::sync::atomic::Ordering::Release);
            entries.clear();
        }
    }

    /// Invalidate specific page entries
    /// Note: Currently falls back to invalidate_all since cache keys are hashed
    #[allow(dead_code)]
    pub fn invalidate_page(&self, _page_id: &str) {
        // Since cache key is a hash of (page_id, params), targeted invalidation
        // would require maintaining a reverse index. For now, clear all entries.
        self.invalidate_all();
    }
}

// Render plan - built synchronously, executed asynchronously
// Uses Arc<Value> for blocks to avoid cloning JSON data
#[derive(Debug, Clone)]
enum RenderPlan {
    Container {
        opening: String,
        closing: String,
        children: Vec<RenderPlan>,
    },
    Block {
        node: Arc<Value>,
    },
}

pub struct Renderer {
    content_db: Arc<dyn ContentRepository>,
    plugin_db: Arc<dyn PluginRepository>,
    settings_db: Arc<dyn SettingsRepository>,
    plugin_registry: Arc<PluginRegistry>,
    theme_registry: Arc<ThemeRegistry>,
    global_extensions: Arc<GlobalExtensionRegistry>,
    page_cache: PageCache,
}

impl Renderer {
    pub fn new(
        content_db: Arc<dyn ContentRepository>,
        plugin_db: Arc<dyn PluginRepository>,
        settings_db: Arc<dyn SettingsRepository>,
        plugin_registry: Arc<PluginRegistry>,
        theme_registry: Arc<ThemeRegistry>,
        global_extensions: Arc<GlobalExtensionRegistry>,
    ) -> Self {
        Self {
            content_db,
            plugin_db,
            settings_db,
            plugin_registry,
            theme_registry,
            global_extensions,
            // Cache pages for 60 seconds by default
            page_cache: PageCache::new(60),
        }
    }

    /// Invalidate page cache (call when pages are modified)
    pub fn invalidate_cache(&self) {
        self.page_cache.invalidate_all();
    }

    /// Invalidate specific page from cache
    pub fn invalidate_page(&self, _page_id: &str) {
        // Currently invalidates all pages; in production, use page_id for targeted invalidation
        self.page_cache.invalidate_all();
    }

    pub async fn render_page(
        &self,
        page_id: &str,
        route_params: HashMap<String, String>,
        query_params: HashMap<String, String>,
        preview_mode: bool,
    ) -> Result<String> {
        tracing::debug!(
            "render_page: page_id={}, preview_mode={}",
            page_id,
            preview_mode
        );

        // A render started before a theme reload may finish afterwards. Keep its
        // result in the old revision so it cannot repopulate the current cache.
        let generation = self.page_cache.generation();
        let cache_id = format!("{}:{generation}:{page_id}", self.theme_registry.revision());

        // Try cache first (only for non-preview requests)
        if !preview_mode {
            if let Some(cached_html) = self.page_cache.get(&cache_id, &route_params, &query_params)
            {
                tracing::debug!("render_page: cache hit for page_id={}", page_id);
                return Ok(cached_html);
            }
        }

        // Load page layout
        let (page_path, layout) = self
            .content_db
            .get_page(page_id)?
            .ok_or_else(|| anyhow::anyhow!("Page not found: {}", page_id))?;

        tracing::debug!(
            "Page layout loaded, has root: {}",
            layout.get("root").is_some()
        );

        // Render layout
        let html = self
            .render_layout(
                &layout,
                &page_path,
                route_params.clone(),
                query_params.clone(),
                preview_mode,
                None,
            )
            .await?;

        tracing::debug!("Page rendered, HTML length: {}", html.len());

        // Cache the result (only for non-preview requests)
        if !preview_mode {
            self.page_cache
                .set(&cache_id, &route_params, &query_params, html.clone(), generation);
        }

        Ok(html)
    }

    /// Render submitted editor state without saving pages or site-element settings.
    pub async fn render_unsaved_preview(
        &self,
        page_id: &str,
        page_path: &str,
        layout: &Value,
        site_elements: Option<&Value>,
    ) -> Result<String> {
        self.content_db
            .get_page(page_id)?
            .ok_or_else(|| anyhow::anyhow!("Page not found"))?;
        self.render_layout(
            layout,
            page_path,
            HashMap::new(),
            HashMap::new(),
            true,
            site_elements,
        )
        .await
    }

    async fn render_layout(
        &self,
        layout: &Value,
        page_path: &str,
        route_params: HashMap<String, String>,
        query_params: HashMap<String, String>,
        preview_mode: bool,
        site_elements: Option<&Value>,
    ) -> Result<String> {
        // Pre-allocate HTML buffer (typical page ~16KB)
        let mut html = String::with_capacity(16384);
        // Compatibility with page-local navigation/footer saved during the earlier preview.
        let localized_elements = layout.get("localization").and_then(|value| value.get("site_elements"));
        let site_elements = site_elements.or(localized_elements);
        let mut navigation_data =
            match site_elements.and_then(|elements| elements.get("navigation")) {
                Some(navigation) => navigation.clone(),
                None => self
                    .settings_db
                    .get_setting(SITE_NAVIGATION_SETTING)?
                    .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
                    .unwrap_or_else(|| serde_json::json!({})),
            };
        if !navigation_data.is_object() {
            navigation_data = serde_json::json!({});
        }
        navigation_data["appearance_language"] =
            Value::String(crate::site_identity::page_language(layout).to_string());
        let appearance = crate::site_appearance::resolve_navigation(&navigation_data, layout);
        if let Some(settings) = appearance.get("appearance") {
            navigation_data["appearance"] = settings.clone();
        }

        // Collect all plugins used in this layout for theme CSS
        let mut used_plugins = HashSet::new();
        let hide_navigation = layout
            .get("hideNavigation")
            .and_then(|value| value.as_bool())
            .unwrap_or(false);
        let hide_footer = layout
            .get("hideFooter")
            .and_then(|value| value.as_bool())
            .unwrap_or(false);

        if let Some(root) = layout.get("root") {
            self.collect_plugins_from_node(root, &mut used_plugins);
        }
        if !hide_navigation && self.plugin_registry.get_plugin("nav-bar").await.is_some() {
            used_plugins.insert("nav-bar".to_string());
        }
        if !hide_footer && self.plugin_registry.get_plugin("footer").await.is_some() {
            used_plugins.insert("footer".to_string());
        }
        if self.cookie_consent_is_installed()
            && self
                .plugin_registry
                .get_manifest(COOKIE_CONSENT_PLUGIN)
                .await
                .is_some()
        {
            used_plugins.insert(COOKIE_CONSENT_PLUGIN.to_string());
        }
        let plugin_ids: Vec<&str> = used_plugins.iter().map(|s| s.as_str()).collect();

        // Start HTML document
        let language = crate::site_identity::page_language(layout);
        html.push_str(&format!("<!DOCTYPE html>\n<html lang=\"{}\">\n<head>\n", escape_html(&language)));
        html.push_str("<meta charset=\"UTF-8\">\n");
        let dark_theme = self.theme_registry.get_theme("dark-theme").await;
        html.push_str(&crate::site_appearance::render_head(&appearance, dark_theme.as_ref().map(|theme| &theme.config.colors)));
        html.push_str(
            "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n",
        );

        if self.cookie_consent_is_installed() {
            let consent_settings = self
                .settings_db
                .get_setting(crate::api::COOKIE_CONSENT_SETTING)?
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
                .unwrap_or_else(crate::api::cookie_consent_defaults);
            let version = consent_settings
                .get("consent_version")
                .and_then(Value::as_u64)
                .unwrap_or(1);
            let expiry_days = consent_settings
                .get("expiry_days")
                .and_then(Value::as_u64)
                .unwrap_or(180)
                .clamp(1, 730);
            let cookie_name = consent_settings
                .get("cookie_name")
                .and_then(Value::as_str)
                .filter(|name| {
                    !name.is_empty()
                        && name.len() <= 80
                        && name
                            .chars()
                            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
                })
                .unwrap_or("cms_cookie_consent");
            html.push_str("<script>(function(){var k='");
            html.push_str(cookie_name);
            html.push_str("',p=document.cookie.split('; ').find(function(v){return v.indexOf(k+'=')===0}),c={necessary:true},d=");
            html.push_str(&expiry_days.to_string());
            html.push_str(";if(p)try{var x=JSON.parse(decodeURIComponent(p.slice(k.length+1))),v=x.categories,t=Date.parse(x.updatedAt),n=Date.now();if(x.version===");
            html.push_str(&version.to_string());
            html.push_str("&&(x.schema===undefined||x.schema===1)&&Number.isFinite(t)&&t<=n+3e5&&n-t<=864e5*d&&v&&v.necessary===true&&['analytics','marketing','preferences'].every(function(k){return v[k]===undefined||typeof v[k]==='boolean'}))c=v}catch(e){}window.__cmsConsentEarly=c;window.cmsConsent=window.cmsConsent||{has:function(k){return k==='necessary'||!!c[k]},get:function(){return c}};window.dispatchEvent(new CustomEvent('cms:consent-early',{detail:c}))})();</script>\n");
            html.push_str(&self.render_consent_integrations("head")?);
        }

        html.push_str(
            &self
                .global_extensions
                .render_document_head(
                    &DocumentContext {
                        layout,
                        page_path,
                        route_params: &route_params,
                        preview_mode,
                    },
                    layout.get("title").and_then(Value::as_str),
                )
                .await?,
        );

        html.push_str("<style>");
        html.push_str(PAGE_CONTENT_CSS);
        html.push_str("</style>\n");

        // Apply the active theme to published pages. Site-level color and font
        // choices are appended below so they can intentionally override it.
        let page_style_theme = self.theme_registry.get_active_theme().await;

        let mut public_fonts = fonts::PublicFonts::new();
        if let Some(theme) = page_style_theme {
            let site_font = self
                .settings_db
                .get_setting(crate::api::THEME_SITE_FONT_SETTING)?
                .and_then(|raw| serde_json::from_str::<String>(&raw).ok());
            let custom_font = self
                .settings_db
                .get_setting(crate::api::THEME_CUSTOM_FONT_SETTING)?
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
            let color_overrides = self
                .settings_db
                .get_setting(crate::api::THEME_COLOR_OVERRIDES_SETTING)?
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
            let appearance_css = crate::api::site_appearance_css(
                color_overrides.as_ref(),
                site_font.as_deref(),
                custom_font.as_ref(),
            );
            html.push_str("<style>\n");
            html.push_str(PAGE_BASE_CSS);
            html.push_str(&public_fonts.prepare_css(
                &theme.get_full_css(&plugin_ids),
                &appearance_css,
                custom_font.as_ref(),
            ));
            html.push_str("\n</style>\n");
        }

        // Additional custom styles from layout
        if let Some(styles) = layout.get("styles").and_then(|v| v.as_array()) {
            for style in styles {
                if let Some(href) = style.as_str() {
                    html.push_str("<link rel=\"stylesheet\" href=\"");
                    html.push_str(&escape_html(href));
                    html.push_str("\">\n");
                }
            }
        }

        html.push_str(crate::site_navigation::CONTROL_STYLES);
        html.push_str("</head>\n<body>\n");

        if !hide_navigation {
            if let Ok(navigation_html) = self
                .render_site_element_block(
                    "global-navigation",
                    "nav-bar",
                    SITE_NAVIGATION_SETTING,
                    &route_params,
                    &query_params,
                    preview_mode,
                    preview_mode && site_elements.is_some(),
                    Some(&navigation_data),
                )
                .await
            {
                html.push_str(&navigation_html);
            }
        }

        // Check if we have layout structure (root)
        if let Some(root) = layout.get("root") {
            match self
                .render_layout_node(root, &route_params, &query_params, preview_mode)
                .await
            {
                Ok(root_html) => {
                    html.push_str("<main class=\"page-content\">\n");
                    html.push_str(&root_html);
                    html.push_str("\n</main>\n");
                }
                Err(e) => {
                    tracing::error!("Failed to render layout node: {}", e);
                    html.push_str("<!-- Render error: ");
                    html.push_str(&escape_html(&e.to_string()));
                    html.push_str(" -->");
                }
            }
        }

        if !hide_footer {
            if let Ok(footer_html) = self
                .render_site_element_block(
                    "global-footer",
                    "footer",
                    SITE_FOOTER_SETTING,
                    &route_params,
                    &query_params,
                    preview_mode,
                    preview_mode && site_elements.is_some(),
                    site_elements.and_then(|elements| elements.get("footer")),
                )
                .await
            {
                html.push_str(&footer_html);
            }
        }

        if self.cookie_consent_is_installed() {
            html.push_str(&self.render_consent_integrations("body_end")?);
            match self
                .render_cookie_consent(&route_params, &query_params, preview_mode)
                .await
            {
                Ok(consent_html) => html.push_str(&consent_html),
                Err(error) => tracing::warn!("Failed to render cookie consent plugin: {}", error),
            }
        }

        // Include font choices in rendered dynamic content and global elements.
        let font_links = public_fonts.render_links(&html);
        if let Some(head_end) = html.find("</head>") {
            html.insert_str(head_end, &font_links);
        }
        html.push_str(crate::site_navigation::NAVIGATION_RUNTIME);
        html.push_str("\n</body>\n</html>");
        if let Ok(uploads) = crate::resolve_uploads_dir() {
            html = crate::responsive_media::enhance_html(&html, &uploads).await;
        }
        Ok(html)
    }

    fn render_consent_integrations(&self, placement: &str) -> Result<String> {
        let stored = self
            .settings_db
            .get_setting(crate::api::CONSENT_INTEGRATIONS_SETTING)?
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
        let integrations = match stored {
            Some(Value::Array(items)) => items,
            Some(Value::Object(object)) => object
                .get("items")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default(),
            _ => Vec::new(),
        };
        let mut html = String::new();
        for integration in integrations {
            if integration.get("enabled").and_then(Value::as_bool) == Some(false) {
                continue;
            }
            let integration_placement = integration
                .get("placement")
                .and_then(Value::as_str)
                .unwrap_or("body_end");
            if integration.get("provider").and_then(Value::as_str)
                == Some("google_analytics")
            {
                if integration_placement == placement {
                    if let Some(measurement_id) =
                        integration.get("measurement_id").and_then(Value::as_str)
                    {
                        html.push_str(&render_google_analytics(measurement_id));
                    }
                }
                continue;
            }
            let Some(category) = integration.get("category").and_then(Value::as_str) else {
                continue;
            };
            let Some(src) = integration.get("src").and_then(Value::as_str) else {
                continue;
            };
            if integration_placement != placement
                || !matches!(
                    category,
                    "necessary" | "analytics" | "marketing" | "preferences"
                )
                || !(src.starts_with("https://") || src.starts_with('/'))
            {
                continue;
            }
            html.push_str("<script");
            if category != "necessary" {
                html.push_str(" type=\"text/plain\"");
            }
            html.push_str(" data-consent-category=\"");
            html.push_str(category);
            html.push_str("\" src=\"");
            html.push_str(&escape_html(src));
            html.push('"');
            if let Some(cleanup) = integration.get("cleanup_global").and_then(Value::as_str) {
                html.push_str(" data-consent-cleanup=\"");
                html.push_str(&escape_html(cleanup));
                html.push('"');
            }
            html.push_str("></script>\n");
        }
        Ok(html)
    }

    fn cookie_consent_is_installed(&self) -> bool {
        self.optional_plugin_is_enabled(COOKIE_CONSENT_PLUGIN)
    }

    fn optional_plugin_is_enabled(&self, plugin_id: &str) -> bool {
        let installed = self
            .settings_db
            .get_setting(crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING)
            .ok()
            .flatten()
            .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
            .is_some_and(|plugins| plugins.iter().any(|plugin| plugin == plugin_id));
        let disabled = self
            .settings_db
            .get_setting(crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING)
            .ok()
            .flatten()
            .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
            .is_some_and(|plugins| plugins.iter().any(|plugin| plugin == plugin_id));
        installed && !disabled
    }


    fn unclassified_script_policy(&self) -> String {
        self.settings_db
            .get_setting(crate::api::COOKIE_CONSENT_SETTING)
            .ok()
            .flatten()
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .and_then(|settings| {
                settings
                    .get("unclassified_script_policy")
                    .and_then(Value::as_str)
                    .map(str::to_owned)
            })
            .filter(|policy| policy == "block")
            .unwrap_or_else(|| "warn".to_string())
    }

    async fn render_cookie_consent(
        &self,
        route_params: &HashMap<String, String>,
        query_params: &HashMap<String, String>,
        preview_mode: bool,
    ) -> Result<String> {
        if self
            .plugin_registry
            .get_manifest(COOKIE_CONSENT_PLUGIN)
            .await
            .is_none()
        {
            return Ok(String::new());
        }
        let mut data = self
            .settings_db
            .get_setting(crate::api::COOKIE_CONSENT_SETTING)?
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .unwrap_or_else(crate::api::cookie_consent_defaults);
        if let Some(settings) = data.as_object_mut() {
            settings.insert("preview".to_string(), Value::Bool(preview_mode));
        }
        let block = serde_json::json!({
            "type": "block",
            "id": "global-cookie-consent",
            "plugin": COOKIE_CONSENT_PLUGIN,
            "data": data,
        });
        self.render_block(&block, route_params, query_params, preview_mode)
            .await
    }

    async fn render_site_element_block(
        &self,
        block_id: &str,
        plugin_id: &str,
        setting_key: &str,
        route_params: &HashMap<String, String>,
        query_params: &HashMap<String, String>,
        preview_mode: bool,
        wrap_preview: bool,
        override_data: Option<&Value>,
    ) -> Result<String> {
        if self.plugin_registry.get_plugin(plugin_id).await.is_none() {
            return Ok(String::new());
        }

        let saved_data = match override_data {
            Some(value) => value.clone(),
            None => self
                .settings_db
                .get_setting(setting_key)?
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
                .unwrap_or(Value::Object(serde_json::Map::new())),
        };
        // Builder overlays saved site elements on their schema defaults. Apply
        // the same rule publicly so an unconfigured navbar has its logo/menu.
        let data = if let Some(manifest) = self.plugin_registry.get_manifest(plugin_id).await {
            merge_site_element_defaults(&manifest.schema, saved_data)
        } else {
            saved_data
        };

        let block = serde_json::json!({
            "type": "block",
            "id": block_id,
            "plugin": plugin_id,
            "data": data,
        });

        self.render_block_with_site_data(
            &block,
            route_params,
            query_params,
            preview_mode,
            wrap_preview,
            true,
        )
        .await
    }

    /// Recursively collect plugin IDs from layout
    fn collect_plugins_from_node(&self, node: &Value, plugins: &mut HashSet<String>) {
        collect_plugin_ids_from_node(node, plugins);
    }

    async fn render_layout_node(
        &self,
        node: &Value,
        route_params: &HashMap<String, String>,
        query_params: &HashMap<String, String>,
        preview_mode: bool,
    ) -> Result<String> {
        // First, build a plan synchronously (recursive, but not async)
        let plan = match self.build_render_plan(node) {
            Ok(p) => {
                tracing::debug!("Render plan built successfully");
                p
            }
            Err(e) => {
                tracing::error!("Failed to build render plan: {}", e);
                return Err(e);
            }
        };

        // Then execute the plan asynchronously
        tracing::debug!("Executing render plan");
        let result = self
            .execute_render_plan(plan, route_params, query_params, preview_mode)
            .await;
        tracing::debug!(
            "Render plan executed, result length: {:?}",
            result.as_ref().map(|s| s.len())
        );
        result
    }

    // Synchronous recursive function to build render plan
    fn build_render_plan(&self, node: &Value) -> Result<RenderPlan> {
        let node_type = node
            .get("type")
            .and_then(|v| v.as_str())
            .ok_or_else(|| anyhow::anyhow!("Layout node missing 'type' field"))?;

        match node_type {
            "container" => {
                let node_id = node.get("id").and_then(|v| v.as_str()).unwrap_or("unknown");

                // Build flex styles from flex properties
                let flex_props = node
                    .get("flex")
                    .ok_or_else(|| anyhow::anyhow!("Container missing 'flex' field"))?;

                let style = self.build_flex_style(flex_props)?;

                // Additional inline styles
                let mut additional_style = String::new();
                if let Some(style_obj) = node.get("style").and_then(|v| v.as_object()) {
                    for (key, value) in style_obj {
                        if let Some(val_str) = value.as_str() {
                            additional_style.push_str(&format!(
                                "{}: {}; ",
                                key,
                                escape_html(val_str)
                            ));
                        }
                    }
                }

                let full_style = format!("{} {}", style, additional_style);

                let direction_class = if flex_props
                    .get("flexDirection")
                    .and_then(|value| value.as_str())
                    .is_some_and(|direction| direction.starts_with("row"))
                {
                    " layout-container--row"
                } else {
                    " layout-container--column"
                };

                let opening = format!(
                    "<div class=\"layout-container{}\" id=\"{}\" style=\"{}\">",
                    direction_class,
                    escape_html(node_id),
                    full_style
                );
                let closing = "</div>".to_string();

                // Recursively build plan for children
                let mut children_plans = Vec::new();
                if let Some(children) = node.get("children").and_then(|v| v.as_array()) {
                    for child in children {
                        if child.get("type").and_then(|value| value.as_str()) == Some("block")
                            && matches!(
                                child.get("plugin").and_then(|value| value.as_str()),
                                Some("nav-bar" | "footer")
                            )
                        {
                            continue;
                        }
                        children_plans.push(self.build_render_plan(child)?);
                    }
                }

                Ok(RenderPlan::Container {
                    opening,
                    closing,
                    children: children_plans,
                })
            }
            "block" => {
                // For blocks, we wrap node in Arc to avoid cloning JSON data
                // The actual rendering will happen asynchronously
                Ok(RenderPlan::Block {
                    node: Arc::new(node.clone()),
                })
            }
            _ => Err(anyhow::anyhow!("Unknown layout node type: {}", node_type)),
        }
    }

    // Execute render plan with parallel block rendering
    async fn execute_render_plan(
        &self,
        plan: RenderPlan,
        route_params: &HashMap<String, String>,
        query_params: &HashMap<String, String>,
        preview_mode: bool,
    ) -> Result<String> {
        // Use a stack-based approach to avoid deep recursion
        self.execute_render_plan_inner(plan, route_params, query_params, preview_mode)
            .await
    }

    // Inner implementation using Box::pin for async recursion
    fn execute_render_plan_inner<'a>(
        &'a self,
        plan: RenderPlan,
        route_params: &'a HashMap<String, String>,
        query_params: &'a HashMap<String, String>,
        preview_mode: bool,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Result<String>> + Send + 'a>> {
        Box::pin(async move {
            match plan {
                RenderPlan::Container {
                    opening,
                    closing,
                    children,
                } => {
                    // Render all children in parallel
                    let child_futures: Vec<_> = children
                        .into_iter()
                        .map(|child| {
                            self.execute_render_plan_inner(
                                child,
                                route_params,
                                query_params,
                                preview_mode,
                            )
                        })
                        .collect();

                    let results = join_all(child_futures).await;

                    // Pre-allocate based on opening + closing + estimated children
                    let mut html =
                        String::with_capacity(opening.len() + closing.len() + results.len() * 1024);
                    html.push_str(&opening);

                    for result in results {
                        match result {
                            Ok(child_html) => html.push_str(&child_html),
                            Err(e) => {
                                tracing::error!("Child render error: {}", e);
                                html.push_str("<!-- Child render error: ");
                                html.push_str(&escape_html(&e.to_string()));
                                html.push_str(" -->");
                            }
                        }
                    }

                    html.push_str(&closing);
                    Ok(html)
                }
                RenderPlan::Block { node } => {
                    let fragment = self.render_block(&node, route_params, query_params, preview_mode).await?;
                    if let Some(id) = node.get("id").and_then(Value::as_str).filter(|id| !id.is_empty()) {
                        Ok(crate::site_navigation::add_block_anchor(&fragment, id))
                    } else { Ok(fragment) }
                }
            }
        })
    }

    fn build_flex_style(&self, flex_props: &Value) -> Result<String> {
        // Pre-allocate with typical style size
        let mut style = String::with_capacity(256);

        // Helper macro to reduce boilerplate
        macro_rules! add_style {
            ($prop:expr, $css:expr) => {
                if let Some(val) = flex_props.get($prop).and_then(|v| v.as_str()) {
                    if !style.is_empty() {
                        style.push(' ');
                    }
                    style.push_str($css);
                    style.push_str(": ");
                    style.push_str(&escape_html(val));
                    style.push(';');
                }
            };
            ($prop:expr, $css:expr, raw) => {
                if let Some(val) = flex_props.get($prop).and_then(|v| v.as_str()) {
                    if !style.is_empty() {
                        style.push(' ');
                    }
                    style.push_str($css);
                    style.push_str(": ");
                    style.push_str(val);
                    style.push(';');
                }
            };
        }

        // Container properties (safe values, no escaping needed)
        add_style!("display", "display", raw);
        add_style!("flexDirection", "flex-direction", raw);
        add_style!("flexWrap", "flex-wrap", raw);

        // justify-content with "stretch" mapping
        if let Some(justify) = flex_props.get("justifyContent").and_then(|v| v.as_str()) {
            if !style.is_empty() {
                style.push(' ');
            }
            style.push_str("justify-content: ");
            style.push_str(if justify == "stretch" {
                "flex-start"
            } else {
                justify
            });
            style.push(';');
        }

        add_style!("alignItems", "align-items", raw);
        add_style!("alignContent", "align-content", raw);
        add_style!("gap", "gap");
        add_style!("rowGap", "row-gap");
        add_style!("columnGap", "column-gap");

        // Item properties
        add_style!("flex", "flex");

        if let Some(grow) = flex_props.get("flexGrow").and_then(|v| v.as_u64()) {
            if !style.is_empty() {
                style.push(' ');
            }
            style.push_str("flex-grow: ");
            style.push_str(&grow.to_string());
            style.push(';');
        }

        if let Some(shrink) = flex_props.get("flexShrink").and_then(|v| v.as_u64()) {
            if !style.is_empty() {
                style.push(' ');
            }
            style.push_str("flex-shrink: ");
            style.push_str(&shrink.to_string());
            style.push(';');
        }

        add_style!("flexBasis", "flex-basis");
        add_style!("alignSelf", "align-self", raw);

        if let Some(order) = flex_props.get("order").and_then(|v| v.as_i64()) {
            if !style.is_empty() {
                style.push(' ');
            }
            style.push_str("order: ");
            style.push_str(&order.to_string());
            style.push(';');
        }

        // Sizing
        add_style!("width", "width");
        add_style!("minWidth", "min-width");
        add_style!("maxWidth", "max-width");
        add_style!("height", "height");
        add_style!("minHeight", "min-height");
        add_style!("maxHeight", "max-height");

        // Padding, margin
        add_style!("padding", "padding");
        add_style!("margin", "margin");

        // Background, border
        add_style!("backgroundColor", "background-color");
        add_style!("border", "border");
        add_style!("borderRadius", "border-radius");

        Ok(style)
    }

    pub async fn render_block(
        &self,
        block: &Value,
        route_params: &HashMap<String, String>,
        query_params: &HashMap<String, String>,
        preview_mode: bool,
    ) -> Result<String> {
        self.render_block_with_site_data(
            block, route_params, query_params, preview_mode, preview_mode, false,
        ).await
    }

    async fn render_block_with_site_data(
        &self,
        block: &Value,
        route_params: &HashMap<String, String>,
        query_params: &HashMap<String, String>,
        preview_mode: bool,
        wrap_preview: bool,
        resolved_site_data: bool,
    ) -> Result<String> {
        let plugin_id = block
            .get("plugin")
            .and_then(|v| v.as_str())
            .ok_or_else(|| anyhow::anyhow!("Block missing 'plugin' field"))?;

        let mut data = block
            .get("data")
            .cloned()
            .unwrap_or(Value::Object(serde_json::Map::new()));
        if plugin_id == "blog-post" || plugin_id == "blog-list" {
            let date_display = self
                .settings_db
                .get_setting(crate::api::SITE_DATE_DISPLAY_SETTING)?
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
                .unwrap_or_else(|| {
                    serde_json::json!({
                        "format": "day-month-year",
                        "show_time": false
                    })
                });
            if let (Some(display), Value::Object(block_data)) =
                (date_display.as_object(), &mut data)
            {
                if let Some(format) = display.get("format").and_then(Value::as_str) {
                    block_data.insert("date_format".to_string(), Value::String(format.to_string()));
                }
                if let Some(show_time) = display.get("show_time").and_then(Value::as_bool) {
                    block_data.insert("date_show_time".to_string(), Value::Bool(show_time));
                }
            }
        }
        if !preview_mode && !resolved_site_data && (plugin_id == "nav-bar" || plugin_id == "footer") {
            let setting_key = if plugin_id == "nav-bar" {
                SITE_NAVIGATION_SETTING
            } else {
                SITE_FOOTER_SETTING
            };

            if let Some(raw_setting) = self.settings_db.get_setting(setting_key)? {
                if let (Ok(Value::Object(global_data)), Value::Object(block_data)) =
                    (serde_json::from_str::<Value>(&raw_setting), &mut data)
                {
                    for (key, value) in global_data {
                        block_data.insert(key, value);
                    }
                }
            }
        }

        if plugin_id == "nav-bar" {
            if let Some(site_url) = self
                .settings_db
                .get_setting(crate::api::PUBLIC_SITE_URL_SETTING)?
            {
                resolve_navigation_urls(&mut data, &site_url);
            }
        }

        // Container-like blocks such as Content Grid render their nested blocks into cells.
        if let Some(children) = block.get("children").and_then(|value| value.as_array()) {
            if !children.is_empty() {
                let reserve_card_top_badge_rows =
                    plugin_id == "content-grid" && children.iter().any(card_child_has_top_badge);
                let mut cell_html = Vec::with_capacity(children.len());
                for child in children {
                    if child.get("type").and_then(|value| value.as_str()) == Some("block")
                        && matches!(
                            child.get("plugin").and_then(|value| value.as_str()),
                            Some("nav-bar" | "footer")
                        )
                    {
                        continue;
                    }
                    let child_with_grid_context;
                    let child_to_render = if reserve_card_top_badge_rows
                        && child.get("type").and_then(|value| value.as_str()) == Some("block")
                        && child.get("plugin").and_then(|value| value.as_str()) == Some("card")
                    {
                        child_with_grid_context = add_card_top_badge_row_reservation(child);
                        &child_with_grid_context
                    } else {
                        child
                    };
                    cell_html.push(Value::String(
                        self.render_layout_node(
                            child_to_render,
                            route_params,
                            query_params,
                            preview_mode,
                        )
                        .await?,
                    ));
                }
                if let Some(object) = data.as_object_mut() {
                    object.insert("_cell_html".to_string(), Value::Array(cell_html));
                }
            }
        }

        // Get plugin
        let plugin = self
            .plugin_registry
            .get_plugin(plugin_id)
            .await
            .ok_or_else(|| anyhow::anyhow!("Plugin not found: {}", plugin_id))?;

        // Get block_id from block config or query_params (for JS pagination)
        let block_id = block
            .get("id")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .or_else(|| query_params.get("_block_id").cloned())
            .unwrap_or_default();

        // Current server time in ISO 8601 format
        let current_time = chrono::Utc::now().to_rfc3339();

        // Build context (route params, query params - collections are accessed via DB API now)
        let context = PluginContext {
            route_params: route_params.clone(),
            query_params: query_params.clone(),
            collections: HashMap::new(), // Plugins with dependencies use DB API directly
            block_id,
            current_time,
        };

        // Render block based on plugin type
        let engine = self.plugin_registry.engine();

        let mut html = if plugin.is_builtin() {
            crate::blocks::render(plugin_id, data, &context)?
        } else {
            match plugin.plugin_type {
                crate::plugin::PluginType::Ui => {
                    // UI-only plugin - no DB access, use fast path if available
                    let linker = self.plugin_registry.linker();
                    if let Some(instance_pre) =
                        self.plugin_registry.get_instance_pre(plugin_id).await
                    {
                        plugin.render_with_pre(
                            data,
                            context,
                            engine,
                            self.plugin_db.clone(),
                            &instance_pre,
                        )?
                    } else {
                        plugin.render(data, context, engine, self.plugin_db.clone(), linker)?
                    }
                }
                crate::plugin::PluginType::DbUi => {
                    // DB UI plugin - has access to database during render
                    let linker_db = self.plugin_registry.linker_db();

                    // Build readable tables from dependencies
                    let mut readable_tables = std::collections::HashSet::new();
                    for dep_id in &plugin.dependencies.plugins {
                        if let Some(dep_manifest) = self.plugin_registry.get_manifest(dep_id).await
                        {
                            for table in &dep_manifest.capabilities.db {
                                readable_tables.insert(table.clone());
                            }
                        }
                    }

                    plugin.render_with_db(
                        data,
                        context,
                        engine,
                        self.plugin_db.clone(),
                        linker_db,
                        readable_tables,
                    )?
                }
                crate::plugin::PluginType::Core => {
                    // Core plugins don't render UI
                    return Err(anyhow::anyhow!(
                        "Core plugin '{}' cannot be used in blocks",
                        plugin_id
                    ));
                }
            }
        };

        // Strip <script> tags if plugin doesn't have js capability
        // Otherwise minify the scripts for optimal delivery
        if !plugin.capabilities.can_inject_js() {
            html = strip_script_tags(&html);
        } else {
            html = minify_scripts(&html);
            if plugin_id != COOKIE_CONSENT_PLUGIN
                && self.cookie_consent_is_installed()
                && has_unclassified_script(&html)
            {
                if self.unclassified_script_policy() == "block" {
                    html = strip_unclassified_script_tags(&html);
                    tracing::warn!(
                        "Blocked unclassified executable JavaScript emitted by plugin '{}'",
                        plugin_id
                    );
                } else {
                    tracing::warn!(
                        "Plugin '{}' emitted unclassified executable JavaScript while cookie consent is enabled",
                        plugin_id
                    );
                }
            }
        }

        if !preview_mode {
            html = crate::iframe_loading::enhance_html(html);
        }
        // Saved site elements omit editor wrappers even on preview pages.
        if wrap_preview {
            let block_id = block
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown");

            let mut result = String::with_capacity(html.len() + 100);
            result.push_str("<div data-block-id=\"");
            result.push_str(&escape_html(block_id));
            result.push_str("\" data-plugin=\"");
            result.push_str(&escape_html(plugin_id));
            result.push_str("\">");
            result.push_str(&html);
            result.push_str("</div>");
            Ok(result)
        } else {
            Ok(html)
        }
    }
}

fn collect_plugin_ids_from_node(node: &Value, plugins: &mut HashSet<String>) {
    if let Some(plugin_id) = node.get("plugin").and_then(Value::as_str) {
        plugins.insert(plugin_id.to_string());
    }
    if let Some(children) = node.get("children").and_then(Value::as_array) {
        for child in children {
            collect_plugin_ids_from_node(child, plugins);
        }
    }
}

/// Point site paths at the configured public domain, including in CMS previews.
/// Absolute external URLs and in-page links retain their authored destinations.
fn resolve_navigation_urls(data: &mut Value, site_url: &str) {
    if !crate::api::valid_site_url(site_url) || site_url.is_empty() {
        return;
    }
    let Some(items) = data.get_mut("menu_items").and_then(Value::as_array_mut) else {
        return;
    };
    let origin = site_url.trim_end_matches('/');
    for item in items {
        resolve_navigation_item_url(item, origin);
        if let Some(submenu) = item.get_mut("submenu").and_then(Value::as_array_mut) {
            for subitem in submenu {
                resolve_navigation_item_url(subitem, origin);
            }
        }
    }
}

fn resolve_navigation_item_url(item: &mut Value, origin: &str) {
    if let Some(url) = item.get_mut("url") {
        if let Some(path) = url.as_str() {
            if path.starts_with('/')
                && !path.starts_with("//")
                && !path.chars().any(char::is_control)
            {
                *url = Value::String(format!("{origin}{path}"));
            }
        }
    }
}

fn merge_site_element_defaults(schema: &Value, saved_data: Value) -> Value {
    let mut data = serde_json::Map::new();
    if let Some(properties) = schema.get("properties").and_then(Value::as_object) {
        for (key, property) in properties {
            if let Some(default) = property.get("default") {
                data.insert(key.clone(), default.clone());
            } else if property.get("type").and_then(Value::as_str) == Some("boolean") {
                data.insert(key.clone(), Value::Bool(false));
            } else if property.get("type").and_then(Value::as_str) == Some("array") {
                data.insert(key.clone(), Value::Array(Vec::new()));
            }
        }
    }
    if let Value::Object(saved) = saved_data {
        data.extend(saved);
    }
    Value::Object(data)
}

fn render_google_analytics(measurement_id: &str) -> String {
    if !measurement_id
        .strip_prefix("G-")
        .is_some_and(|suffix| {
            (4..=20).contains(&suffix.len())
                && suffix
                    .chars()
                    .all(|character| character.is_ascii_uppercase() || character.is_ascii_digit())
        })
    {
        return String::new();
    }
    let measurement_id = escape_html(measurement_id);
    format!(
        r#"<script data-consent-category="necessary">(function(w){{w.dataLayer=w.dataLayer||[];w.gtag=w.gtag||function(){{w.dataLayer.push(arguments)}};w.gtag('consent','default',{{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',wait_for_update:500}});var c=w.__cmsConsentEarly||{{necessary:true}};w.gtag('consent','update',{{analytics_storage:c.analytics?'granted':'denied',ad_storage:c.marketing?'granted':'denied',ad_user_data:c.marketing?'granted':'denied',ad_personalization:c.marketing?'granted':'denied'}})}})(window);</script>
<script type="text/plain" data-consent-category="analytics" async src="https://www.googletagmanager.com/gtag/js?id={measurement_id}"></script>
<script type="text/plain" data-consent-category="analytics">gtag('js',new Date());gtag('config','{measurement_id}',{{anonymize_ip:true}});</script>
"#
    )
}

/// Escape HTML special characters in a single pass (no intermediate allocations)
#[inline]
fn escape_html(s: &str) -> String {
    // Fast path: if no special characters, return as-is
    if !s
        .bytes()
        .any(|b| matches!(b, b'&' | b'<' | b'>' | b'"' | b'\''))
    {
        return s.to_string();
    }

    // Pre-allocate with estimated capacity (most strings have few escapes)
    let mut result = String::with_capacity(s.len() + s.len() / 8);

    for c in s.chars() {
        match c {
            '&' => result.push_str("&amp;"),
            '<' => result.push_str("&lt;"),
            '>' => result.push_str("&gt;"),
            '"' => result.push_str("&quot;"),
            '\'' => result.push_str("&#x27;"),
            _ => result.push(c),
        }
    }

    result
}

fn card_child_has_top_badge(child: &Value) -> bool {
    child.get("type").and_then(|value| value.as_str()) == Some("block")
        && child.get("plugin").and_then(|value| value.as_str()) == Some("card")
        && child
            .get("data")
            .and_then(|data| data.get("badges"))
            .and_then(|badges| badges.as_array())
            .is_some_and(|badges| badges.iter().any(card_badge_is_visible_top_badge))
}

fn card_badge_is_visible_top_badge(badge: &Value) -> bool {
    let has_content = ["text", "icon", "icon_left", "icon_right"]
        .iter()
        .any(|field| {
            badge
                .get(field)
                .and_then(|value| value.as_str())
                .is_some_and(|value| !value.trim().is_empty())
        });

    has_content
        && badge
            .get("area")
            .and_then(|value| value.as_str())
            .is_some_and(|area| area == "card-top")
}

fn add_card_top_badge_row_reservation(child: &Value) -> Value {
    let mut next = child.clone();
    let Some(node) = next.as_object_mut() else {
        return next;
    };
    let data = node
        .entry("data".to_string())
        .or_insert_with(|| Value::Object(serde_json::Map::new()));
    if !data.is_object() {
        *data = Value::Object(serde_json::Map::new());
    }
    if let Some(data) = data.as_object_mut() {
        data.insert("_reserve_card_top_badge_row".to_string(), Value::Bool(true));
    }
    next
}

/// Strip all <script> tags and their content from HTML
/// Used to enforce js capability - plugins without js:true cannot inject JavaScript
fn strip_script_tags(html: &str) -> String {
    let mut result = String::with_capacity(html.len());
    let bytes = html.as_bytes();
    let len = bytes.len();
    let mut i = 0;

    while i < len {
        if bytes[i] == b'<' && i + 7 < len {
            // Check if this is a <script tag (case insensitive)
            let next_7 = &bytes[i + 1..i + 7];
            if next_7.eq_ignore_ascii_case(b"script") {
                // Skip until end of opening tag
                while i < len && bytes[i] != b'>' {
                    i += 1;
                }
                i += 1; // Skip '>'

                // Find </script> without allocations
                let close_tag = b"</script>";
                while i < len {
                    if i + 9 <= len && bytes[i..i + 9].eq_ignore_ascii_case(close_tag) {
                        i += 9;
                        break;
                    }
                    i += 1;
                }
                continue;
            }
        }

        // Safe: we're iterating byte-by-byte but only outputting valid UTF-8
        // For non-script content, copy character by character
        if bytes[i] < 128 {
            result.push(bytes[i] as char);
            i += 1;
        } else {
            // Multi-byte UTF-8 character - find its length and copy
            let char_start = i;
            i += 1;
            while i < len && (bytes[i] & 0xC0) == 0x80 {
                i += 1;
            }
            // Safe because we're copying valid UTF-8 boundaries
            result.push_str(&html[char_start..i]);
        }
    }

    result
}

fn has_unclassified_script(html: &str) -> bool {
    let mut remaining = html;
    while let Some(script_start) = find_case_insensitive(remaining, b"<script") {
        remaining = &remaining[script_start..];
        let Some(tag_end) = remaining.find('>') else {
            return true;
        };
        let opening_tag = remaining[..=tag_end].to_ascii_lowercase();
        if !opening_tag.contains("data-consent-category") {
            return true;
        }
        remaining = &remaining[tag_end + 1..];
    }
    false
}

fn strip_unclassified_script_tags(html: &str) -> String {
    let mut result = String::with_capacity(html.len());
    let mut remaining = html;

    while let Some(script_start) = find_case_insensitive(remaining, b"<script") {
        result.push_str(&remaining[..script_start]);
        remaining = &remaining[script_start..];
        let Some(tag_end) = remaining.find('>') else {
            return result;
        };
        let opening_tag = &remaining[..=tag_end];
        let classified = opening_tag
            .to_ascii_lowercase()
            .contains("data-consent-category");
        let content = &remaining[tag_end + 1..];
        let Some(close_start) = find_case_insensitive(content, b"</script>") else {
            if classified {
                result.push_str(remaining);
            }
            return result;
        };
        let close_end = close_start + "</script>".len();
        if classified {
            result.push_str(opening_tag);
            result.push_str(&content[..close_end]);
        }
        remaining = &content[close_end..];
    }

    result.push_str(remaining);
    result
}

/// Compute hash for script content
fn hash_script(content: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    content.hash(&mut hasher);
    hasher.finish()
}

// Lazy-initialized minifier with production settings
static MINIFIER: std::sync::LazyLock<mni::Minifier> =
    std::sync::LazyLock::new(|| mni::Minifier::new(mni::MinifyOptions::production()));

/// Minify a single script, using cache to avoid redundant work
fn minify_script_cached(script_content: &str) -> String {
    let hash = hash_script(script_content);

    // Try to get from cache first
    if let Ok(cache) = SCRIPT_CACHE.read() {
        if let Some(cached) = cache.get(&hash) {
            return cached.clone();
        }
    }

    // Not in cache - minify using SWC-based mni library
    let minified = MINIFIER
        .minify_js(script_content)
        .map(|r| r.code)
        .unwrap_or_else(|_| script_content.to_string());

    // Store in cache
    if let Ok(mut cache) = SCRIPT_CACHE.write() {
        cache.insert(hash, minified.clone());
    }

    minified
}

/// Case-insensitive find for ASCII needles (no allocation)
#[inline]
fn find_case_insensitive(haystack: &str, needle: &[u8]) -> Option<usize> {
    let haystack_bytes = haystack.as_bytes();
    let needle_len = needle.len();

    if haystack_bytes.len() < needle_len {
        return None;
    }

    for i in 0..=(haystack_bytes.len() - needle_len) {
        if haystack_bytes[i..i + needle_len].eq_ignore_ascii_case(needle) {
            return Some(i);
        }
    }
    None
}

/// Minify JavaScript inside <script> tags
/// Reduces file size by removing whitespace, comments, and shortening variable names
/// Uses caching to avoid re-minifying the same scripts
fn minify_scripts(html: &str) -> String {
    let mut result = String::with_capacity(html.len());
    let mut remaining = html;

    while let Some(script_start) = find_case_insensitive(remaining, b"<script") {
        // Add everything before <script
        result.push_str(&remaining[..script_start]);
        remaining = &remaining[script_start..];

        // Find the end of the opening tag
        let Some(tag_end) = remaining.find('>') else {
            result.push_str(remaining);
            return result;
        };

        // Add the opening tag (e.g., <script type="text/javascript">)
        let opening_tag = &remaining[..=tag_end];
        result.push_str(opening_tag);
        remaining = &remaining[tag_end + 1..];

        // Find the closing </script>
        let Some(close_pos) = find_case_insensitive(remaining, b"</script>") else {
            result.push_str(remaining);
            return result;
        };

        // Extract script content
        let script_content = &remaining[..close_pos];
        remaining = &remaining[close_pos..];

        // Minify the script content (uses cache)
        if !script_content.trim().is_empty() {
            result.push_str(&minify_script_cached(script_content));
        }

        // Find and add the closing tag
        if let Some(close_end) = remaining.find('>') {
            result.push_str(&remaining[..=close_end]);
            remaining = &remaining[close_end + 1..];
        }
    }

    // Add any remaining content
    result.push_str(remaining);
    result
}

#[cfg(test)]
mod site_element_defaults_tests {
    use super::{
        collect_plugin_ids_from_node, merge_site_element_defaults, resolve_navigation_urls,
    };
    use std::collections::HashSet;
    use serde_json::json;

    #[test]
    fn footer_defaults_fill_missing_values_and_preserve_saved_overrides() {
        let schema = json!({"properties": {
            "logo_text": {"type": "string", "default": "Your Brand"},
            "show_legal": {"type": "boolean"},
            "link_columns": {"type": "array", "default": [{"title": "Navigation"}]},
            "social_links": {"type": "array"}
        }});
        let data = merge_site_element_defaults(
            &schema,
            json!({"logo_text": "My Site", "show_legal": true, "link_columns": []}),
        );

        assert_eq!(data["logo_text"], "My Site");
        assert_eq!(data["show_legal"], true);
        assert_eq!(data["link_columns"], json!([]));
        assert_eq!(data["social_links"], json!([]));
        assert_eq!(
            merge_site_element_defaults(&schema, json!({}))["logo_text"],
            "Your Brand"
        );
    }

    #[test]
    fn published_css_collection_includes_plugins_nested_in_blocks() {
        let layout = json!({
            "type": "container",
            "children": [{
                "type": "block",
                "plugin": "content-grid",
                "children": [{"type": "block", "plugin": "card"}]
            }]
        });
        let mut plugins = HashSet::new();
        collect_plugin_ids_from_node(&layout, &mut plugins);

        assert!(plugins.contains("content-grid"));
        assert!(plugins.contains("card"));
    }

    #[test]
    fn navigation_paths_use_public_site_origin_without_changing_external_links() {
        let mut data = json!({"menu_items": [
            {"label": "Home", "url": "/"},
            {"label": "About", "url": "/about?from=menu#team", "submenu": [
                {"label": "Contact", "url": "/contact"},
                {"label": "External", "url": "https://elsewhere.example/page"}
            ]},
            {"label": "Anchor", "url": "#details"},
            {"label": "Email", "url": "mailto:hello@example.com"},
            {"label": "Protocol relative", "url": "//elsewhere.example/page"}
        ]});

        resolve_navigation_urls(&mut data, "https://deployed.example/");

        assert_eq!(data["menu_items"][0]["url"], "https://deployed.example/");
        assert_eq!(
            data["menu_items"][1]["url"],
            "https://deployed.example/about?from=menu#team"
        );
        assert_eq!(
            data["menu_items"][1]["submenu"][0]["url"],
            "https://deployed.example/contact"
        );
        assert_eq!(
            data["menu_items"][1]["submenu"][1]["url"],
            "https://elsewhere.example/page"
        );
        assert_eq!(data["menu_items"][2]["url"], "#details");
        assert_eq!(data["menu_items"][3]["url"], "mailto:hello@example.com");
        assert_eq!(data["menu_items"][4]["url"], "//elsewhere.example/page");
    }

    #[test]
    fn navigation_paths_stay_relative_without_a_valid_public_site_origin() {
        let mut data = json!({"menu_items": [{"url": "/about"}]});
        resolve_navigation_urls(&mut data, "");
        assert_eq!(data["menu_items"][0]["url"], "/about");
        resolve_navigation_urls(&mut data, "https://cms.example/admin");
        assert_eq!(data["menu_items"][0]["url"], "/about");
    }
}

#[cfg(test)]
mod consent_script_policy_tests {
    use super::{
        has_unclassified_script, render_google_analytics, strip_unclassified_script_tags,
    };

    #[test]
    fn detects_only_scripts_without_a_consent_category() {
        assert!(has_unclassified_script(
            "<p>Before</p><script>run()</script>"
        ));
        assert!(!has_unclassified_script(
            r#"<script type="text/plain" data-consent-category="analytics">run()</script>"#
        ));
        assert!(!has_unclassified_script("<p>No scripts</p>"));
    }

    #[test]
    fn blocking_preserves_classified_scripts_and_surrounding_markup() {
        let html = r#"<p>Before</p><script>blocked()</script><script type="text/plain" data-consent-category="marketing">allowed()</script><p>After</p>"#;
        let filtered = strip_unclassified_script_tags(html);
        assert!(!filtered.contains("blocked()"));
        assert!(filtered.contains("allowed()"));
        assert!(filtered.contains("<p>Before</p>"));
        assert!(filtered.contains("<p>After</p>"));
    }

    #[test]
    fn google_analytics_uses_validated_consent_mode_markup() {
        let html = render_google_analytics("G-ABC12345");
        assert!(html.contains("analytics_storage:'denied'"));
        assert!(html.contains("ad_user_data:'denied'"));
        assert!(html.contains("gtag/js?id=G-ABC12345"));
        assert!(html.contains("type=\"text/plain\" data-consent-category=\"analytics\""));
        assert!(html.contains("gtag('config','G-ABC12345'"));
        assert!(render_google_analytics("UA-12345-1").is_empty());
        assert!(render_google_analytics("G-ABC123\"><script>").is_empty());
    }
}

#[cfg(test)]
mod cache_save_regressions {
    use super::*;

    #[test]
    fn pre_save_render_cannot_publish_after_invalidation_and_fresh_render_can() {
        let cache = PageCache::new(60);
        let params = HashMap::new();
        let before_save = cache.generation();
        cache.invalidate_all();
        let after_save = cache.generation();
        cache.set("page", &params, &params, "new content".into(), after_save);
        // Simulates the older render finishing its async media work last.
        cache.set("page", &params, &params, "old content".into(), before_save);
        assert_eq!(cache.get("page", &params, &params).as_deref(), Some("new content"));
        cache.invalidate_all();
        cache.set("page", &params, &params, "stale".into(), after_save);
        assert!(cache.get("page", &params, &params).is_none());
        cache.set("page", &params, &params, "fresh".into(), cache.generation());
        assert_eq!(cache.get("page", &params, &params).as_deref(), Some("fresh"));
    }
}
