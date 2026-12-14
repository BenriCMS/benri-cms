use super::{
    collect_plugin_ids_from_node, merge_site_element_defaults, resolve_navigation_urls,
};
use std::collections::HashSet;
use serde_json::json;

#[test]
fn footer_defaults_fill_missing_values_and_preserve_saved_overrides() {
    let schema = json!({"properties": {
        "logo_text": {"type": "string", "default": "Your Brand"},
        "show_legal": {"type": "boolean"},
        "link_columns": {"type": "array", "default": [{"title": "Navigation"}]},
        "social_links": {"type": "array"}
    }});
    let data = merge_site_element_defaults(
        &schema,
        json!({"logo_text": "My Site", "show_legal": true, "link_columns": []}),
    );

    assert_eq!(data["logo_text"], "My Site");
    assert_eq!(data["show_legal"], true);
    assert_eq!(data["link_columns"], json!([]));
    assert_eq!(data["social_links"], json!([]));
    assert_eq!(
        merge_site_element_defaults(&schema, json!({}))["logo_text"],
        "Your Brand"
    );
}

#[test]
fn published_css_collection_includes_plugins_nested_in_blocks() {
    let layout = json!({
        "type": "container",
        "children": [{
            "type": "block",
            "plugin": "content-grid",
            "children": [{"type": "block", "plugin": "card"}]
        }]
    });
    let mut plugins = HashSet::new();
    collect_plugin_ids_from_node(&layout, &mut plugins);

    assert!(plugins.contains("content-grid"));
    assert!(plugins.contains("card"));
}

#[test]
fn navigation_paths_use_public_site_origin_without_changing_external_links() {
    let mut data = json!({"menu_items": [
        {"label": "Home", "url": "/"},
        {"label": "About", "url": "/about?from=menu#team", "submenu": [
            {"label": "Contact", "url": "/contact"},
            {"label": "External", "url": "https://elsewhere.example/page"}
        ]},
        {"label": "Anchor", "url": "#details"},
        {"label": "Email", "url": "mailto:hello@example.com"},
        {"label": "Protocol relative", "url": "//elsewhere.example/page"}
    ]});

    resolve_navigation_urls(&mut data, "https://deployed.example/");

    assert_eq!(data["menu_items"][0]["url"], "https://deployed.example/");
    assert_eq!(
        data["menu_items"][1]["url"],
        "https://deployed.example/about?from=menu#team"
    );
    assert_eq!(
        data["menu_items"][1]["submenu"][0]["url"],
        "https://deployed.example/contact"
    );
    assert_eq!(
        data["menu_items"][1]["submenu"][1]["url"],
        "https://elsewhere.example/page"
    );
    assert_eq!(data["menu_items"][2]["url"], "#details");
    assert_eq!(data["menu_items"][3]["url"], "mailto:hello@example.com");
    assert_eq!(data["menu_items"][4]["url"], "//elsewhere.example/page");
}

#[test]
fn navigation_paths_stay_relative_without_a_valid_public_site_origin() {
    let mut data = json!({"menu_items": [{"url": "/about"}]});
    resolve_navigation_urls(&mut data, "");
    assert_eq!(data["menu_items"][0]["url"], "/about");
    resolve_navigation_urls(&mut data, "https://cms.example/admin");
    assert_eq!(data["menu_items"][0]["url"], "/about");
}
