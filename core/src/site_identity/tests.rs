use super::*;
use serde_json::json;

#[test]
fn document_language_preserves_metadata_without_a_translation_workflow() {
    assert_eq!(page_language(&json!({})), "en");
    assert_eq!(page_language(&json!({"lang":"pl"})), "pl");
    assert_eq!(page_language(&json!({"localization":{"language":"pt-BR"}})), "pt-BR");
    assert_eq!(page_language(&json!({"lang":"en","localization":{"language":"pl"}})), "en");
    assert_eq!(page_language(&json!({"lang":"bad\"value"})), "en");
}

#[test]
fn identity_defaults_and_unicode_character_limits() {
    assert_eq!(
        SiteIdentity::from_payload(json!({})),
        Some(SiteIdentity::default())
    );
    let valid = json!({"title": "ą".repeat(200), "favicon_url": "/uploads/logo.ico"});
    assert!(SiteIdentity::from_payload(valid).is_some());
    assert!(SiteIdentity::from_payload(json!({"title": "x".repeat(201)})).is_none());
    assert!(SiteIdentity::from_payload(json!({"title": 42})).is_none());
    assert!(SiteIdentity::from_payload(json!({"title": "bad\ntitle"})).is_none());
    assert!(
        SiteIdentity::from_payload(json!({"favicon_url": "/uploads/logo.ico", "extra": true}))
            .is_none()
    );
}

#[test]
fn favicon_allows_only_safe_local_or_http_urls() {
    for url in [
        "",
        "/favicon.ico",
        "/uploads/icon.svg?v=2&size=32",
        "https://example.com/icon.png",
        "http://localhost:8080/icon.ico",
    ] {
        assert!(valid_favicon_url(url), "{url}");
    }
    for url in [
        "//evil.test/icon.ico",
        "/\\evil.test/icon.ico",
        "javascript:alert(1)",
        "data:image/svg+xml,bad",
        "file:///tmp/icon.ico",
        "favicon.ico",
        "https://",
        "https://user:pass@example.com/icon.ico",
        "/icon\" onload=\"bad",
        "/icon'bad",
        "/icon\nbad",
        "/icon bad",
        "\u{0000}/icon.ico",
    ] {
        assert!(!valid_favicon_url(url), "{url:?}");
    }
    assert!(!valid_favicon_url(&format!("/{}", "x".repeat(2048))));
}

#[test]
fn browser_title_is_optional_bounded_text() {
    assert!(valid_browser_title(&json!({"title":"Legacy page"})));
    assert!(valid_browser_title(&json!({"browser_title":""})));
    assert!(valid_browser_title(
        &json!({"browser_title":"<Page> & \"Title\""})
    ));
    assert!(valid_browser_title(
        &json!({"browser_title":"ą".repeat(200)})
    ));
    assert!(!valid_browser_title(
        &json!({"browser_title":"x".repeat(201)})
    ));
    assert!(!valid_browser_title(&json!({"browser_title":null})));
    assert!(!valid_browser_title(&json!({"browser_title":12})));
}
