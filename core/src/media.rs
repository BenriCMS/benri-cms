//! References to uploaded images in persisted website content.
use anyhow::Result;
use serde::Serialize;
use serde_json::Value;

use crate::{content_repository::ContentRepository, settings_repository::SettingsRepository};

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct MediaUsage {
    pub kind: &'static str,
    pub id: String,
    pub title: String,
}

pub struct MediaSource {
    usage: MediaUsage,
    content: Value,
}

/// Fetch once per request, so listing media does not query the database per image.
/// Any read failure fails the request: unavailable content must never look unused.
pub fn load_sources(
    content: &dyn ContentRepository,
    settings: &dyn SettingsRepository,
) -> Result<Vec<MediaSource>> {
    let mut sources = Vec::new();
    for (id, path, title) in content.list_pages()? {
        if let Some((_, layout)) = content.get_page(&id)? {
            sources.push(MediaSource {
                usage: MediaUsage {
                    kind: "page",
                    id,
                    title: title
                        .filter(|s| !s.is_empty())
                        .map(|s| format!("{s} ({path})"))
                        .unwrap_or(path),
                },
                content: layout,
            });
        }
    }
    for name in content.list_collections()? {
        if let Some(schema) = content.get_collection(&name)? {
            sources.push(MediaSource {
                usage: MediaUsage {
                    kind: "collection",
                    id: name.clone(),
                    title: name.clone(),
                },
                content: schema,
            });
        }
        for (id, data) in content.list_collection_items(&name)? {
            let title = data
                .get("title")
                .or_else(|| data.get("name"))
                .and_then(Value::as_str)
                .unwrap_or(&id);
            sources.push(MediaSource {
                usage: MediaUsage {
                    kind: "collection_item",
                    title: format!("{name}: {title}"),
                    id: format!("{name}/{id}"),
                },
                content: data,
            });
        }
    }
    for (key, value) in settings.list_settings()? {
        let title = match key.as_str() {
            "site_navigation" => "Site navigation",
            "site_footer_block" => "Site footer",
            "plugin.seo.settings" => "SEO settings",
            "site.identity" => "Site identity",
            _ => &key,
        }
        .to_string();
        sources.push(MediaSource {
            usage: MediaUsage {
                kind: "settings",
                id: key,
                title,
            },
            content: serde_json::from_str(&value).unwrap_or(Value::String(value)),
        });
    }
    Ok(sources)
}

pub fn usage_for(sources: &[MediaSource], filename: &str) -> Vec<MediaUsage> {
    let path = format!("/uploads/{filename}");
    sources
        .iter()
        .filter(|source| contains_reference(&source.content, &path))
        .map(|source| source.usage.clone())
        .collect()
}

fn contains_reference(value: &Value, path: &str) -> bool {
    match value {
        Value::String(value) => value.match_indices(path).any(|(start, _)| {
            // Avoid matching a filename prefix (photo.png must not match photo.png.webp).
            value[start + path.len()..]
                .chars()
                .next()
                .is_none_or(|next| {
                    next.is_whitespace()
                        || matches!(
                            next,
                            '?' | '#' | '"' | '\'' | '<' | '>' | ')' | ']' | ',' | ';' | '&' | '\\'
                        )
                })
        }),
        Value::Array(values) => values.iter().any(|value| contains_reference(value, path)),
        Value::Object(values) => values.values().any(|value| contains_reference(value, path)),
        _ => false,
    }
}

pub fn valid_image_filename(filename: &str) -> bool {
    !filename.is_empty()
        && filename != "."
        && filename != ".."
        && filename
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_'))
}

#[cfg(test)]
#[path = "media/tests.rs"]
mod tests;
