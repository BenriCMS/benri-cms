//! Optional visitor appearance preference, independent from Builder's own theme.
use serde::Deserialize;
use serde_json::Value;

#[derive(Debug, Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Appearance {
    enabled: bool,
    default_mode: Mode,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Mode {
    #[default]
    System,
    Light,
    Dark,
}

impl Mode {
    fn as_str(&self) -> &'static str {
        match self {
            Self::System => "system",
            Self::Light => "light",
            Self::Dark => "dark",
        }
    }
}

fn configuration(layout: &Value) -> Option<Appearance> {
    let value = layout.get("appearance")?;
    if !value.is_object() {
        return None;
    }
    serde_json::from_value(value.clone()).ok()
}

pub(crate) fn valid_appearance(layout: &Value) -> bool {
    layout.get("appearance").is_none() || configuration(layout).is_some()
}

/// Navigation owns this preference. Old page preferences remain a fallback
/// until an author adds, edits or explicitly removes the navigation element.
pub(crate) fn resolve_navigation(navigation: &Value, layout: &Value) -> Value {
    let settings = navigation
        .get("appearance")
        .or_else(|| layout.get("appearance"));
    settings
        .map(|value| serde_json::json!({"appearance":value}))
        .unwrap_or_else(|| serde_json::json!({}))
}

pub(crate) fn render_head(
    layout: &Value,
    dark_colors: Option<&crate::theme::ThemeColors>,
) -> String {
    let Some(settings) = configuration(layout).filter(|settings| settings.enabled) else {
        return String::new();
    };
    format!(
        "<style>{}{}</style>\n<script data-consent-category=\"necessary\">var cmsAppearanceDefault='{}';\n{}</script>\n",
        crate::html_tags::style_contents(&dark_palette_css(dark_colors)),
        APPEARANCE_CSS,
        settings.default_mode.as_str(),
        APPEARANCE_SCRIPT
    )
}

// Run before CSS is painted, tolerate blocked storage, and continue tracking the
// OS while System is selected. Store only an explicit visitor choice.
const APPEARANCE_SCRIPT: &str = include_str!("site_appearance.js");

fn fallback_dark_colors() -> crate::theme::ThemeColors {
    let mut base: Value = serde_json::from_str(include_str!("../../themes/default/theme.json"))
        .expect("valid default theme");
    let dark: Value = serde_json::from_str(include_str!("../../themes/dark-theme/theme.json"))
        .expect("valid dark theme");
    base["colors"]
        .as_object_mut()
        .unwrap()
        .extend(dark["colors"].as_object().unwrap().clone());
    serde_json::from_value(base["colors"].clone()).expect("valid theme colors")
}

fn dark_palette_css(dark_colors: Option<&crate::theme::ThemeColors>) -> String {
    let colors = dark_colors.cloned().unwrap_or_else(fallback_dark_colors);
    let values = serde_json::to_value(colors).expect("theme colors serialize");
    let mut css = String::from("html[data-cms-appearance=\"dark\"]{");
    for (name, value) in values.as_object().unwrap() {
        if let Some(color) = value.as_str() {
            css.push_str(&format!("--theme-{}:{};", name.replace('_', "-"), color));
        }
    }
    css.push('}');
    css
}

const APPEARANCE_CSS: &str = r#"
html[data-cms-appearance="dark"]{--cms-dark-surface:var(--theme-surface);--cms-dark-surface-elevated:var(--theme-surface-elevated);--cms-dark-text:var(--theme-text);--cms-dark-border:var(--theme-border);--cms-primary-foreground:var(--theme-background)}
"#;

#[cfg(test)]
#[path = "site_appearance/tests.rs"]
mod tests;
