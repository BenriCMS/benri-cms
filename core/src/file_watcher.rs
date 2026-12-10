use anyhow::Result;
use notify::RecursiveMode;
use notify_debouncer_mini::new_debouncer;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::mpsc;

use crate::theme::ThemeRegistry;

/// File change event for theme hot-reload
#[derive(Debug, Clone)]
pub struct ThemeFileChange {
    pub theme_id: String,
    pub path: PathBuf,
}

/// Start watching theme directories for changes
/// Returns a channel receiver for file change events
pub fn start_theme_watcher(
    themes_dir: PathBuf,
) -> Result<mpsc::UnboundedReceiver<ThemeFileChange>> {
    // Canonicalize the path to get absolute path
    let canonical_themes_dir = themes_dir
        .canonicalize()
        .unwrap_or_else(|_| themes_dir.clone());

    let (tx, rx) = mpsc::unbounded_channel();

    std::thread::spawn(move || {
        if let Err(e) = run_watcher_sync(canonical_themes_dir, tx) {
            tracing::error!("Theme file watcher error: {}", e);
        }
    });

    Ok(rx)
}

fn run_watcher_sync(themes_dir: PathBuf, tx: mpsc::UnboundedSender<ThemeFileChange>) -> Result<()> {
    let (notify_tx, notify_rx) = std::sync::mpsc::channel();

    // Create debounced watcher with 300ms delay
    let mut debouncer = new_debouncer(Duration::from_millis(300), notify_tx)?;

    // Watch the themes directory recursively
    debouncer
        .watcher()
        .watch(&themes_dir, RecursiveMode::Recursive)?;

    tracing::info!("Theme file watcher watching: {:?}", themes_dir);

    // Process events in a loop
    loop {
        match notify_rx.recv() {
            Ok(Ok(events)) => {
                for event in events {
                    // Process all event kinds, not just DebouncedEventKind::Any
                    process_event(&event.path, &themes_dir, &tx);
                }
            }
            Ok(Err(error)) => {
                tracing::warn!("Watch error: {:?}", error);
            }
            Err(e) => {
                tracing::error!("Watch channel disconnected: {:?}", e);
                break;
            }
        }
    }

    Ok(())
}

fn process_event(path: &Path, themes_dir: &Path, tx: &mpsc::UnboundedSender<ThemeFileChange>) {
    // Only process relevant files
    if !is_relevant_file(path) {
        return;
    }

    // Canonicalize the event path for comparison
    let canonical_path = path.canonicalize().unwrap_or_else(|_| path.to_path_buf());

    // Extract theme ID from path
    if let Some(theme_id) = extract_theme_id(&canonical_path, themes_dir) {
        tracing::debug!(
            "File change detected: {:?} (theme: {})",
            canonical_path.file_name().unwrap_or_default(),
            theme_id
        );

        let change = ThemeFileChange {
            theme_id,
            path: canonical_path,
        };

        if tx.send(change).is_err() {
            tracing::warn!("Theme change channel closed");
        }
    } else {
        tracing::debug!(
            "Could not extract theme ID from path: {:?} (themes_dir: {:?})",
            path,
            themes_dir
        );
    }
}

/// Extract theme ID from file path
fn extract_theme_id(path: &Path, themes_dir: &Path) -> Option<String> {
    // Try to strip prefix
    let relative = path.strip_prefix(themes_dir).ok()?;

    // Get first component (theme directory name)
    let first_component = relative.components().next()?;
    let theme_id = first_component.as_os_str().to_string_lossy().to_string();

    // Don't return empty or hidden directories
    if theme_id.is_empty() || theme_id.starts_with('.') {
        return None;
    }

    Some(theme_id)
}

/// Check if the file is relevant for hot-reload
fn is_relevant_file(path: &Path) -> bool {
    // Skip directories
    if path.is_dir() {
        return false;
    }

    // Check extension
    let extension = path.extension().and_then(|e| e.to_str());
    matches!(extension, Some("css") | Some("json"))
}

/// Start the hot-reload handler that reloads themes on file changes
pub fn start_hot_reload_handler(
    registry: Arc<ThemeRegistry>,
    renderer: Arc<crate::renderer::Renderer>,
    mut rx: mpsc::UnboundedReceiver<ThemeFileChange>,
) {
    tokio::spawn(async move {
        tracing::info!("Theme hot-reload handler started");

        while let Some(change) = rx.recv().await {
            tracing::info!(
                "🔄 Hot-reloading theme '{}' (file: {:?})",
                change.theme_id,
                change.path.file_name().unwrap_or_default()
            );

            // Reload the specific theme
            if let Err(e) = reload_theme(&registry, &change.theme_id).await {
                tracing::error!("Failed to reload theme '{}': {}", change.theme_id, e);
            } else {
                crate::api::invalidate_theme_css_cache();
                renderer.invalidate_cache();
                tracing::info!("✓ Theme '{}' reloaded successfully", change.theme_id);
            }
            // A partial scan may still publish other valid themes.
            crate::api::invalidate_theme_css_cache();
            renderer.invalidate_cache();
        }

        tracing::warn!("Theme hot-reload handler stopped");
    });
}

/// Reload a single theme
async fn reload_theme(registry: &ThemeRegistry, theme_id: &str) -> Result<()> {
    let theme_dir = registry.themes_dir().join(theme_id);

    // Canonicalize to handle relative paths
    let canonical_dir = theme_dir
        .canonicalize()
        .unwrap_or_else(|_| theme_dir.clone());

    if !canonical_dir.exists() {
        anyhow::bail!("Theme directory no longer exists: {:?}", canonical_dir);
    }

    // Use the startup loader so extending themes retain inherited component
    // styles and templates. Reload the set together: a base-theme edit must
    // also rebuild its children, not just replace the base's cached styles.
    let report = registry.load_themes().await?;
    if report.failed.iter().any(|id| id == theme_id)
        || !report.loaded.iter().any(|id| id == theme_id)
    {
        anyhow::bail!(
            "Theme '{}' failed to reload; retained last good snapshot (failed themes: {:?})",
            theme_id,
            report.failed
        );
    }
    if !report.failed.is_empty() {
        tracing::warn!(failed = ?report.failed, "Theme reload partially applied");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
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
        fs::write(fixture.0.join("benri/site.css"), ".brand { padding: 37px; }").unwrap();

        reload_theme(&registry, "benri").await.unwrap();

        let theme = registry.get_active_theme().await.unwrap();
        let css = theme.get_full_css(&["feature-grid"]);
        assert!(
            css.contains("display:flex"),
            "Inherited grid layout was lost: {css}"
        );
        assert!(css.contains("gap:24px"));
        assert!(css.contains("padding:37px"), "Child CSS edit was not loaded");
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
}
