use super::PageTemplate;
use serde_json::json;

#[test]
fn legacy_templates_need_no_shared_site_element_seed() {
    let template: PageTemplate = serde_json::from_value(json!({
        "name": "Existing starter",
        "layout": { "root": { "type": "container", "children": [] } }
    }))
    .unwrap();
    assert!(template.site_elements.is_none());
    assert!(
        serde_json::to_value(template)
            .unwrap()
            .get("site_elements")
            .is_none()
    );
}

#[test]
fn template_site_elements_stay_separate_from_saved_page_layout() {
    let template: PageTemplate = serde_json::from_value(json!({
        "name": "Site starter",
        "layout": { "root": { "type": "container", "children": [] } },
        "site_elements": {
            "navigation": { "logo_text": "benri" },
            "footer": { "tagline": "Build freely." }
        }
    }))
    .unwrap();
    assert_eq!(
        template.site_elements.as_ref().unwrap()["navigation"]["logo_text"],
        "benri"
    );
    assert!(template.layout.get("site_elements").is_none());
    assert_eq!(
        serde_json::to_value(template).unwrap()["site_elements"]["footer"]["tagline"],
        "Build freely."
    );
}
