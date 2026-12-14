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

#[tokio::test]
async fn palette_transaction_keeps_theme_selection_and_reload_stable() {
    let registry = super::ThemeRegistry::new(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../themes"),
    )
    .unwrap();
    registry.load_themes().await.unwrap();
    registry.set_active_theme("default").await.unwrap();
    let guard = registry.lock_site_palette().await;
    let selected = registry.get_active_theme().await.unwrap();
    assert!(
        tokio::time::timeout(
            std::time::Duration::from_millis(20),
            registry.set_active_theme("dark-theme")
        )
        .await
        .is_err()
    );
    assert!(
        tokio::time::timeout(std::time::Duration::from_millis(20), registry.load_themes())
            .await
            .is_err()
    );
    assert_eq!(
        registry.get_active_theme_id().await.as_deref(),
        Some(selected.id.as_str())
    );
    drop(guard);
    registry.set_active_theme("dark-theme").await.unwrap();
    assert_eq!(
        registry.get_active_theme_id().await.as_deref(),
        Some("dark-theme")
    );
}
