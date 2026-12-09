//! Explicit links between independently authored language versions of a page.
use anyhow::Result;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;

use crate::content_repository::ContentRepository;
use cms_plugin_utils::escape_html;

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
pub(crate) struct Localization {
    pub language: String,
    pub translations: Vec<Translation>,
    pub site_elements: Option<Value>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Translation {
    pub language: String,
    pub page_id: String,
}

pub(crate) fn valid_language(language: &str) -> bool {
    // Bounded BCP 47 style tags, including script/region and private subtags.
    let mut parts = language.split('-');
    let primary = parts.next().unwrap_or_default();
    language.len() <= 63
        && (2..=8).contains(&primary.len())
        && primary.bytes().all(|c| c.is_ascii_alphabetic())
        && parts.all(|part| {
            (1..=8).contains(&part.len()) && part.bytes().all(|c| c.is_ascii_alphanumeric())
        })
}

pub(crate) fn localization(layout: &Value) -> Option<Localization> {
    let value: Localization = serde_json::from_value(layout.get("localization")?.clone()).ok()?;
    valid_language(&value.language).then_some(value)
}

pub(crate) fn language(layout: &Value) -> String {
    localization(layout)
        .map(|value| value.language)
        .unwrap_or_else(|| "en".into())
}

pub(crate) fn valid_localization(layout: &Value) -> bool {
    let Some(raw) = layout.get("localization") else {
        return true;
    };
    if !raw.is_object() {
        return false;
    }
    let Ok(value) = serde_json::from_value::<Localization>(raw.clone()) else {
        return false;
    };
    if let Some(elements) = &value.site_elements {
        if !elements.as_object().is_some_and(|object| {
            object.iter().all(|(key, value)| {
                matches!(key.as_str(), "navigation" | "footer") && value.is_object()
            })
        }) {
            return false;
        }
    }
    if value.language.is_empty() {
        return value.translations.is_empty() && value.site_elements.is_none();
    }
    if !valid_language(&value.language) || value.translations.len() > 30 {
        return false;
    }
    let mut languages = HashSet::from([value.language.to_ascii_lowercase()]);
    let mut pages = HashSet::new();
    value.translations.iter().all(|item| {
        valid_language(&item.language)
            && languages.insert(item.language.to_ascii_lowercase())
            && !item.page_id.is_empty()
            && item.page_id.len() <= 200
            && !item.page_id.chars().any(char::is_control)
            && pages.insert(&item.page_id)
    })
}

#[derive(Debug)]
pub(crate) struct LanguageLink {
    language: String,
    path: String,
    current: bool,
}

fn safe_page_path(path: &str) -> bool {
    path.starts_with('/')
        && !path.starts_with("//")
        && !path.contains(['\\', ':', '?', '#'])
        && !path.chars().any(|c| c.is_control() || c.is_whitespace())
}

/// Resolve page IDs on every cache regeneration, so renames and deletions never
/// leave hard-coded translation URLs behind. Missing/mismatched versions are hidden.
pub(crate) fn resolve_links(
    layout: &Value,
    page_path: &str,
    content: &dyn ContentRepository,
) -> Result<Vec<LanguageLink>> {
    let Some(value) = localization(layout) else {
        return Ok(Vec::new());
    };
    if !valid_localization(layout) || !safe_page_path(page_path) {
        return Ok(Vec::new());
    }
    let mut links = vec![LanguageLink {
        language: value.language,
        path: page_path.into(),
        current: true,
    }];
    for translation in value.translations {
        if let Some((path, target)) = content.get_page(&translation.page_id)? {
            if safe_page_path(&path)
                && path != page_path
                && localization(&target).is_some_and(|target| {
                    target.language.eq_ignore_ascii_case(&translation.language)
                })
            {
                links.push(LanguageLink {
                    language: translation.language,
                    path,
                    current: false,
                });
            }
        }
    }
    Ok(links)
}

pub(crate) fn render_alternates(links: &[LanguageLink]) -> String {
    if links.len() < 2 {
        return String::new();
    }
    links
        .iter()
        .map(|link| {
            format!(
                "<link rel=\"alternate\" hreflang=\"{}\" href=\"{}\">\n",
                escape_html(&link.language),
                escape_html(&link.path)
            )
        })
        .collect()
}

pub(crate) fn render_switcher(links: &[LanguageLink], language: &str) -> String {
    if links.len() < 2 {
        return String::new();
    }
    let label = if language.starts_with("pl") {
        "Język"
    } else {
        "Language"
    };
    let mut html =
        format!("<div class=\"cms-language-switcher\" role=\"group\" aria-label=\"{label}\">");
    for link in links {
        html.push_str(&format!(
            "<a href=\"{}\" lang=\"{}\" hreflang=\"{}\"{}>{}</a>",
            escape_html(&link.path),
            escape_html(&link.language),
            escape_html(&link.language),
            if link.current {
                " aria-current=\"page\""
            } else {
                ""
            },
            escape_html(&link.language.to_uppercase())
        ));
    }
    html.push_str("</div>");
    html
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn validates_locales_and_unique_bounded_links() {
        for value in ["en", "pl", "pt-BR", "zh-Hant-TW", "sr-Latn", "en-x-demo"] {
            assert!(valid_language(value));
        }
        for value in [
            "",
            "e",
            "pl_PL",
            "en--US",
            "<script>",
            "en-",
            "en-123456789",
        ] {
            assert!(!valid_language(value));
        }
        assert!(valid_localization(&json!({})));
        assert!(valid_localization(
            &json!({"localization":{"language":"","translations":[]}})
        ));
        for value in [
            json!({"language":"en","translations":[{"language":"EN","page_id":"other"}]}),
            json!({"language":"en","translations":[{"language":"pl","page_id":""}]}),
            json!({"language":"en","translations":[{"language":"pl","page_id":"p"},{"language":"de","page_id":"p"}]}),
            json!({"language":true}),
            json!({"language":"en","unexpected":true}),
        ] {
            assert!(!valid_localization(&json!({"localization":value})));
        }
    }

    #[test]
    fn links_escape_attributes_and_keep_current_page_accessible() {
        let links = vec![
            LanguageLink {
                language: "en".into(),
                path: "/".into(),
                current: true,
            },
            LanguageLink {
                language: "pl".into(),
                path: "/pl/a&b".into(),
                current: false,
            },
        ];
        assert!(render_switcher(&links, "en").contains("aria-current=\"page\""));
        assert!(render_alternates(&links).contains("href=\"/pl/a&amp;b\""));
        assert!(render_switcher(&[], "en").is_empty());
        assert_eq!(
            crate::site_navigation::insert_controls(
                "<nav><div class=\"navbar__actions\">CTA</div></nav>",
                "LANG"
            ),
            "<nav><div class=\"navbar__actions\">CTA</div><div class=\"cms-navigation-controls\">LANG</div></nav>"
        );
        for path in ["//evil", "/\\evil", "/p/:id", "/bad\npath"] {
            assert!(!safe_page_path(path));
        }
    }
}
