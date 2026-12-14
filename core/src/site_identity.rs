use anyhow::Result;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use url::Url;

use crate::settings_repository::SettingsRepository;

pub(crate) const SETTING_KEY: &str = "site.identity";

/// Document metadata only. Older saved pages may still carry the language in
/// their experimental localization metadata; no translation workflow is exposed.
pub(crate) fn page_language(layout: &Value) -> &str {
    let value = layout.get("lang")
        .or_else(|| layout.get("localization").and_then(|value| value.get("language")))
        .and_then(Value::as_str).unwrap_or("en");
    let mut parts = value.split('-');
    let primary = parts.next().unwrap_or_default();
    if value.len() <= 63 && (2..=8).contains(&primary.len())
        && primary.bytes().all(|c| c.is_ascii_alphabetic())
        && parts.all(|part| (1..=8).contains(&part.len()) && part.bytes().all(|c| c.is_ascii_alphanumeric())) {
        value
    } else { "en" }
}

#[derive(Debug, Clone, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(default, deny_unknown_fields)]
pub(crate) struct SiteIdentity {
    pub title: String,
    pub favicon_url: String,
}

impl SiteIdentity {
    pub fn from_payload(payload: Value) -> Option<Self> {
        let identity: Self = serde_json::from_value(payload).ok()?;
        if identity.title.chars().count() > 200
            || identity.title.chars().any(char::is_control)
            || !valid_favicon_url(&identity.favicon_url)
        {
            return None;
        }
        Some(Self {
            title: identity.title.trim().to_string(),
            favicon_url: identity.favicon_url.trim().to_string(),
        })
    }

    pub fn load(settings: &dyn SettingsRepository) -> Result<Self> {
        Ok(settings
            .get_setting(SETTING_KEY)?
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .and_then(Self::from_payload)
            .unwrap_or_default())
    }
}

pub(crate) fn valid_browser_title(layout: &Value) -> bool {
    layout.get("browser_title").is_none_or(|value| {
        value.as_str().is_some_and(|title| {
            title.chars().count() <= 200 && !title.chars().any(char::is_control)
        })
    })
}

pub(crate) fn valid_favicon_url(value: &str) -> bool {
    if value.chars().count() > 2048
        || value.chars().any(|character| {
            character.is_control()
                || character.is_whitespace()
                || matches!(character, '\\' | '\'' | '"' | '<' | '>' | '`')
        })
    {
        return false;
    }
    if value.is_empty() {
        return true;
    }
    if value.starts_with('/') {
        return !value.starts_with("//");
    }
    Url::parse(value).is_ok_and(|url| {
        matches!(url.scheme(), "http" | "https")
            && url.host_str().is_some()
            && url.username().is_empty()
            && url.password().is_none()
    })
}

#[cfg(test)]
#[path = "site_identity/tests.rs"]
mod tests;
