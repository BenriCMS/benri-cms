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
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn finds_nested_rich_text_absolute_urls_and_drafts_without_prefix_matches() {
        for value in [
            json!({"blocks": [{"images": ["/uploads/photo.png"]}]}),
            json!({"html": "<img src=\"https://site.test/uploads/photo.png?v=2\">"}),
            json!({"draft": {"image": "/uploads/photo.png#crop"}}),
            json!("background-image:url('/uploads/photo.png')"),
        ] {
            assert!(contains_reference(&value, "/uploads/photo.png"), "{value}");
        }
        for value in [
            json!("/uploads/photo.png.webp"),
            json!("/uploads/photo.png-2"),
            json!("/uploads/photo.png/other"),
            json!(null),
        ] {
            assert!(!contains_reference(&value, "/uploads/photo.png"));
        }
    }

    #[test]
    fn reports_each_location_once_and_preserves_location_details() {
        let usage = MediaUsage {
            kind: "page",
            id: "home".into(),
            title: "Home (/)".into(),
        };
        let sources = vec![MediaSource {
            usage: usage.clone(),
            content: json!(["/uploads/a.jpg", "/uploads/a.jpg"]),
        }];
        assert_eq!(usage_for(&sources, "a.jpg"), vec![usage]);
        assert!(usage_for(&sources, "unused.jpg").is_empty());
    }

    #[test]
    fn filenames_cannot_escape_upload_directory() {
        for invalid in [
            "", ".", "..", "../a.png", "a/b.png", "a\\b.png", "%2e%2e", "a\0.png",
        ] {
            assert!(!valid_image_filename(invalid), "{invalid}");
        }
        assert!(valid_image_filename("a-b_2.png"));
    }
}
