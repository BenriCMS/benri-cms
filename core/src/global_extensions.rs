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
        Self {
            content_db,
            settings_db,
            content_providers: vec![blog_provider],
            sitemap_cache: Mutex::new(None),
        }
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
mod tests {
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

}
