use anyhow::Result;
use axum::http::StatusCode;
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};
use url::Url;

use crate::content_repository::ContentRepository;
use crate::plugin::PluginRegistry;
use crate::plugin_repository::PluginRepository;
use crate::settings_repository::SettingsRepository;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GlobalExtensionKind {
    DocumentHead,
    PublicRoutes,
}

impl GlobalExtensionKind {
    fn manifest_name(self) -> &'static str {
        match self {
            Self::DocumentHead => "document-head",
            Self::PublicRoutes => "public-routes",
        }
    }
}

pub struct DocumentContext<'a> {
    pub layout: &'a Value,
    pub page_path: &'a str,
    pub route_params: &'a HashMap<String, String>,
    pub preview_mode: bool,
}

#[derive(Debug, Clone, Default)]
pub struct ContentMetadata {
    pub kind: Option<String>,
    pub title: Option<String>,
    pub description: Option<String>,
    pub canonical_url: Option<String>,
    pub social_title: Option<String>,
    pub social_description: Option<String>,
    pub social_image: Option<String>,
    pub index: Option<bool>,
    pub follow: Option<bool>,
    pub published_time: Option<String>,
    pub modified_time: Option<String>,
}

#[derive(Debug, Clone)]
pub struct SitemapEntry {
    pub location: String,
    pub last_modified: Option<String>,
    pub priority: Option<f64>,
    pub change_frequency: Option<String>,
}

pub trait ContentMetadataProvider: Send + Sync {
    fn resolve(&self, context: &DocumentContext<'_>) -> Result<Option<ContentMetadata>>;
    fn sitemap_entries(&self, site_url: &str, limit: u32, offset: u32) -> Result<Vec<SitemapEntry>>;
}

#[derive(Debug, Clone, Default)]
pub struct RobotsMetadata {
    pub index: bool,
    pub follow: bool,
}

#[derive(Debug, Clone, Default)]
pub struct OpenGraphMetadata {
    pub kind: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub url: Option<String>,
    pub image: Option<String>,
    pub site_name: Option<String>,
    pub locale: Option<String>,
    pub article_published_time: Option<String>,
    pub article_modified_time: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct TwitterMetadata {
    pub card: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub image: Option<String>,
    pub site: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct DocumentMetadata {
    pub title: Option<String>,
    pub description: Option<String>,
    pub canonical_url: Option<String>,
    pub robots: Option<RobotsMetadata>,
    pub open_graph: Option<OpenGraphMetadata>,
    pub twitter: Option<TwitterMetadata>,
}

pub struct PublicRouteResponse {
    pub status: StatusCode,
    pub content_type: &'static str,
    pub cache_control: &'static str,
    pub etag: Option<String>,
    pub body: String,
}

pub trait GlobalExtensionProvider: Send + Sync {
    fn plugin_id(&self) -> &'static str;
    fn kinds(&self) -> &'static [GlobalExtensionKind];
    fn document_metadata(&self, _context: &DocumentContext<'_>) -> Result<Option<DocumentMetadata>> {
        Ok(None)
    }
    fn public_paths(&self) -> &'static [&'static str] {
        &[]
    }
    fn reserved_public_prefixes(&self) -> &'static [&'static str] {
        &[]
    }
    fn claims_public_path(&self, path: &str) -> bool {
        self.public_paths().contains(&path)
    }
    fn render_public_route(&self, _path: &str) -> Result<Option<PublicRouteResponse>> {
        Ok(None)
    }
    fn invalidate_public_route_cache(&self) {}
}

pub struct GlobalExtensionRegistry {
    settings_db: Arc<dyn SettingsRepository>,
    plugin_registry: Arc<PluginRegistry>,
    providers: Vec<Arc<dyn GlobalExtensionProvider>>,
    content_providers: Vec<Arc<dyn ContentMetadataProvider>>,
    route_claims: PublicRouteClaims,
}

struct PublicRouteClaims {
    cms_prefixes: &'static [&'static str],
    page_paths: HashSet<String>,
    extension_paths: HashMap<String, &'static str>,
    extension_prefixes: HashMap<String, &'static str>,
}

impl PublicRouteClaims {
    fn new(page_paths: impl IntoIterator<Item = String>) -> Self {
        Self {
            cms_prefixes: &["/api/", "/themes/", "/uploads/", "/admin/"],
            page_paths: page_paths.into_iter().collect(),
            extension_paths: HashMap::new(),
            extension_prefixes: HashMap::new(),
        }
    }

    fn validate_extension(&self, path: &str) -> Result<()> {
        if !path.starts_with('/')
            || self.cms_prefixes.iter().any(|prefix| {
                path.starts_with(prefix) || path == prefix.trim_end_matches('/')
            })
            || self.page_paths.contains(path)
            || self.extension_paths.contains_key(path)
            || self.extension_prefixes.keys().any(|prefix| path.starts_with(prefix))
        {
            anyhow::bail!("route is reserved or already claimed");
        }
        Ok(())
    }

    fn claim_extension(&mut self, path: &str, plugin_id: &'static str) {
        self.extension_paths.insert(path.to_string(), plugin_id);
    }

    fn extension_claims(&self, path: &str) -> bool {
        self.extension_paths.contains_key(path)
            || self.extension_prefixes.keys().any(|prefix| path.starts_with(prefix))
    }

    fn validate_extension_prefix(&self, prefix: &str) -> Result<()> {
        if !prefix.starts_with('/')
            || self.cms_prefixes.iter().any(|reserved| {
                prefix.starts_with(reserved) || reserved.starts_with(prefix)
            })
            || self.page_paths.iter().any(|path| path.starts_with(prefix))
            || self.extension_paths.keys().any(|path| path.starts_with(prefix))
            || self.extension_prefixes.keys().any(|claimed| {
                claimed.starts_with(prefix) || prefix.starts_with(claimed)
            })
        {
            anyhow::bail!("route prefix is reserved or already claimed");
        }
        Ok(())
    }

    fn claim_extension_prefix(&mut self, prefix: &str, plugin_id: &'static str) {
        self.extension_prefixes.insert(prefix.to_string(), plugin_id);
    }
}

impl GlobalExtensionRegistry {
    pub fn new(
        settings_db: Arc<dyn SettingsRepository>,
        plugin_registry: Arc<PluginRegistry>,
        existing_page_paths: impl IntoIterator<Item = String>,
    ) -> Self {
        Self {
            settings_db,
            plugin_registry,
            providers: Vec::new(),
            content_providers: Vec::new(),
            route_claims: PublicRouteClaims::new(existing_page_paths),
        }
    }

    /// Content titles belong to Core, even when the optional SEO extension is off.
    pub fn register_core_content_metadata(
        &mut self,
        content_db: Arc<dyn ContentRepository>,
        plugin_db: Arc<dyn PluginRepository>,
    ) {
        self.content_providers.push(Arc::new(BlogContentMetadataProvider {
            content_db,
            blog_db: Arc::new(BlogRepositoryAdapter(plugin_db)),
        }));
    }

    pub fn register(&mut self, provider: Arc<dyn GlobalExtensionProvider>) -> Result<()> {
        let mut declared_paths = HashSet::new();
        for path in provider.public_paths() {
            if !declared_paths.insert(*path) || self.route_claims.validate_extension(path).is_err() {
                anyhow::bail!(
                    "Plugin '{}' declares invalid or conflicting public extension route '{}'",
                    provider.plugin_id(),
                    path
                );
            }
        }
        for prefix in provider.reserved_public_prefixes() {
            if self.route_claims.validate_extension_prefix(prefix).is_err() {
                anyhow::bail!(
                    "Plugin '{}' declares invalid or conflicting public extension prefix '{}'",
                    provider.plugin_id(),
                    prefix
                );
            }
        }
        for path in provider.public_paths() {
            self.route_claims.claim_extension(path, provider.plugin_id());
        }
        for prefix in provider.reserved_public_prefixes() {
            self.route_claims.claim_extension_prefix(prefix, provider.plugin_id());
        }
        self.providers.push(provider);
        Ok(())
    }

    pub fn claims_public_path(&self, path: &str) -> bool {
        self.route_claims.extension_claims(path)
            || self.providers.iter().any(|provider| provider.claims_public_path(path))
    }

    async fn provider_enabled(
        &self,
        provider: &dyn GlobalExtensionProvider,
        kind: GlobalExtensionKind,
    ) -> bool {
        if !provider.kinds().contains(&kind) {
            return false;
        }
        let Some(manifest) = self.plugin_registry.get_manifest(provider.plugin_id()).await else {
            return false;
        };
        let declares_extension = manifest
            .metadata
            .get("extensions")
            .and_then(Value::as_array)
            .is_some_and(|extensions| {
                extensions.iter().any(|extension| {
                    extension.as_str() == Some(kind.manifest_name())
                })
            });
        if !declares_extension {
            tracing::warn!(
                plugin = provider.plugin_id(),
                extension = kind.manifest_name(),
                "Global extension provider omitted its required manifest declaration"
            );
            return false;
        }
        let optional = manifest
            .metadata
            .get("optional")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        !optional || self.optional_plugin_is_enabled(provider.plugin_id())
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

    pub async fn render_document_head(
        &self,
        context: &DocumentContext<'_>,
        fallback_title: Option<&str>,
    ) -> Result<String> {
        let mut metadata = DocumentMetadata::default();
        let mut contributed = false;
        let mut seo_enabled = false;
        for provider in &self.providers {
            if self
                .provider_enabled(provider.as_ref(), GlobalExtensionKind::DocumentHead)
                .await
            {
                seo_enabled |= provider.plugin_id() == "seo";
                match provider.document_metadata(context) {
                    Ok(Some(contribution)) => {
                        merge_metadata(&mut metadata, contribution);
                        contributed = true;
                    }
                    Ok(None) => {}
                    Err(error) => {
                        tracing::warn!(
                            plugin = provider.plugin_id(),
                            %error,
                            "Global metadata provider failed; using safe fallback metadata"
                        );
                    }
                }
            }
        }
        let identity = rendering_site_identity(self.settings_db.as_ref());
        let mut content_title = None;
        for provider in &self.content_providers {
            match provider.resolve(context) {
                Ok(Some(content)) => {
                    if let Some(title) = content.title.filter(|title| !title.trim().is_empty()) {
                        content_title = Some(title);
                        break;
                    }
                }
                Ok(None) => {}
                Err(error) => tracing::warn!(%error, "Core content metadata unavailable"),
            }
        }
        let explicit_title = content_title.as_deref()
            .or_else(|| nonempty_text(context.layout.get("browser_title")))
            .or_else(|| seo_enabled.then(|| nonempty_text(context.layout.pointer("/seo/title"))).flatten())
            .or_else(|| (!identity.title.is_empty()).then_some(identity.title.as_str()));
        if let Some(title) = explicit_title {
            metadata.title = Some(title.to_string());
            contributed = true;
        }
        let mut html = serialize_document_metadata(contributed.then_some(&metadata), fallback_title);
        if !identity.favicon_url.is_empty() {
            html.push_str("<link rel=\"icon\" href=\"");
            html.push_str(&escape_html(&identity.favicon_url));
            html.push_str("\">\n");
        }
        Ok(html)
    }

    pub async fn render_public_route(&self, path: &str) -> Result<Option<PublicRouteResponse>> {
        for provider in &self.providers {
            if !provider.claims_public_path(path) {
                continue;
            }
            if self
                .provider_enabled(provider.as_ref(), GlobalExtensionKind::PublicRoutes)
                .await
            {
                return provider.render_public_route(path);
            }
        }
        Ok(None)
    }

    pub fn invalidate_public_route_cache(&self) {
        for provider in &self.providers {
            provider.invalidate_public_route_cache();
        }
    }
}

fn rendering_site_identity(settings: &dyn SettingsRepository) -> crate::site_identity::SiteIdentity {
    crate::site_identity::SiteIdentity::load(settings).unwrap_or_else(|error| {
        tracing::warn!(%error, "Website identity unavailable; retaining legacy metadata");
        crate::site_identity::SiteIdentity::default()
    })
}

fn nonempty_text(value: Option<&Value>) -> Option<&str> {
    value.and_then(Value::as_str).map(str::trim).filter(|text| !text.is_empty())
}

fn merge_metadata(target: &mut DocumentMetadata, contribution: DocumentMetadata) {
    if contribution.title.is_some() {
        target.title = contribution.title;
    }
    if contribution.description.is_some() {
        target.description = contribution.description;
    }
    if contribution.canonical_url.is_some() {
        target.canonical_url = contribution.canonical_url;
    }
    if contribution.robots.is_some() {
        target.robots = contribution.robots;
    }
    if contribution.open_graph.is_some() {
        target.open_graph = contribution.open_graph;
    }
    if contribution.twitter.is_some() {
        target.twitter = contribution.twitter;
    }
}

fn serialize_document_metadata(
    metadata: Option<&DocumentMetadata>,
    fallback_title: Option<&str>,
) -> String {
    let mut html = String::new();
    let title = metadata
        .and_then(|value| value.title.as_deref())
        .or(fallback_title)
        .filter(|value| !value.is_empty());
    if let Some(title) = title {
        html.push_str("<title>");
        html.push_str(&escape_html(title));
        html.push_str("</title>\n");
    }
    let Some(metadata) = metadata else {
        return html;
    };
    push_meta_name(&mut html, "description", metadata.description.as_deref());
    if let Some(robots) = &metadata.robots {
        push_meta_name(
            &mut html,
            "robots",
            Some(&format!(
                "{}, {}",
                if robots.index { "index" } else { "noindex" },
                if robots.follow { "follow" } else { "nofollow" }
            )),
        );
    }
    if let Some(canonical) = metadata.canonical_url.as_deref() {
        html.push_str("<link rel=\"canonical\" href=\"");
        html.push_str(&escape_html(canonical));
        html.push_str("\">\n");
    }
    if let Some(open_graph) = &metadata.open_graph {
        push_meta_property(&mut html, "og:type", Some(&open_graph.kind));
        push_meta_property(&mut html, "og:title", open_graph.title.as_deref());
        push_meta_property(
            &mut html,
            "og:description",
            open_graph.description.as_deref(),
        );
        push_meta_property(&mut html, "og:url", open_graph.url.as_deref());
        push_meta_property(&mut html, "og:image", open_graph.image.as_deref());
        push_meta_property(&mut html, "og:site_name", open_graph.site_name.as_deref());
        push_meta_property(&mut html, "og:locale", open_graph.locale.as_deref());
        push_meta_property(
            &mut html,
            "article:published_time",
            open_graph.article_published_time.as_deref(),
        );
        push_meta_property(
            &mut html,
            "article:modified_time",
            open_graph.article_modified_time.as_deref(),
        );
    }
    if let Some(twitter) = &metadata.twitter {
        push_meta_name(&mut html, "twitter:card", Some(&twitter.card));
        push_meta_name(&mut html, "twitter:title", twitter.title.as_deref());
        push_meta_name(
            &mut html,
            "twitter:description",
            twitter.description.as_deref(),
        );
        push_meta_name(&mut html, "twitter:image", twitter.image.as_deref());
        push_meta_name(&mut html, "twitter:site", twitter.site.as_deref());
    }
    html
}

fn push_meta_name(html: &mut String, name: &str, content: Option<&str>) {
    if let Some(content) = content.filter(|value| !value.is_empty()) {
        html.push_str("<meta name=\"");
        html.push_str(name);
        html.push_str("\" content=\"");
        html.push_str(&escape_html(content));
        html.push_str("\">\n");
    }
}

fn push_meta_property(html: &mut String, property: &str, content: Option<&str>) {
    if let Some(content) = content.filter(|value| !value.is_empty()) {
        html.push_str("<meta property=\"");
        html.push_str(property);
        html.push_str("\" content=\"");
        html.push_str(&escape_html(content));
        html.push_str("\">\n");
    }
}

fn escape_html(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#x27;")
}

pub struct SeoExtension {
    content_db: Arc<dyn ContentRepository>,
    settings_db: Arc<dyn SettingsRepository>,
    content_providers: Vec<Arc<dyn ContentMetadataProvider>>,
    sitemap_cache: Mutex<Option<HashMap<String, CachedSitemap>>>,
}

#[derive(Clone)]
struct CachedSitemap {
    body: String,
    etag: String,
}

const SITEMAP_PAGE_SIZE: u32 = 50_000;
const SITEMAP_MAX_BYTES: usize = 50 * 1024 * 1024;

impl SeoExtension {
    pub fn new(
        content_db: Arc<dyn ContentRepository>,
        plugin_db: Arc<dyn PluginRepository>,
        settings_db: Arc<dyn SettingsRepository>,
    ) -> Self {
        let blog_provider = Arc::new(BlogContentMetadataProvider {
            content_db: content_db.clone(),
            blog_db: Arc::new(BlogRepositoryAdapter(plugin_db.clone())),
        });
        let mut extension = Self {
            content_db,
            settings_db,
            content_providers: Vec::new(),
            sitemap_cache: Mutex::new(None),
        };
        extension.register_content_provider(blog_provider);
        extension
    }

    pub fn register_content_provider(
        &mut self,
        provider: Arc<dyn ContentMetadataProvider>,
    ) {
        self.content_providers.push(provider);
    }

    fn settings(&self) -> Value {
        let mut settings = crate::api::seo_defaults();
        let stored = self
            .settings_db
            .get_setting(crate::api::SEO_SETTING)
            .ok()
            .flatten()
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .and_then(|value| value.as_object().cloned());
        if let (Some(defaults), Some(values)) = (settings.as_object_mut(), stored) {
            defaults.extend(values);
        }
        if let Ok(Some(site_url)) = self
            .settings_db
            .get_setting(crate::api::PUBLIC_SITE_URL_SETTING)
        {
            settings["site_url"] = Value::String(site_url);
        }
        settings
    }

    fn sitemap(&self, path: &str, site_url: &str) -> Result<Option<CachedSitemap>> {
        if let Some(cached) = self
            .sitemap_cache
            .lock()
            .map_err(|_| anyhow::anyhow!("sitemap cache lock poisoned"))?
            .as_ref()
            .and_then(|documents| documents.get(path))
            .cloned()
        {
            return Ok(Some(cached));
        }
        let url_policy = PublicUrlPolicy::new(site_url);
        let mut entries = Vec::new();
        let batch_size = 10_000_u32;
        let mut offset = 0_u32;
        loop {
            let pages = self.content_db.list_sitemap_pages(batch_size, offset)?;
            let page_count = pages.len();
            entries.extend(pages.into_iter().map(|page| {
                let seo = page.seo.as_ref();
                SitemapEntry {
                    location: seo
                        .and_then(|value| value.get("canonical_url"))
                        .and_then(Value::as_str)
                        .and_then(|value| url_policy.normalize_same_origin_canonical(value))
                        .or_else(|| url_policy.canonical_for_path(&page.path))
                        .unwrap_or_default(),
                    last_modified: normalize_unix_time(page.updated_at),
                    priority: seo
                        .and_then(|value| value.get("sitemap_priority"))
                        .and_then(Value::as_f64),
                    change_frequency: seo
                        .and_then(|value| value.get("change_frequency"))
                        .and_then(Value::as_str)
                        .map(str::to_string),
                }
            }));
            if page_count < batch_size as usize { break; }
            offset = offset.saturating_add(batch_size);
        }
        for provider in &self.content_providers {
            let mut offset = 0_u32;
            loop {
                let provider_entries = provider.sitemap_entries(site_url, batch_size, offset)?;
                let entry_count = provider_entries.len();
                entries.extend(provider_entries);
                if entry_count < batch_size as usize { break; }
                offset = offset.saturating_add(batch_size);
            }
        }
        let documents = build_sitemap_documents(site_url, entries)?;
        let result = documents.get(path).cloned();
        *self
            .sitemap_cache
            .lock()
            .map_err(|_| anyhow::anyhow!("sitemap cache lock poisoned"))? = Some(documents);
        Ok(result)
    }
}

impl GlobalExtensionProvider for SeoExtension {
    fn plugin_id(&self) -> &'static str {
        "seo"
    }

    fn kinds(&self) -> &'static [GlobalExtensionKind] {
        &[GlobalExtensionKind::DocumentHead, GlobalExtensionKind::PublicRoutes]
    }

    fn document_metadata(&self, context: &DocumentContext<'_>) -> Result<Option<DocumentMetadata>> {
        let settings = self.settings();
        let page_title = context.layout.get("title").and_then(Value::as_str).unwrap_or("");
        let seo = context.layout.get("seo").and_then(Value::as_object);
        let mut content_metadata = None;
        for provider in &self.content_providers {
            if let Some(resolved) = provider.resolve(context)? {
                content_metadata = Some(resolved);
                break;
            }
        }
        let override_text = |key: &str| {
            seo.and_then(|values| values.get(key))
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
        };
        let site_name = settings["site_name"].as_str().unwrap_or("");
        let content_title = content_metadata
            .as_ref()
            .and_then(|content| content.title.as_deref());
        let identity = rendering_site_identity(self.settings_db.as_ref());
        let browser_title = nonempty_text(context.layout.get("browser_title"));
        let identity_title = (!identity.title.is_empty()).then_some(identity.title.as_str());
        let explicit_title = content_title.or(browser_title).or_else(|| override_text("title")).or(identity_title);
        let raw_title = explicit_title.unwrap_or(page_title);
        let title = if explicit_title.is_some() {
            raw_title.to_string()
        } else if !raw_title.is_empty() && !site_name.is_empty() {
            settings["title_template"]
                .as_str()
                .unwrap_or("%page% | %site%")
                .replace("%page%", raw_title)
                .replace("%site%", site_name)
        } else if !raw_title.is_empty() {
            raw_title.to_string()
        } else {
            site_name.to_string()
        };
        let description = content_metadata
            .as_ref()
            .and_then(|content| content.description.clone())
            .or_else(|| override_text("description").map(str::to_string))
            .or_else(|| {
                settings["default_description"]
                    .as_str()
                    .filter(|value| !value.is_empty())
                    .map(str::to_string)
            });
        let url_policy = PublicUrlPolicy::new(settings["site_url"].as_str().unwrap_or(""));
        let effective_path = context.route_params.iter().fold(
            context.page_path.to_string(),
            |path, (key, value)| path.replace(&format!(":{key}"), value),
        );
        let default_canonical = url_policy.canonical_for_path(&effective_path);
        let canonical = content_metadata
            .as_ref()
            .and_then(|content| content.canonical_url.clone())
            .or_else(|| override_text("canonical_url").map(str::to_string))
            .and_then(|value| url_policy.normalize_canonical(&value))
            .or(default_canonical);
        let index = !context.preview_mode
            && content_metadata
                .as_ref()
                .and_then(|content| content.index)
                .unwrap_or(true)
            && seo.and_then(|values| values.get("index")).and_then(Value::as_bool)
                .unwrap_or_else(|| settings["default_index"].as_bool().unwrap_or(true));
        let follow = !context.preview_mode
            && content_metadata
                .as_ref()
                .and_then(|content| content.follow)
                .unwrap_or(true)
            && seo.and_then(|values| values.get("follow")).and_then(Value::as_bool)
                .unwrap_or_else(|| settings["default_follow"].as_bool().unwrap_or(true));
        let social_title = content_metadata
            .as_ref()
            .and_then(|content| content.social_title.clone())
            .or_else(|| override_text("social_title").map(str::to_string))
            .unwrap_or_else(|| title.clone());
        let social_description = content_metadata
            .as_ref()
            .and_then(|content| content.social_description.clone())
            .or_else(|| override_text("social_description").map(str::to_string))
            .or_else(|| description.clone());
        let social_image = content_metadata
            .as_ref()
            .and_then(|content| content.social_image.clone())
            .or_else(|| override_text("social_image").map(str::to_string))
            .or_else(|| settings["default_social_image"].as_str().map(str::to_string))
            .and_then(|value| url_policy.normalize_social_image(&value));
        let open_graph = OpenGraphMetadata {
            kind: content_metadata
                .as_ref()
                .and_then(|content| content.kind.clone())
                .unwrap_or_else(|| "website".to_string()),
            title: (!social_title.is_empty()).then_some(social_title.clone()),
            description: social_description.clone(),
            url: canonical.clone(),
            image: social_image.clone(),
            site_name: (!site_name.is_empty()).then(|| site_name.to_string()),
            locale: settings["locale"].as_str().filter(|value| !value.is_empty()).map(str::to_string),
            article_published_time: content_metadata
                .as_ref()
                .and_then(|content| content.published_time.clone()),
            article_modified_time: content_metadata
                .as_ref()
                .and_then(|content| content.modified_time.clone()),
        };
        let twitter = TwitterMetadata {
            card: settings["twitter_card"].as_str().unwrap_or("summary_large_image").to_string(),
            title: (!social_title.is_empty()).then_some(social_title),
            description: social_description,
            image: social_image,
            site: settings["twitter_site"].as_str().filter(|value| !value.is_empty()).map(str::to_string),
        };
        Ok(Some(DocumentMetadata {
            title: (!title.is_empty()).then_some(title),
            description,
            canonical_url: canonical,
            robots: Some(RobotsMetadata { index, follow }),
            open_graph: Some(open_graph),
            twitter: Some(twitter),
        }))
    }

    fn public_paths(&self) -> &'static [&'static str] {
        &["/robots.txt", "/sitemap.xml"]
    }

    fn claims_public_path(&self, path: &str) -> bool {
        self.public_paths().contains(&path) || is_sitemap_shard_path(path)
    }

    fn reserved_public_prefixes(&self) -> &'static [&'static str] {
        &["/sitemap-"]
    }

    fn render_public_route(&self, path: &str) -> Result<Option<PublicRouteResponse>> {
        let settings = self.settings();
        let url_policy = PublicUrlPolicy::new(settings["site_url"].as_str().unwrap_or(""));
        let site_url = url_policy.site_origin();
        let response = match path {
            "/robots.txt" => {
                let mut body = "User-agent: *\nDisallow: /api/\nDisallow: /admin/\n".to_string();
                if let Some(rules) = settings["robots_extra"]
                    .as_str()
                    .and_then(crate::api::parse_robots_rules)
                {
                    for (directive, argument) in rules {
                        body.push_str(&directive);
                        body.push_str(": ");
                        body.push_str(&argument);
                        body.push('\n');
                    }
                }
                if settings["sitemap_enabled"].as_bool() == Some(true) {
                    if let Some(site_url) = site_url.as_deref() {
                        body.push_str(&format!("Sitemap: {site_url}/sitemap.xml\n"));
                    }
                }
                let etag = format!("\"{:x}\"", Sha256::digest(body.as_bytes()));
                PublicRouteResponse {
                    status: StatusCode::OK,
                    content_type: "text/plain; charset=utf-8",
                    cache_control: "public, max-age=300, must-revalidate",
                    etag: Some(etag),
                    body,
                }
            }
            path if (path == "/sitemap.xml" || is_sitemap_shard_path(path))
                && settings["sitemap_enabled"].as_bool() != Some(true) => {
                PublicRouteResponse {
                    status: StatusCode::NOT_FOUND,
                    content_type: "text/plain; charset=utf-8",
                    cache_control: "no-store",
                    etag: None,
                    body: String::new(),
                }
            }
            path if (path == "/sitemap.xml" || is_sitemap_shard_path(path)) && site_url.is_none() => PublicRouteResponse {
                status: StatusCode::SERVICE_UNAVAILABLE,
                content_type: "text/plain; charset=utf-8",
                cache_control: "no-store",
                etag: None,
                body: "Configure the public site URL before publishing a sitemap.".to_string(),
            },
            path if path == "/sitemap.xml" || is_sitemap_shard_path(path) => {
                match self.sitemap(path, site_url.as_deref().unwrap_or_default())? {
                    Some(sitemap) => PublicRouteResponse {
                        status: StatusCode::OK,
                        content_type: "application/xml; charset=utf-8",
                        cache_control: "public, max-age=300, stale-while-revalidate=60",
                        etag: Some(sitemap.etag),
                        body: sitemap.body,
                    },
                    None => PublicRouteResponse {
                        status: StatusCode::NOT_FOUND,
                        content_type: "text/plain; charset=utf-8",
                        cache_control: "no-store",
                        etag: None,
                        body: String::new(),
                    },
                }
            }
            _ => return Ok(None),
        };
        Ok(Some(response))
    }

    fn invalidate_public_route_cache(&self) {
        if let Ok(mut cache) = self.sitemap_cache.lock() {
            *cache = None;
        }
    }
}

fn is_sitemap_shard_path(path: &str) -> bool {
    path.strip_prefix("/sitemap-")
        .and_then(|value| value.strip_suffix(".xml"))
        .is_some_and(|value| !value.is_empty() && value.bytes().all(|byte| byte.is_ascii_digit()) && value != "0")
}

struct BlogContentMetadataProvider {
    content_db: Arc<dyn ContentRepository>,
    blog_db: Arc<dyn BlogMetadataRepository>,
}

trait BlogMetadataRepository: Send + Sync {
    fn published_post(&self, slug: &str) -> Result<Option<Value>>;
    fn sitemap_posts(&self, limit: u32, offset: u32) -> Result<Vec<Value>>;
}

struct BlogRepositoryAdapter(Arc<dyn PluginRepository>);

impl BlogMetadataRepository for BlogRepositoryAdapter {
    fn published_post(&self, slug: &str) -> Result<Option<Value>> {
        Ok(self
            .0
            .find_plugin_records(
                "",
                "blog_posts",
                &serde_json::json!({
                    "where": { "slug": slug, "status": "published" },
                    "limit": 1
                }),
            )?
            .into_iter()
            .next())
    }

    fn sitemap_posts(&self, limit: u32, offset: u32) -> Result<Vec<Value>> {
        Ok(self
            .0
            .list_plugin_table_items_paginated("blog_posts", Some(limit), Some(offset))?
            .into_iter()
            .map(|(_, post)| post)
            .collect())
    }
}

impl ContentMetadataProvider for BlogContentMetadataProvider {
    fn resolve(&self, context: &DocumentContext<'_>) -> Result<Option<ContentMetadata>> {
        if !layout_uses_plugin(context.layout, "blog-post") {
            return Ok(None);
        }
        let Some(slug) = context.route_params.get("slug") else {
            return Ok(None);
        };
        let post = self.blog_db.published_post(slug)?;
        let Some(post) = post else {
            return Ok(None);
        };
        Ok(Some(blog_post_metadata(&post)))
    }

    fn sitemap_entries(&self, site_url: &str, limit: u32, offset: u32) -> Result<Vec<SitemapEntry>> {
        let route = self
            .content_db
            .list_pages()?
            .into_iter()
            .find_map(|(id, path, _)| {
                if !path.contains(":slug") {
                    return None;
                }
                self.content_db
                    .get_page(&id)
                    .ok()
                    .flatten()
                    .filter(|(_, layout)| layout_uses_plugin(layout, "blog-post"))
                    .map(|_| path)
            });
        let Some(route) = route else {
            return Ok(Vec::new());
        };
        let posts = self.blog_db.sitemap_posts(limit, offset)?;
        Ok(posts
            .into_iter()
            .filter_map(|post| blog_sitemap_entry(&post, &route, site_url))
            .collect())
    }
}

fn blog_post_metadata(post: &Value) -> ContentMetadata {
    let text = |primary: &str, fallback: Option<&str>| {
        post.get(primary)
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .or_else(|| {
                fallback
                    .and_then(|key| post.get(key))
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
            })
            .map(str::to_string)
    };
    ContentMetadata {
        kind: Some("article".to_string()),
        title: text("seo_title", Some("title")),
        description: text("seo_description", Some("excerpt")),
        canonical_url: text("canonical_url", None),
        social_title: text("social_title", None),
        social_description: text("social_description", None),
        social_image: text("social_image", Some("featured_image")),
        index: post.get("seo_index").and_then(Value::as_bool),
        follow: post.get("seo_follow").and_then(Value::as_bool),
        published_time: post.get("published_at").and_then(normalize_article_time),
        modified_time: post.get("updated_at").and_then(normalize_article_time),
    }
}

fn blog_sitemap_entry(post: &Value, route: &str, site_url: &str) -> Option<SitemapEntry> {
    if post.get("status").and_then(Value::as_str) != Some("published")
        || post.get("seo_index").and_then(Value::as_bool) == Some(false)
        || post.get("include_in_sitemap").and_then(Value::as_bool) == Some(false)
    {
        return None;
    }
    let slug = post.get("slug").and_then(Value::as_str)?;
    let url_policy = PublicUrlPolicy::new(site_url);
    let generated = url_policy.canonical_for_path(&route.replace(":slug", slug))?;
    let location = post
        .get("canonical_url")
        .and_then(Value::as_str)
        .and_then(|value| url_policy.normalize_same_origin_canonical(value))
        .unwrap_or(generated);
    Some(SitemapEntry {
        location,
        last_modified: post.get("updated_at").and_then(normalize_article_time),
        priority: post.get("sitemap_priority").and_then(Value::as_f64),
        change_frequency: post
            .get("change_frequency")
            .and_then(Value::as_str)
            .map(str::to_string),
    })
}

fn layout_uses_plugin(value: &Value, plugin_id: &str) -> bool {
    match value {
        Value::Object(object) => {
            object.get("plugin").and_then(Value::as_str) == Some(plugin_id)
                || object.values().any(|value| layout_uses_plugin(value, plugin_id))
        }
        Value::Array(values) => values.iter().any(|value| layout_uses_plugin(value, plugin_id)),
        _ => false,
    }
}

struct BoundedXmlWriter {
    body: String,
    max_bytes: usize,
}

impl BoundedXmlWriter {
    fn new(max_bytes: usize) -> Self {
        Self {
            body: String::new(),
            max_bytes,
        }
    }

    fn push(&mut self, value: &str) -> Result<()> {
        anyhow::ensure!(
            self.body.len().saturating_add(value.len()) <= self.max_bytes,
            "sitemap exceeds the 50 MB uncompressed protocol limit"
        );
        self.body.push_str(value);
        Ok(())
    }

    fn push_url(&mut self, entry: &SitemapEntry) -> Result<()> {
        let mut element = String::from("  <url><loc>");
        element.push_str(&xml_escape(&entry.location));
        element.push_str("</loc>");
        if let Some(last_modified) = entry.last_modified.as_deref() {
            element.push_str("<lastmod>");
            element.push_str(&xml_escape(last_modified));
            element.push_str("</lastmod>");
        }
        if let Some(frequency) = entry.change_frequency.as_deref().filter(|value| {
            matches!(
                *value,
                "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never"
            )
        }) {
            element.push_str(&format!("<changefreq>{frequency}</changefreq>"));
        }
        if let Some(priority) = entry
            .priority
            .filter(|value| (0.0..=1.0).contains(value))
        {
            element.push_str(&format!("<priority>{priority:.1}</priority>"));
        }
        element.push_str("</url>\n");
        anyhow::ensure!(
            self.body.len().saturating_add(element.len()).saturating_add(11) <= self.max_bytes,
            "sitemap shard is full"
        );
        self.body.push_str(&element);
        Ok(())
    }

    fn finish(self) -> String {
        self.body
    }
}

fn cached_xml(body: String) -> CachedSitemap {
    let etag = format!("\"{:x}\"", Sha256::digest(body.as_bytes()));
    CachedSitemap { body, etag }
}

fn build_sitemap_documents(
    site_url: &str,
    entries: Vec<SitemapEntry>,
) -> Result<HashMap<String, CachedSitemap>> {
    const HEADER: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n";
    const FOOTER: &str = "</urlset>\n";
    let mut shard_bodies = Vec::new();
    let mut writer = BoundedXmlWriter::new(SITEMAP_MAX_BYTES);
    writer.push(HEADER)?;
    let mut shard_entries = 0_u32;
    for entry in entries {
        if shard_entries >= SITEMAP_PAGE_SIZE || writer.push_url(&entry).is_err() {
            anyhow::ensure!(shard_entries > 0, "one sitemap URL exceeds the 50 MB limit");
            writer.push(FOOTER)?;
            shard_bodies.push(writer.finish());
            writer = BoundedXmlWriter::new(SITEMAP_MAX_BYTES);
            writer.push(HEADER)?;
            writer.push_url(&entry)?;
            shard_entries = 1;
        } else {
            shard_entries += 1;
        }
    }
    writer.push(FOOTER)?;
    shard_bodies.push(writer.finish());

    let mut documents = HashMap::new();
    if shard_bodies.len() == 1 {
        documents.insert("/sitemap.xml".to_string(), cached_xml(shard_bodies.remove(0)));
        return Ok(documents);
    }
    let origin = site_url.trim_end_matches('/');
    let mut index = BoundedXmlWriter::new(SITEMAP_MAX_BYTES);
    index.push("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<sitemapindex xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n")?;
    for (position, body) in shard_bodies.into_iter().enumerate() {
        let path = format!("/sitemap-{}.xml", position + 1);
        index.push(&format!("  <sitemap><loc>{}{}</loc></sitemap>\n", xml_escape(origin), path))?;
        documents.insert(path, cached_xml(body));
    }
    index.push("</sitemapindex>\n")?;
    documents.insert("/sitemap.xml".to_string(), cached_xml(index.finish()));
    Ok(documents)
}

fn normalize_unix_time(timestamp: i64) -> Option<String> {
    chrono::DateTime::from_timestamp(timestamp, 0)
        .map(|value| value.date_naive().format("%Y-%m-%d").to_string())
}

struct PublicUrlPolicy {
    site: Option<Url>,
}

impl PublicUrlPolicy {
    fn new(site_url: &str) -> Self {
        Self {
            site: parse_public_http_url(site_url),
        }
    }

    /// CMS routes preserve their authored trailing-slash form. Root is always
    /// represented as `/`, duplicate separators are collapsed, and query or
    /// fragment data can never enter a generated canonical URL.
    fn canonical_for_path(&self, path: &str) -> Option<String> {
        let mut url = self.site.clone()?;
        let had_trailing_slash = path.len() > 1 && path.ends_with('/');
        let mut normalized_path = path
            .split('/')
            .filter(|segment| !segment.is_empty())
            .collect::<Vec<_>>()
            .join("/");
        normalized_path.insert(0, '/');
        if had_trailing_slash && normalized_path != "/" {
            normalized_path.push('/');
        }
        url.set_path(&normalized_path);
        url.set_query(None);
        url.set_fragment(None);
        Some(url.to_string())
    }

    fn site_origin(&self) -> Option<String> {
        let mut url = self.site.clone()?;
        url.set_path("/");
        url.set_query(None);
        url.set_fragment(None);
        Some(url.to_string().trim_end_matches('/').to_string())
    }

    fn normalize_canonical(&self, value: &str) -> Option<String> {
        let mut url = parse_public_http_url(value)?;
        url.set_fragment(None);
        Some(url.to_string())
    }

    fn normalize_same_origin_canonical(&self, value: &str) -> Option<String> {
        let normalized = self.normalize_canonical(value)?;
        let candidate = Url::parse(&normalized).ok()?;
        let site = self.site.as_ref()?;
        same_origin(&candidate, site).then_some(normalized)
    }

    fn normalize_social_image(&self, value: &str) -> Option<String> {
        let mut url = if value.starts_with('/') && !value.starts_with("//") {
            self.site.as_ref()?.join(value).ok()?
        } else {
            parse_public_http_url(value)?
        };
        url.set_fragment(None);
        Some(url.to_string())
    }
}

fn parse_public_http_url(value: &str) -> Option<Url> {
    let url = Url::parse(value).ok()?;
    (matches!(url.scheme(), "http" | "https")
        && url.host_str().is_some()
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

fn same_origin(left: &Url, right: &Url) -> bool {
    left.scheme() == right.scheme()
        && left.host_str() == right.host_str()
        && left.port_or_known_default() == right.port_or_known_default()
}

fn normalize_article_time(value: &Value) -> Option<String> {
    if let Some(value) = value.as_str() {
        return chrono::DateTime::parse_from_rfc3339(value)
            .ok()
            .map(|timestamp| timestamp.to_rfc3339());
    }
    value
        .as_i64()
        .and_then(|timestamp| chrono::DateTime::from_timestamp(timestamp, 0))
        .map(|timestamp| timestamp.to_rfc3339())
}

fn xml_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

#[cfg(test)]
#[path = "global_extensions/metadata_tests.rs"]
mod tests;
