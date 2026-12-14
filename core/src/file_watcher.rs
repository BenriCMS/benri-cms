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
#[path = "file_watcher/validation_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "file_watcher/event_contract_tests.rs"]
mod event_contract_tests;
