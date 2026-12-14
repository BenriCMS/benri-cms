use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use tokio::sync::{Mutex, MutexGuard, RwLock};

// Lazy-initialized CSS minifier with production settings
static CSS_MINIFIER: std::sync::LazyLock<mni::Minifier> =
    std::sync::LazyLock::new(|| mni::Minifier::new(mni::MinifyOptions::production()));

/// Minify CSS content, returns original on error
fn minify_css(css: &str) -> String {
    if css.trim().is_empty() {
        return String::new();
    }
    match CSS_MINIFIER.minify_css(css) {
        Ok(result) => {
            tracing::debug!("CSS minified: {} -> {} bytes", css.len(), result.code.len());
            result.code
        }
        Err(e) => {
            tracing::warn!("CSS minification failed: {}, returning original", e);
            css.to_string()
        }
    }
}

/// Theme colors configuration
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemeColors {
    pub primary: Option<String>,
    pub secondary: Option<String>,
    pub accent: Option<String>,
    pub background: Option<String>,
    pub surface: Option<String>,
    pub surface_elevated: Option<String>,
    pub text: Option<String>,
    pub text_muted: Option<String>,
    pub border: Option<String>,
    pub error: Option<String>,
    pub success: Option<String>,
    pub warning: Option<String>,
}

impl Default for ThemeColors {
    fn default() -> Self {
        Self {
            primary: Some("#0a74da".to_string()),
            secondary: Some("#ff5722".to_string()),
            accent: Some("#6366f1".to_string()),
            background: Some("#ffffff".to_string()),
            surface: Some("#f8fafc".to_string()),
            surface_elevated: Some("#f8fafc".to_string()),
            text: Some("#1e293b".to_string()),
            text_muted: Some("#64748b".to_string()),
            border: Some("#e2e8f0".to_string()),
            error: Some("#ef4444".to_string()),
            success: Some("#22c55e".to_string()),
            warning: Some("#f59e0b".to_string()),
        }
    }
}

/// Theme fonts configuration
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemeFonts {
    pub heading: Option<String>,
    pub body: Option<String>,
    pub mono: Option<String>,
}

impl Default for ThemeFonts {
    fn default() -> Self {
        Self {
            heading: Some("system-ui, -apple-system, sans-serif".to_string()),
            body: Some("system-ui, -apple-system, sans-serif".to_string()),
            mono: Some("ui-monospace, monospace".to_string()),
        }
    }
}

/// Theme spacing configuration
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemeSpacing {
    pub xs: Option<String>,
    pub sm: Option<String>,
    pub md: Option<String>,
    pub lg: Option<String>,
    pub xl: Option<String>,
    #[serde(rename = "2xl")]
    pub xl2: Option<String>,
    #[serde(rename = "3xl")]
    pub xl3: Option<String>,
}

impl Default for ThemeSpacing {
    fn default() -> Self {
        Self {
            xs: Some("0.25rem".to_string()),
            sm: Some("0.5rem".to_string()),
            md: Some("1rem".to_string()),
            lg: Some("1.5rem".to_string()),
            xl: Some("2rem".to_string()),
            xl2: Some("4rem".to_string()),
            xl3: Some("6rem".to_string()),
        }
    }
}

/// Page template - a starter layout for creating new pages
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PageTemplate {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    pub layout: Value,
    /// Optional starter data for site-wide navigation/footer, separate from page content.
    /// Builder initializes these only for administrators and only when absent.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub site_elements: Option<Value>,
}

/// Theme configuration from theme.json
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThemeConfig {
    pub name: String,
    pub version: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub author: Option<String>,
    #[serde(default)]
    pub extends: Option<String>,

    #[serde(default)]
    pub colors: ThemeColors,

    #[serde(default)]
    pub fonts: ThemeFonts,

    #[serde(default)]
    pub spacing: Option<ThemeSpacing>,

    /// Plugin-specific style paths (plugin_id -> CSS path relative to theme dir)
    #[serde(default)]
    pub plugin_styles: HashMap<String, String>,

    /// Page templates - starter layouts (template_id -> path to JSON)
    #[serde(default)]
    pub templates: HashMap<String, String>,

    /// Global CSS files to include
    #[serde(default)]
    pub global_styles: Vec<String>,

    /// Additional metadata
    #[serde(default)]
    pub metadata: Option<Value>,
}

impl ThemeConfig {
    /// Merge this theme config with a base config (for inheritance)
    /// Child config overrides parent config values where defined
    fn merge_with_base(mut self, base: &ThemeConfig) -> Self {
        // Colors - merge individual fields (child overrides parent)
        if self.colors.primary.is_none() {
            self.colors.primary = base.colors.primary.clone();
        }
        if self.colors.secondary.is_none() {
            self.colors.secondary = base.colors.secondary.clone();
        }
        if self.colors.accent.is_none() {
            self.colors.accent = base.colors.accent.clone();
        }
        if self.colors.background.is_none() {
            self.colors.background = base.colors.background.clone();
        }
        if self.colors.surface.is_none() {
            self.colors.surface = base.colors.surface.clone();
        }
        if self.colors.surface_elevated.is_none() {
            self.colors.surface_elevated = base.colors.surface_elevated.clone();
        }
        if self.colors.text.is_none() {
            self.colors.text = base.colors.text.clone();
        }
        if self.colors.text_muted.is_none() {
            self.colors.text_muted = base.colors.text_muted.clone();
        }
        if self.colors.border.is_none() {
            self.colors.border = base.colors.border.clone();
        }
        if self.colors.error.is_none() {
            self.colors.error = base.colors.error.clone();
        }
        if self.colors.success.is_none() {
            self.colors.success = base.colors.success.clone();
        }
        if self.colors.warning.is_none() {
            self.colors.warning = base.colors.warning.clone();
        }

        // Fonts - merge individual fields (child overrides parent)
        if self.fonts.heading.is_none() {
            self.fonts.heading = base.fonts.heading.clone();
        }
        if self.fonts.body.is_none() {
            self.fonts.body = base.fonts.body.clone();
        }
        if self.fonts.mono.is_none() {
            self.fonts.mono = base.fonts.mono.clone();
        }

        // Spacing - merge if child doesn't have spacing
        if self.spacing.is_none() {
            self.spacing = base.spacing.clone();
        }

        // Plugin styles - merge maps, child overrides parent
        for (plugin_id, style_path) in &base.plugin_styles {
            if !self.plugin_styles.contains_key(plugin_id) {
                self.plugin_styles
                    .insert(plugin_id.clone(), style_path.clone());
            }
        }

        // Templates - merge maps, child overrides parent
        for (template_id, template_path) in &base.templates {
            if !self.templates.contains_key(template_id) {
                self.templates
                    .insert(template_id.clone(), template_path.clone());
            }
        }

        // Global styles - merge arrays, child overrides parent
        if self.global_styles.is_empty() {
            self.global_styles = base.global_styles.clone();
        }

        // Metadata - merge if child doesn't have metadata
        if self.metadata.is_none() {
            self.metadata = base.metadata.clone();
        }

        self
    }
}

/// A loaded theme with its assets
#[derive(Debug, Clone)]
pub struct Theme {
    pub id: String,
    pub config: ThemeConfig,
    pub dir: PathBuf,
    /// Cached CSS content for plugins
    plugin_css_cache: HashMap<String, String>,
    /// Cached global CSS
    global_css: String,
    /// CSS variables generated from config
    css_variables: String,
    /// Cached page templates
    templates_cache: HashMap<String, PageTemplate>,
}

impl Theme {
    /// Load a theme from directory, optionally extending from a base theme
    pub fn load(dir: &Path) -> Result<Self> {
        Self::load_with_base(dir, None)
    }

    /// Load a theme from directory with optional base theme inheritance
    pub fn load_with_base(dir: &Path, base_theme: Option<&Theme>) -> Result<Self> {
        let theme_json_path = dir.join("theme.json");
        let mut config: ThemeConfig = serde_json::from_str(
            &fs::read_to_string(&theme_json_path)
                .with_context(|| format!("Failed to read theme.json from {:?}", dir))?,
        )
        .with_context(|| format!("Failed to parse theme.json from {:?}", dir))?;

        let local_plugin_styles = config.plugin_styles.clone();

        // If this theme extends another theme, merge configurations
        if let Some(base) = base_theme {
            config = config.merge_with_base(&base.config);
        }

        // Generate theme ID from directory name
        let id = dir
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("unknown")
            .to_string();

        // Generate CSS variables from theme config (minified)
        let css_variables = minify_css(&Self::generate_css_variables(&config));

        // Load global CSS - first inherit from base, then try to load local overrides
        let global_css = if let Some(base) = base_theme {
            // Start with base theme's global CSS
            let mut css = base.global_css.clone();
            // Try to load local global styles that override base
            let mut local_css_raw = String::new();
            for style_path in &config.global_styles {
                let full_path = dir.join(style_path);
                if full_path.exists() {
                    if let Ok(content) = fs::read_to_string(&full_path) {
                        local_css_raw.push_str(&content);
                        local_css_raw.push('\n');
                    }
                }
            }
            if !local_css_raw.is_empty() {
                // Child has its own global styles, use those instead
                css = minify_css(&local_css_raw);
            }
            css
        } else {
            // No base theme, load normally
            let mut global_css_raw = String::new();
            for style_path in &config.global_styles {
                let full_path = dir.join(style_path);
                if full_path.exists() {
                    if let Ok(content) = fs::read_to_string(&full_path) {
                        global_css_raw.push_str(&content);
                        global_css_raw.push('\n');
                    }
                }
            }
            minify_css(&global_css_raw)
        };

        // Pre-cache plugin CSS - first inherit from base, then override with local files
        let mut plugin_css_cache = HashMap::new();

        // First, copy all CSS from base theme
        if let Some(base) = base_theme {
            plugin_css_cache = base.plugin_css_cache.clone();
        }

        // Then, load local plugin CSS files (these override inherited ones)
        for (plugin_id, css_path) in &config.plugin_styles {
            let full_path = dir.join(css_path);
            if full_path.exists() {
                if let Ok(content) = fs::read_to_string(&full_path) {
                    plugin_css_cache.insert(plugin_id.clone(), minify_css(&content));
                }
            }
            // If file doesn't exist locally but we already have it from base, keep it
        }

        // Auto-discover plugin CSS files from plugin_styles/ directory
        // Any <plugin-id>.css file found here is loaded automatically,
        // without needing an explicit entry in theme.json's plugin_styles map.
        // Explicit entries in theme.json take precedence over auto-discovered files.
        let plugin_styles_dir = dir.join("plugin_styles");
        if plugin_styles_dir.exists() {
            if let Ok(entries) = fs::read_dir(&plugin_styles_dir) {
                for entry in entries.flatten() {
                    let filename = entry.file_name().to_string_lossy().to_string();
                    if let Some(plugin_id) = filename.strip_suffix(".css") {
                        if !local_plugin_styles.contains_key(plugin_id) {
                            if let Ok(content) = fs::read_to_string(entry.path()) {
                                tracing::debug!("Auto-discovered plugin CSS for '{}'", plugin_id);
                                plugin_css_cache
                                    .insert(plugin_id.to_string(), minify_css(&content));
                            }
                        }
                    }
                }
            }
        }

        // Pre-cache page templates - first inherit from base, then override with local
        let mut templates_cache = HashMap::new();

        // First, copy all templates from base theme
        if let Some(base) = base_theme {
            templates_cache = base.templates_cache.clone();
        }

        // Then, load local templates (these override inherited ones)
        for (template_id, template_path) in &config.templates {
            let full_path = dir.join(template_path);
            if full_path.exists() {
                if let Ok(content) = fs::read_to_string(&full_path) {
                    if let Ok(template) = serde_json::from_str::<PageTemplate>(&content) {
                        templates_cache.insert(template_id.clone(), template);
                    } else {
                        tracing::warn!(
                            "Failed to parse template '{}' from {:?}",
                            template_id,
                            full_path
                        );
                    }
                }
            }
            // If file doesn't exist locally but we already have it from base, keep it
        }

        Ok(Self {
            id,
            config,
            dir: dir.to_path_buf(),
            plugin_css_cache,
            global_css,
            css_variables,
            templates_cache,
        })
    }

    /// Generate CSS custom properties from theme config
    fn generate_css_variables(config: &ThemeConfig) -> String {
        let mut css = String::from(":root {\n");

        // Colors
        if let Some(primary) = &config.colors.primary {
            css.push_str(&format!("  --theme-primary: {};\n", primary));
        }
        if let Some(secondary) = &config.colors.secondary {
            css.push_str(&format!("  --theme-secondary: {};\n", secondary));
        }
        if let Some(accent) = &config.colors.accent {
            css.push_str(&format!("  --theme-accent: {};\n", accent));
        }
        if let Some(bg) = &config.colors.background {
            css.push_str(&format!("  --theme-background: {};\n", bg));
        }
        if let Some(surface) = &config.colors.surface {
            css.push_str(&format!("  --theme-surface: {};\n", surface));
        }
        if let Some(surface_elevated) = &config.colors.surface_elevated {
            css.push_str(&format!(
                "  --theme-surface-elevated: {};\n",
                surface_elevated
            ));
        }
        if let Some(text) = &config.colors.text {
            css.push_str(&format!("  --theme-text: {};\n", text));
        }
        if let Some(text_muted) = &config.colors.text_muted {
            css.push_str(&format!("  --theme-text-muted: {};\n", text_muted));
        }
        if let Some(border) = &config.colors.border {
            css.push_str(&format!("  --theme-border: {};\n", border));
        }
        if let Some(error) = &config.colors.error {
            css.push_str(&format!("  --theme-error: {};\n", error));
        }
        if let Some(success) = &config.colors.success {
            css.push_str(&format!("  --theme-success: {};\n", success));
        }
        if let Some(warning) = &config.colors.warning {
            css.push_str(&format!("  --theme-warning: {};\n", warning));
        }

        // Fonts
        if let Some(heading) = &config.fonts.heading {
            css.push_str(&format!("  --theme-font-heading: {};\n", heading));
        }
        if let Some(body) = &config.fonts.body {
            css.push_str(&format!("  --theme-font-body: {};\n", body));
        }
        if let Some(mono) = &config.fonts.mono {
            css.push_str(&format!("  --theme-font-mono: {};\n", mono));
        }

        // Spacing
        if let Some(spacing) = &config.spacing {
            if let Some(xs) = &spacing.xs {
                css.push_str(&format!("  --theme-spacing-xs: {};\n", xs));
            }
            if let Some(sm) = &spacing.sm {
                css.push_str(&format!("  --theme-spacing-sm: {};\n", sm));
            }
            if let Some(md) = &spacing.md {
                css.push_str(&format!("  --theme-spacing-md: {};\n", md));
            }
            if let Some(lg) = &spacing.lg {
                css.push_str(&format!("  --theme-spacing-lg: {};\n", lg));
            }
            if let Some(xl) = &spacing.xl {
                css.push_str(&format!("  --theme-spacing-xl: {};\n", xl));
            }
            if let Some(xl2) = &spacing.xl2 {
                css.push_str(&format!("  --theme-spacing-2xl: {};\n", xl2));
            }
            if let Some(xl3) = &spacing.xl3 {
                css.push_str(&format!("  --theme-spacing-3xl: {};\n", xl3));
            }
        }

        css.push_str("}\n");
        css
    }

    /// Get CSS for a specific plugin
    pub fn get_plugin_css(&self, plugin_id: &str) -> Option<&str> {
        self.plugin_css_cache.get(plugin_id).map(|s| s.as_str())
    }

    /// Get only plugin CSS, without theme variables or global theme styles.
    pub fn get_plugins_css(&self, plugin_ids: &[&str]) -> String {
        let mut css = String::with_capacity(plugin_ids.len() * 1024);

        for plugin_id in plugin_ids {
            if let Some(plugin_css) = self.get_plugin_css(plugin_id) {
                css.push_str(plugin_css);
            }
        }

        css
    }

    /// Get all CSS for the theme (variables + global + plugin styles)
    /// All CSS is pre-minified during theme loading
    pub fn get_full_css(&self, plugin_ids: &[&str]) -> String {
        let mut css = String::with_capacity(
            self.css_variables.len() + self.global_css.len() + plugin_ids.len() * 1024,
        );

        // CSS variables first
        css.push_str(&self.css_variables);

        // Global styles
        css.push_str(&self.global_css);

        // Plugin-specific styles (already minified)
        for plugin_id in plugin_ids {
            if let Some(plugin_css) = self.get_plugin_css(plugin_id) {
                css.push_str(plugin_css);
            }
        }

        css
    }

    /// Get CSS variables only
    pub fn get_css_variables(&self) -> &str {
        &self.css_variables
    }

    /// Get a page template by ID
    pub fn get_template(&self, template_id: &str) -> Option<&PageTemplate> {
        self.templates_cache.get(template_id)
    }

    /// List all available templates
    pub fn list_templates(&self) -> Vec<Value> {
        self.templates_cache
            .iter()
            .map(|(id, template)| {
                serde_json::json!({
                    "id": id,
                    "name": template.name,
                    "description": template.description,
                    "icon": template.icon,
                })
            })
            .collect()
    }

    /// Get theme configuration for API
    pub fn to_api_response(&self) -> Value {
        serde_json::json!({
            "id": self.id,
            "name": self.config.name,
            "version": self.config.version,
            "description": self.config.description,
            "author": self.config.author,
            "colors": self.config.colors,
            "fonts": self.config.fonts,
            "spacing": self.config.spacing,
            "plugin_styles": self.config.plugin_styles.keys().collect::<Vec<_>>(),
            "global_styles": self.config.global_styles,
            "templates": self.list_templates(),
        })
    }
}

#[derive(Debug, Default)]
pub struct ThemeLoadReport {
    pub loaded: Vec<String>,
    pub failed: Vec<String>,
}

/// Theme registry - manages all available themes
pub struct ThemeRegistry {
    themes_dir: PathBuf,
    themes: Arc<RwLock<HashMap<String, Theme>>>,
    active_theme_id: Arc<RwLock<Option<String>>>,
    palette_update_lock: Mutex<()>,
    revision: AtomicU64,
}

impl ThemeRegistry {
    pub fn new(themes_dir: impl AsRef<Path>) -> Result<Self> {
        let themes_dir = PathBuf::from(themes_dir.as_ref());
        fs::create_dir_all(&themes_dir)?;

        // Canonicalize to get absolute path
        let themes_dir = themes_dir.canonicalize().unwrap_or(themes_dir);

        Ok(Self {
            themes_dir,
            themes: Arc::new(RwLock::new(HashMap::new())),
            active_theme_id: Arc::new(RwLock::new(None)),
            palette_update_lock: Mutex::new(()),
            revision: AtomicU64::new(0),
        })
    }

    /// Keep a palette's selected theme stable through its content transaction.
    pub async fn lock_site_palette(&self) -> MutexGuard<'_, ()> {
        self.palette_update_lock.lock().await
    }

    pub fn revision(&self) -> u64 {
        self.revision.load(Ordering::Acquire)
    }

    /// Load themes as one snapshot. Keep last-good copies of failed themes and
    /// report them so hot reload cannot claim a failed edit was applied.
    pub async fn load_themes(&self) -> Result<ThemeLoadReport> {
        let _palette_guard = self.lock_site_palette().await;
        let mut report = ThemeLoadReport::default();
        let mut pending = HashMap::new();
        for entry in fs::read_dir(&self.themes_dir)? {
            let path = entry?.path();
            if !path.is_dir() || !path.join("theme.json").exists() {
                continue;
            }
            let id = path.file_name().unwrap().to_string_lossy().to_string();
            let config = fs::read_to_string(path.join("theme.json"))
                .map_err(anyhow::Error::from)
                .and_then(|raw| {
                    serde_json::from_str::<ThemeConfig>(&raw).map_err(anyhow::Error::from)
                });
            match config {
                Ok(config) => {
                    pending.insert(id, (path, config));
                }
                Err(error) => {
                    tracing::warn!(%id, %error, "Failed to load theme configuration");
                    report.failed.push(id);
                }
            }
        }
        let mut loaded = HashMap::<String, Theme>::new();
        while !pending.is_empty() {
            let ready: Vec<_> = pending
                .iter()
                .filter(|(_, (_, config))| {
                    config
                        .extends
                        .as_ref()
                        .is_none_or(|base| loaded.contains_key(base))
                })
                .map(|(id, _)| id.clone())
                .collect();
            if ready.is_empty() {
                for id in pending.keys() {
                    tracing::warn!(%id, "Theme base is missing, invalid or cyclic; retaining last good theme");
                    report.failed.push(id.clone());
                }
                break;
            }
            for id in ready {
                let (path, config) = pending.remove(&id).unwrap();
                let base = config.extends.as_ref().and_then(|id| loaded.get(id));
                match Theme::load_with_base(&path, base) {
                    Ok(theme) => {
                        report.loaded.push(id.clone());
                        loaded.insert(id, theme);
                    }
                    Err(error) => {
                        tracing::warn!(%id, %error, "Failed to load theme; retaining last good theme");
                        report.failed.push(id);
                    }
                }
            }
        }
        {
            let mut themes = self.themes.write().await;
            themes.extend(loaded);
            self.revision.fetch_add(1, Ordering::AcqRel);
        }
        let mut active = self.active_theme_id.write().await;
        if active.is_none() {
            *active = self.themes.read().await.keys().next().cloned();
        }
        tracing::info!(
            loaded = report.loaded.len(),
            failed = report.failed.len(),
            "Theme scan completed"
        );
        Ok(report)
    }

    /// Get a theme by ID
    pub async fn get_theme(&self, id: &str) -> Option<Theme> {
        let themes = self.themes.read().await;
        themes.get(id).cloned()
    }

    /// Get the currently active theme
    pub async fn get_active_theme(&self) -> Option<Theme> {
        let active_id = self.active_theme_id.read().await;
        if let Some(id) = active_id.as_ref() {
            let themes = self.themes.read().await;
            themes.get(id).cloned()
        } else {
            None
        }
    }

    /// Get active theme ID
    pub async fn get_active_theme_id(&self) -> Option<String> {
        let active_id = self.active_theme_id.read().await;
        active_id.clone()
    }

    /// Set the active theme
    pub async fn set_active_theme(&self, id: &str) -> Result<()> {
        let _palette_guard = self.lock_site_palette().await;
        let themes = self.themes.read().await;
        if !themes.contains_key(id) {
            return Err(anyhow::anyhow!("Theme '{}' not found", id));
        }
        drop(themes);

        let mut active = self.active_theme_id.write().await;
        *active = Some(id.to_string());
        tracing::info!("Active theme set to '{}'", id);
        Ok(())
    }

    /// List all available themes
    pub async fn list_themes(&self) -> Vec<(String, String, String)> {
        let themes = self.themes.read().await;
        themes
            .values()
            .map(|t| {
                (
                    t.id.clone(),
                    t.config.name.clone(),
                    t.config.version.clone(),
                )
            })
            .collect()
    }

    /// List all themes with full info
    pub async fn list_themes_full(&self) -> Vec<Value> {
        let themes = self.themes.read().await;
        themes.values().map(|t| t.to_api_response()).collect()
    }

    /// Get the themes directory path
    pub fn themes_dir(&self) -> &Path {
        &self.themes_dir
    }

    /// Get total theme count
    pub async fn total_count(&self) -> usize {
        let themes = self.themes.read().await;
        themes.len()
    }

    /// Get CSS for the active theme with specified plugins
    pub async fn get_active_theme_css(&self, plugin_ids: &[&str]) -> Option<String> {
        let theme = self.get_active_theme().await?;
        Some(theme.get_full_css(plugin_ids))
    }

    /// Get a specific template from a theme
    pub async fn get_template(&self, theme_id: &str, template_id: &str) -> Option<PageTemplate> {
        let themes = self.themes.read().await;
        themes
            .get(theme_id)
            .and_then(|t| t.get_template(template_id).cloned())
    }

    /// Get a template from the active theme
    pub async fn get_active_theme_template(&self, template_id: &str) -> Option<PageTemplate> {
        let theme = self.get_active_theme().await?;
        theme.get_template(template_id).cloned()
    }

    /// List all templates from the active theme
    pub async fn list_active_theme_templates(&self) -> Vec<Value> {
        match self.get_active_theme().await {
            Some(theme) => theme.list_templates(),
            None => Vec::new(),
        }
    }

}

#[cfg(test)]
mod template_tests {
    use super::PageTemplate;
    use serde_json::json;

    #[tokio::test]
    async fn palette_transaction_keeps_theme_selection_and_reload_stable() {
        let registry = super::ThemeRegistry::new(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../themes")).unwrap();
        registry.load_themes().await.unwrap();
        registry.set_active_theme("default").await.unwrap();
        let guard = registry.lock_site_palette().await;
        let selected = registry.get_active_theme().await.unwrap();
        assert!(tokio::time::timeout(std::time::Duration::from_millis(20), registry.set_active_theme("dark-theme")).await.is_err());
        assert!(tokio::time::timeout(std::time::Duration::from_millis(20), registry.load_themes()).await.is_err());
        assert_eq!(registry.get_active_theme_id().await.as_deref(), Some(selected.id.as_str()));
        drop(guard);
        registry.set_active_theme("dark-theme").await.unwrap();
        assert_eq!(registry.get_active_theme_id().await.as_deref(), Some("dark-theme"));
    }

    #[test]
    fn legacy_templates_need_no_shared_site_element_seed() {
        let template: PageTemplate = serde_json::from_value(json!({
            "name": "Existing starter",
            "layout": { "root": { "type": "container", "children": [] } }
        }))
        .unwrap();
        assert!(template.site_elements.is_none());
        assert!(
            serde_json::to_value(template)
                .unwrap()
                .get("site_elements")
                .is_none()
        );
    }

    #[test]
    fn template_site_elements_stay_separate_from_saved_page_layout() {
        let template: PageTemplate = serde_json::from_value(json!({
            "name": "Site starter",
            "layout": { "root": { "type": "container", "children": [] } },
            "site_elements": {
                "navigation": { "logo_text": "benri" },
                "footer": { "tagline": "Build freely." }
            }
        }))
        .unwrap();
        assert_eq!(
            template.site_elements.as_ref().unwrap()["navigation"]["logo_text"],
            "benri"
        );
        assert!(template.layout.get("site_elements").is_none());
        assert_eq!(
            serde_json::to_value(template).unwrap()["site_elements"]["footer"]["tagline"],
            "Build freely."
        );
    }
}
