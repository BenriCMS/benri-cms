use super::{
    has_unclassified_script, render_google_analytics, strip_unclassified_script_tags,
};

#[test]
fn detects_only_scripts_without_a_consent_category() {
    assert!(has_unclassified_script(
        "<p>Before</p><script>run()</script>"
    ));
    assert!(!has_unclassified_script(
        r#"<script type="text/plain" data-consent-category="analytics">run()</script>"#
    ));
    assert!(!has_unclassified_script("<p>No scripts</p>"));
}

#[test]
fn blocking_preserves_classified_scripts_and_surrounding_markup() {
    let html = r#"<p>Before</p><script>blocked()</script><script type="text/plain" data-consent-category="marketing">allowed()</script><p>After</p>"#;
    let filtered = strip_unclassified_script_tags(html);
    assert!(!filtered.contains("blocked()"));
    assert!(filtered.contains("allowed()"));
    assert!(filtered.contains("<p>Before</p>"));
    assert!(filtered.contains("<p>After</p>"));
}

#[test]
fn google_analytics_uses_validated_consent_mode_markup() {
    let html = render_google_analytics("G-ABC12345");
    assert!(html.contains("analytics_storage:'denied'"));
    assert!(html.contains("ad_user_data:'denied'"));
    assert!(html.contains("gtag/js?id=G-ABC12345"));
    assert!(html.contains("type=\"text/plain\" data-consent-category=\"analytics\""));
    assert!(html.contains("gtag('config','G-ABC12345'"));
    assert!(render_google_analytics("UA-12345-1").is_empty());
    assert!(render_google_analytics("G-ABC123\"><script>").is_empty());
}
