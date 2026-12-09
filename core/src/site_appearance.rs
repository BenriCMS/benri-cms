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
        dark_palette_css(dark_colors),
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
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn validates_optional_configuration_and_preserves_legacy_pages() {
        assert!(valid_appearance(&json!({})));
        assert!(render_head(&json!({}), None).is_empty());
        assert!(render_head(&json!({"appearance":{"enabled":false}}), None).is_empty());
        assert!(valid_appearance(
            &json!({"appearance":{"enabled":true,"default_mode":"system"}})
        ));
        for invalid in [
            json!(null),
            json!([]),
            json!({"enabled":"yes"}),
            json!({"default_mode":"blue"}),
            json!({"unknown":true}),
        ] {
            assert!(!valid_appearance(&json!({"appearance":invalid})));
        }
    }

    #[test]
    fn early_bootstrap_is_necessary_and_uses_validated_mode() {
        let html = render_head(
            &json!({"appearance":{"enabled":true,"default_mode":"dark"}}),
            None,
        );
        assert!(html.contains("data-consent-category=\"necessary\""));
        assert!(html.contains("cmsAppearanceDefault='dark'"));
        assert!(html.contains("localStorage.getItem"));
        assert!(html.contains("prefers-color-scheme: dark"));
        assert!(html.contains("addEventListener('change',apply)"));
    }

    #[test]
    fn visitor_palette_matches_selectable_dark_theme_and_accepts_runtime_changes() {
        let definition: Value = serde_json::from_str(include_str!("../../themes/dark-theme/theme.json")).unwrap();
        let css = dark_palette_css(None);
        for (name, value) in definition["colors"].as_object().unwrap() {
            assert!(css.contains(&format!("--theme-{}:{};", name.replace('_', "-"), value.as_str().unwrap())));
        }
        let mut runtime = fallback_dark_colors();
        runtime.background = Some("#121314".into());
        runtime.surface = Some("#232425".into());
        let custom = dark_palette_css(Some(&runtime));
        assert!(custom.contains("--theme-background:#121314;"));
        assert!(custom.contains("--theme-surface:#232425;"));
        assert!(!custom.contains("--theme-background:#0f172a;"));
    }

    #[test]
    fn navigation_configuration_overrides_legacy_page_settings() {
        let legacy = json!({"appearance":{"enabled":true,"default_mode":"dark"}});
        assert_eq!(resolve_navigation(&json!({}), &legacy), legacy);
        let disabled = json!({"appearance":{"enabled":false,"default_mode":"system"}});
        assert_eq!(resolve_navigation(&disabled, &legacy), disabled);
        assert_eq!(resolve_navigation(&json!({}), &json!({})), json!({}));
    }
}
