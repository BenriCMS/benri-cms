use super::{
    cookie_consent_defaults, seo_defaults, valid_consent_integrations,
    valid_cookie_consent_settings, valid_page_seo, valid_seo_settings_for_environment,
};
use serde_json::{Value, json};

pub(super) fn valid_seo_settings(settings: &Value) -> bool {
    valid_seo_settings_for_environment(settings, false)
}

#[test]
fn ico_upload_detection_and_media_serving_use_icon_mime() {
    let mut bytes = vec![0_u8; 22];
    bytes[..6].copy_from_slice(&[0, 0, 1, 0, 1, 0]);
    assert_eq!(
        super::detect_image_type(&bytes),
        Some(("ico", "image/x-icon"))
    );
    assert_eq!(
        super::content_type_for_filename("favicon.ico"),
        Some("image/x-icon")
    );
    assert_eq!(super::detect_image_type(&bytes[..6]), None);
    bytes[4] = 0;
    assert_eq!(super::detect_image_type(&bytes), None);
}

#[test]
fn default_cookie_consent_settings_are_valid() {
    assert!(valid_cookie_consent_settings(&cookie_consent_defaults()));
}

#[test]
fn cookie_consent_settings_reject_scriptable_colors_and_urls() {
    let mut settings = cookie_consent_defaults();
    settings["primary_color"] = json!("red;display:none");
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["policy_url"] = json!("javascript:alert(1)");
    assert!(!valid_cookie_consent_settings(&settings));
}

#[test]
fn cookie_consent_settings_reject_unknown_fields_and_invalid_bounds() {
    let mut settings = cookie_consent_defaults();
    settings["arbitrary_html"] = json!("<script></script>");
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["expiry_days"] = json!(0);
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["cookie_name"] = json!("bad cookie; path=/");
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["same_site"] = json!("Invalid");
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["same_site"] = json!("None");
    settings["secure_policy"] = json!("never");
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["cookie_domain"] = json!("-invalid.example.com");
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["overlay_opacity"] = json!(91);
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["max_width"] = json!(279);
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["shadow_strength"] = json!(101);
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["z_index"] = json!(999);
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["custom_class"] = json!("safe-class\"><script>");
    assert!(!valid_cookie_consent_settings(&settings));

    let mut settings = cookie_consent_defaults();
    settings["unclassified_script_policy"] = json!("allow");
    assert!(!valid_cookie_consent_settings(&settings));
}

#[test]
fn consent_integrations_require_unique_safe_external_scripts() {
    assert!(valid_consent_integrations(&json!([{
        "id": "site-runtime", "label": "Site runtime", "category": "necessary",
        "placement": "head", "src": "https://cdn.example.com/runtime.js", "enabled": true
    }])));
    assert!(!valid_consent_integrations(&json!([{
        "id": "bad", "label": "Bad", "category": "analytics",
        "src": "javascript:alert(1)", "enabled": true
    }])));
    assert!(!valid_consent_integrations(&json!([{
        "id": "bad-placement", "label": "Bad placement", "category": "analytics",
        "placement": "sidebar", "src": "https://cdn.example.com/analytics.js", "enabled": true
    }])));
    assert!(valid_consent_integrations(&json!([{
        "id": "ga4", "label": "Google Analytics 4", "provider": "google_analytics",
        "measurement_id": "G-ABC12345", "category": "analytics",
        "placement": "head", "enabled": true
    }])));
    assert!(!valid_consent_integrations(&json!([{
        "id": "ga4", "label": "Google Analytics 4", "provider": "google_analytics",
        "measurement_id": "UA-12345-1", "category": "analytics",
        "placement": "head", "enabled": true
    }])));
    assert!(!valid_consent_integrations(&json!([{
        "id": "ga4", "label": "Google Analytics 4", "provider": "google_analytics",
        "measurement_id": "G-ABC12345", "category": "marketing",
        "placement": "head", "enabled": true
    }])));
}

#[test]
fn default_seo_settings_are_valid() {
    assert!(valid_seo_settings(&seo_defaults()));
    let mut production = seo_defaults();
    production["site_url"] = json!("http://example.com");
    assert!(!valid_seo_settings_for_environment(&production, true));
    production["site_url"] = json!("https://example.com");
    assert!(valid_seo_settings_for_environment(&production, true));
}

#[test]
fn seo_settings_reject_untrusted_origins_and_template_tokens() {
    let mut settings = seo_defaults();
    settings["site_url"] = json!("https://user@example.com");
    assert!(!valid_seo_settings(&settings));

    let mut settings = seo_defaults();
    settings["title_template"] = json!("%page% | %unknown%");
    assert!(!valid_seo_settings(&settings));

    let mut settings = seo_defaults();
    settings["default_social_image"] = json!("javascript:alert(1)");
    assert!(!valid_seo_settings(&settings));

    let mut settings = seo_defaults();
    settings["default_social_image"] = json!("//evil.example/card.jpg");
    assert!(!valid_seo_settings(&settings));

    let mut settings = seo_defaults();
    settings["default_social_image"] = json!("https://user:secret@example.com/card.jpg");
    assert!(!valid_seo_settings(&settings));

    let mut settings = seo_defaults();
    settings["site_url"] = json!("https://example.com/subdirectory");
    assert!(!valid_seo_settings(&settings));

    let mut settings = seo_defaults();
    settings["robots_extra"] = json!("Sitemap: https://evil.example/sitemap.xml");
    assert!(!valid_seo_settings(&settings));

    let mut settings = seo_defaults();
    settings["robots_extra"] = json!("User-agent: *\nDisallow: private\n<script>");
    assert!(!valid_seo_settings(&settings));

    let mut settings = seo_defaults();
    settings["robots_extra"] =
        json!("User-agent: ExampleBot\nAllow: /public/\nDisallow: /private/");
    assert!(valid_seo_settings(&settings));
}

#[test]
fn page_seo_validates_bounds_and_public_urls() {
    assert!(valid_page_seo(&json!({
        "seo": {
            "title": "A useful title",
            "social_image": "/uploads/card.jpg",
            "sitemap_priority": 0.7,
            "change_frequency": "weekly"
        }
    })));
    assert!(!valid_page_seo(&json!({
        "seo": { "social_image": "javascript:alert(1)" }
    })));
    assert!(!valid_page_seo(&json!({
        "seo": { "sitemap_priority": 2.0 }
    })));
}

#[test]
fn copied_palette_colors_allow_unrelated_consent_settings_edits() {
    for palette in [
        json!({"primary":"#abc", "background":"#fff8", "text":"rgb(1, 2, 3)", "text_muted":"hsl(240, 100%, 50%)", "border":"var(--custom-border)", "surface":"navy"}),
        json!({"primary":"rgba(255, 0, 0, 0.5)", "background":"#12345678", "text":"black", "text_muted":"currentColor", "border":"transparent", "surface":"#eee"}),
    ] {
        let mut settings = cookie_consent_defaults();
        crate::site_palette::apply_component(&mut settings, &palette, "cookie-consent");
        settings["title"] = json!("A later unrelated banner edit");
        assert!(valid_cookie_consent_settings(&settings), "{settings}");
    }
}
