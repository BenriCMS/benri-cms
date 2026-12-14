use super::*;

#[test]
fn editors_can_preserve_but_not_substitute_page_site_elements() {
    let plain = json!({"root": {}});
    let original = json!({"root": {}, "localization": {"site_elements": {"navigation": {"logo_text": "Legacy"}}}});
    let changed = json!({"root": {}, "localization": {"site_elements": {"navigation": {"logo_text": "Replacement"}}}});
    assert!(can_write_page_site_elements("editor", &plain, None));
    assert!(!can_write_page_site_elements("editor", &original, None));
    assert!(can_write_page_site_elements(
        "editor",
        &original,
        Some(&original)
    ));
    assert!(!can_write_page_site_elements(
        "editor",
        &changed,
        Some(&original)
    ));
    assert!(!can_write_page_site_elements(
        "editor",
        &plain,
        Some(&original)
    ));
    assert!(can_write_page_site_elements(
        "admin",
        &changed,
        Some(&original)
    ));
}
