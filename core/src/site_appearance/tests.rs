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
    let definition: Value = serde_json::from_str(include_str!("../../../themes/dark-theme/theme.json")).unwrap();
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

#[test]
fn dark_palette_stylesheet_contains_html_end_tags() {
    let mut colors = fallback_dark_colors();
    colors.primary = Some("red/*</StYlE><img src=x onerror=alert(1)>*/".into());
    let html = render_head(&json!({"appearance":{"enabled":true}}), Some(&colors));
    assert!(!html.contains("</StYlE>"));
    assert!(!html.contains("<img src=x"));
    assert!(html.contains("\\3c /StYlE>"));
}
