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

pub(crate) fn render_head(layout: &Value) -> String {
    let Some(settings) = configuration(layout).filter(|settings| settings.enabled) else {
        return String::new();
    };
    format!(
        "<style>{}</style>\n<script data-consent-category=\"necessary\">var cmsAppearanceDefault='{}';\n{}</script>\n",
        APPEARANCE_CSS,
        settings.default_mode.as_str(),
        APPEARANCE_SCRIPT
    )
}

pub(crate) fn render_control(layout: &Value, language: &str) -> String {
    if !configuration(layout).is_some_and(|settings| settings.enabled) {
        return String::new();
    }
    let (label, system, light, dark) = if language.split('-').next() == Some("pl") {
        ("Wygląd", "Systemowy", "Jasny", "Ciemny")
    } else {
        ("Appearance", "System", "Light", "Dark")
    };
    format!(
        r#"<label class="cms-appearance"><span class="cms-appearance__label">{label}</span><select data-cms-appearance aria-label="{label}"><option value="system">{system}</option><option value="light">{light}</option><option value="dark">{dark}</option></select></label>"#
    )
}

// Run before CSS is painted, tolerate blocked storage, and continue tracking the
// OS while System is selected. Store only an explicit visitor choice.
const APPEARANCE_SCRIPT: &str = include_str!("site_appearance.js");

const APPEARANCE_CSS: &str = r#"
html[data-cms-appearance="dark"]{--theme-background:#101a17;--theme-surface:#18251f;--theme-surface-elevated:#1f3028;--theme-text:#eef5ef;--theme-text-muted:#b1c2b6;--theme-border:#3b4e41;--theme-primary:#a6d6ad;--theme-secondary:#d6f279}
.cms-appearance{display:inline-flex;align-items:center;gap:.4rem;font:inherit;color:var(--theme-text);margin-inline:.5rem;max-width:100%;grid-column:4;grid-row:1}
.cms-appearance__label{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.cms-appearance select{font:inherit;font-size:.875rem;line-height:1.4;padding:.45rem .5rem;max-width:100%;border:1px solid var(--theme-border,#cbd5e1);border-radius:.5rem;color:var(--theme-text,#172b24);background:var(--theme-surface-elevated,#fff);cursor:pointer;min-height:44px}
.cms-appearance select:focus-visible{outline:2px solid var(--theme-primary,#146c4c);outline-offset:3px}
.navbar__container:has(>.cms-appearance){grid-template-columns:auto minmax(0,1fr) auto auto auto}
.navbar__container:has(>.cms-appearance)>.navbar__mobile-toggle{grid-column:5}
"#;

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn validates_optional_configuration_and_preserves_legacy_pages() {
        assert!(valid_appearance(&json!({})));
        assert!(render_head(&json!({})).is_empty());
        assert!(render_head(&json!({"appearance":{"enabled":false}})).is_empty());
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
        let html = render_head(&json!({"appearance":{"enabled":true,"default_mode":"dark"}}));
        assert!(html.contains("data-consent-category=\"necessary\""));
        assert!(html.contains("cmsAppearanceDefault='dark'"));
        assert!(html.contains("localStorage.getItem"));
        assert!(html.contains("prefers-color-scheme: dark"));
        assert!(html.contains("addEventListener('change',apply)"));
    }

    #[test]
    fn control_is_localized_and_optional() {
        let layout = json!({"appearance":{"enabled":true}});
        assert!(render_control(&layout, "pl-PL").contains("aria-label=\"Wygląd\""));
        assert!(render_control(&layout, "en").contains("aria-label=\"Appearance\""));
        assert!(render_control(&json!({}), "en").is_empty());
    }
}
