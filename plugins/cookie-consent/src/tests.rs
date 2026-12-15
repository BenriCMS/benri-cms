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
