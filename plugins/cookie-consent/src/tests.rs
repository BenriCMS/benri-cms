use super::*;

#[test]
fn explicit_primary_colors_keep_both_consent_actions_readable() {
    for (background, foreground) in [
        ("#ffffff", "#000"), ("#FFFF00", "#000"), ("#fffacd", "#000"),
        ("#777777", "#000"), ("#000000", "#fff"), ("#2563eb", "#fff"),
    ] {
        let html = Component::render(serde_json::json!({
            "inherit_theme": false, "primary_color": background
        }).to_string(), String::new());
        assert!(html.contains(&format!("--consent-primary:{background};--consent-primary-text:{foreground};")));
        assert!(html.contains("data-consent-action=\"accept\" class=\"cms-consent__primary\""));
        assert!(html.contains("data-consent-action=\"save\" class=\"cms-consent__primary\""));
        assert!(html.contains("color:var(--consent-primary-text,#fff)"));
    }
}

#[test]
fn invalid_explicit_colors_use_the_safe_background_before_choosing_text() {
    let html = Component::render(serde_json::json!({
        "inherit_theme": false, "primary_color": "white;display:none"
    }).to_string(), String::new());
    assert!(html.contains("--consent-primary:#2563eb;--consent-primary-text:#fff;"));
    assert!(!html.contains("display:none;"));
}

#[test]
fn policy_links_preserve_legible_primary_colors_and_fall_back_for_low_contrast() {
    for (primary, background, link) in [
        ("#ffffff", "#ffffff", "#000"),
        ("#000000", "#000000", "#fff"),
        ("#2563eb", "#ffffff", "#2563eb"),
        ("#ffffff", "#000000", "#ffffff"),
    ] {
        let html = Component::render(serde_json::json!({
            "inherit_theme": false, "primary_color": primary, "background_color": background,
            "policy_url": "/privacy#terms", "policy_label": "Read policy"
        }).to_string(), String::new());
        assert!(html.contains(&format!("--consent-link:{link};--consent-bg:{background};")));
        assert!(html.contains(".cms-consent a{color:var(--consent-link,var(--consent-primary))}"));
        assert!(html.contains("href=\"/privacy#terms\">Read policy</a>"));
    }
}

#[test]
fn inherited_contrast_uses_browser_colors_and_observes_appearance_changes() {
    let html = Component::render(serde_json::json!({"inherit_theme":true}).to_string(), String::new());
    assert!(html.contains("data-inherit-theme=\"true\""));
    assert!(html.contains("var(--theme-primary,#2563eb)"));
    assert!(html.contains(CONTRAST_SCRIPT));
}

#[test]
fn consent_contrast_updates_override_global_theme_transitions() {
    let html = Component::render(serde_json::json!({"inherit_theme":true}).to_string(), String::new());
    assert!(html.contains(".cms-consent a,.cms-consent button.cms-consent__primary{transition:none}"));
}
