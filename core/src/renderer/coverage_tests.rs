use super::*;
use crate::builtin_tests::Fixture;
use serde_json::json;

#[test]
fn cache_keys_are_order_independent_but_include_route_query_and_page() {
    let cache = PageCache::new(60);
    let route = HashMap::from([("a".into(), "1".into()), ("b".into(), "2".into())]);
    let reversed = HashMap::from([("b".into(), "2".into()), ("a".into(), "1".into())]);
    let query = HashMap::from([("q".into(), "search".into())]);
    cache.set("page", &route, &query, "cached".into(), cache.generation());
    assert_eq!(
        cache.get("page", &reversed, &query).as_deref(),
        Some("cached")
    );
    assert!(cache.get("other", &route, &query).is_none());
    assert!(cache.get("page", &HashMap::new(), &query).is_none());
    assert!(cache.get("page", &route, &HashMap::new()).is_none());
    cache.invalidate_page("page");
    assert!(cache.get("page", &route, &query).is_none());
}

#[test]
fn full_cache_reclaims_expired_entries_before_removing_live_entries() {
    let mut cache = PageCache::new(60);
    cache.max_entries = 4;
    let params = HashMap::new();
    let generation = cache.generation();
    for id in ["expired", "live-a", "live-b", "live-c"] {
        cache.set(id, &params, &params, id.into(), generation);
    }
    let expired = PageCache::cache_key("expired", &params, &params);
    cache
        .entries
        .write()
        .unwrap()
        .get_mut(&expired)
        .unwrap()
        .rendered_at = Instant::now() - Duration::from_secs(61);
    assert!(cache.get("expired", &params, &params).is_none());
    cache.set("new", &params, &params, "new".into(), generation);
    assert_eq!(cache.entries.read().unwrap().len(), 4);
    for id in ["live-a", "live-b", "live-c", "new"] {
        assert_eq!(cache.get(id, &params, &params).as_deref(), Some(id));
    }
    cache.set("overflow", &params, &params, "overflow".into(), generation);
    assert_eq!(cache.entries.read().unwrap().len(), 4);
    assert!(cache.get("overflow", &params, &params).is_some());
}

#[test]
fn zero_ttl_never_serves_cached_html() {
    let cache = PageCache::new(0);
    let params = HashMap::new();
    cache.set("page", &params, &params, "old".into(), 0);
    assert!(cache.get("page", &params, &params).is_none());
}

#[tokio::test]
async fn render_plan_validates_structure_and_skips_duplicate_site_blocks() {
    let fixture = Fixture::new(json!({})).await;
    for (node, message) in [
        (json!({}), "missing 'type'"),
        (json!({"type":"unknown"}), "Unknown layout node"),
        (json!({"type":"container"}), "missing 'flex'"),
    ] {
        assert!(
            fixture
                .renderer
                .build_render_plan(&node)
                .unwrap_err()
                .to_string()
                .contains(message)
        );
    }
    let node = json!({"type":"container","id":"root\"<", "flex":{"flexDirection":"row-reverse"},"style":{"color":"red\"<","ignored":1},"children":[{"type":"block","plugin":"nav-bar"},{"type":"block","plugin":"footer"},{"type":"block","plugin":"raw-html","data":{"html":"Hello"}}]});
    let RenderPlan::Container {
        opening,
        children,
        closing,
    } = fixture.renderer.build_render_plan(&node).unwrap()
    else {
        panic!("expected container")
    };
    assert!(opening.contains("layout-container--row"));
    assert!(opening.contains("root&quot;&lt;"));
    assert!(opening.contains("red&quot;&lt;"));
    assert!(!opening.contains("ignored"));
    assert_eq!(children.len(), 1);
    assert_eq!(closing, "</div>");
}

#[tokio::test]
async fn flex_styles_preserve_zero_and_negative_order_and_map_stretch() {
    let fixture = Fixture::new(json!({})).await;
    let properties = json!({"display":"flex","flexDirection":"column","flexWrap":"wrap","justifyContent":"stretch","alignItems":"center","alignContent":"stretch","gap":"10px","rowGap":"5px","columnGap":"4px","flex":"1 0 auto","flexGrow":0,"flexShrink":0,"flexBasis":"50%","alignSelf":"end","order":-2,"width":"100%","minWidth":"20px","maxWidth":"900px","height":"auto","minHeight":"1px","maxHeight":"100vh","padding":"4px","margin":"auto","backgroundColor":"red","border":"1px solid black","borderRadius":"8px"});
    let css = fixture.renderer.build_flex_style(&properties).unwrap();
    for expected in [
        "justify-content: flex-start;",
        "flex-grow: 0;",
        "flex-shrink: 0;",
        "order: -2;",
        "row-gap: 5px;",
        "column-gap: 4px;",
        "border-radius: 8px;",
        "align-content: stretch;",
        "max-height: 100vh;",
    ] {
        assert!(css.contains(expected), "{css}");
    }
    assert_eq!(
        fixture
            .renderer
            .build_flex_style(&json!({"order":"bad","flexGrow":-1}))
            .unwrap(),
        ""
    );
}

#[test]
fn script_stripping_handles_case_multiple_tags_and_unclosed_input() {
    for source in [
        "before<script>alert(1)</script>after",
        "before<SCRIPT src='x'>alert(1)</SCRIPT>after",
        "before<script>one</script><script>two</script>after",
    ] {
        assert_eq!(strip_script_tags(source), "beforeafter");
    }
    assert_eq!(strip_script_tags("before<script>unfinished"), "before");
    assert_eq!(strip_script_tags("plain text"), "plain text");
}

#[test]
fn strict_policy_preserves_classified_scripts_and_removes_unclassified_types() {
    for html in [
        "<script data-consent-category='analytics'>run()</script>",
        "<script data-consent-category='necessary' type='application/json'>{}</script>",
    ] {
        assert!(!has_unclassified_script(html), "{html}");
        assert_eq!(strip_unclassified_script_tags(html), html);
    }
    for html in [
        "<SCRIPT>run()</SCRIPT>",
        "<script src='x.js'></script>",
        "<script type='module'>run()</script>",
        "<script type='application/json'>{}</script>",
    ] {
        assert!(has_unclassified_script(html), "{html}");
        assert_eq!(strip_unclassified_script_tags(html), "");
    }
}

#[test]
fn top_badge_reservation_respects_content_area_and_existing_data() {
    for badge in [
        json!({"text":"New","area":"card-top"}),
        json!({"text":"New","icon":"star","area":"card-top"}),
    ] {
        let child =
            json!({"type":"block","plugin":"card","data":{"badges":[badge],"title":"Kept"}});
        assert!(card_child_has_top_badge(&child));
        let reserved = add_card_top_badge_row_reservation(&child);
        assert_eq!(reserved["data"]["title"], "Kept");
        assert_ne!(reserved, child);
        assert_eq!(child["data"]["badges"][0]["text"], "New");
    }
    for badge in [
        json!({"text":"","area":"card-top"}),
        json!({"text":"New","area":"content"}),
        json!({"text":"   ","area":"card-top"}),
    ] {
        assert!(!card_badge_is_visible_top_badge(&badge), "{badge}");
    }
}

#[tokio::test]
async fn preview_uses_submitted_content_without_changing_saved_page_or_cache() {
    let saved = json!({"title":"Saved title","root":{"id":"root","type":"container","flex":{},"children":[{"id":"text","type":"block","plugin":"raw-html","data":{"html":"<p>Saved body</p>"}}]}});
    let fixture = Fixture::new(saved.clone()).await;
    let published = fixture
        .renderer
        .render_page("fixture", HashMap::new(), HashMap::new(), false)
        .await
        .unwrap();
    let mut draft = saved.clone();
    draft["title"] = json!("Draft title");
    draft["root"]["children"][0]["data"]["html"] = json!("<p>Draft body</p>");
    let preview = fixture
        .renderer
        .render_unsaved_preview("fixture", "/draft", &draft, None)
        .await
        .unwrap();
    assert!(preview.contains("Draft body"));
    assert!(!preview.contains("Saved body"));
    assert_eq!(fixture.content.0, saved);
    let still_published = fixture
        .renderer
        .render_page("fixture", HashMap::new(), HashMap::new(), false)
        .await
        .unwrap();
    assert_eq!(still_published, published);
    assert!(
        fixture
            .renderer
            .render_unsaved_preview("missing", "/draft", &draft, None)
            .await
            .is_err()
    );
    assert!(
        fixture
            .renderer
            .render_page("missing", HashMap::new(), HashMap::new(), false)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn consent_installation_and_disable_state_gate_integrations() {
    use crate::settings_repository::SettingsRepository;
    let fixture = Fixture::new(json!({})).await;
    assert!(!fixture.renderer.cookie_consent_is_installed());
    fixture
        .settings
        .set_setting(
            crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING,
            r#"["cookie-consent"]"#,
        )
        .unwrap();
    assert!(fixture.renderer.cookie_consent_is_installed());
    fixture
        .settings
        .set_setting(
            crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING,
            r#"["cookie-consent"]"#,
        )
        .unwrap();
    assert!(!fixture.renderer.cookie_consent_is_installed());
    fixture
        .settings
        .set_setting(crate::api::DISABLED_OPTIONAL_PLUGINS_SETTING, "[]")
        .unwrap();
    for (settings, expected) in [
        ("broken", "warn"),
        (r#"{"unclassified_script_policy":"block"}"#, "block"),
        (r#"{"unclassified_script_policy":"unknown"}"#, "warn"),
    ] {
        fixture
            .settings
            .set_setting(crate::api::COOKIE_CONSENT_SETTING, settings)
            .unwrap();
        assert_eq!(fixture.renderer.unclassified_script_policy(), expected);
    }
}

#[tokio::test]
async fn consent_integrations_filter_category_placement_and_unsafe_urls() {
    use crate::settings_repository::SettingsRepository;
    let fixture = Fixture::new(json!({})).await;
    fixture
        .settings
        .set_setting(
            crate::api::INSTALLED_OPTIONAL_PLUGINS_SETTING,
            r#"["cookie-consent"]"#,
        )
        .unwrap();
    let integrations = json!({"items":[
        {"id":"required","enabled":true,"category":"necessary","placement":"head","src":"/required.js"},
        {"id":"analytics","enabled":true,"category":"analytics","placement":"body_end","src":"https://example.test/a.js?a=1&b=2","cleanup_global":"cleanup"},
        {"id":"disabled","enabled":false,"category":"necessary","placement":"head","src":"/disabled.js"},
        {"id":"unsafe","enabled":true,"category":"analytics","placement":"head","src":"javascript:bad()"},
        {"id":"unknown","enabled":true,"category":"unknown","placement":"head","src":"/unknown.js"}
    ]});
    fixture
        .settings
        .set_setting(
            crate::api::CONSENT_INTEGRATIONS_SETTING,
            &integrations.to_string(),
        )
        .unwrap();
    let head = fixture
        .renderer
        .render_consent_integrations("head")
        .unwrap();
    assert!(head.contains("/required.js"));
    assert!(!head.contains("text/plain"));
    for missing in ["disabled.js", "unknown.js", "javascript", "a.js"] {
        assert!(!head.contains(missing), "{head}");
    }
    let body = fixture
        .renderer
        .render_consent_integrations("body_end")
        .unwrap();
    assert!(body.contains("type=\"text/plain\""));
    assert!(body.contains("a=1&amp;b=2"));
    assert!(body.contains("data-consent-cleanup=\"cleanup\""));
}


#[tokio::test]
async fn dark_colors_reach_native_renderer_without_mutating_saved_content() {
    let saved = json!({"root":{"id":"root","type":"container","flex":{"backgroundColor":"#ffffff","_dark_colors":{"backgroundColor":"#101010"}},"children":[{"id":"text","type":"block","plugin":"text-block","data":{"content":"Hello","color":"#111111","_dark_colors":{"color":"#eeeeee"}}}]}});
    let fixture = Fixture::new(saved.clone()).await;
    let html = fixture.renderer.render_page("fixture", HashMap::new(), HashMap::new(), false).await.unwrap();
    assert!(html.contains("light-dark(#111111, #eeeeee)"));
    assert!(html.contains("light-dark(#ffffff, #101010)"));
    assert!(html.contains("html{color-scheme:light;"));
    assert!(!html.contains("color-scheme:dark"));
    assert_eq!(fixture.content.0, saved);
}

#[tokio::test]
#[ignore = "requires built Content Grid WASM artifact"]
async fn appearance_metadata_cannot_replace_rendered_content_grid_children() {
    let saved = json!({"root":{"id":"root","type":"container","flex":{},"children":[{
        "id":"grid","type":"block","plugin":"content-grid",
        "data":{"columns":"2","_dark_colors":{"_cell_html":"#123456"}},
        "children":[{"id":"child","type":"block","plugin":"text-block","data":{"content":"Preserved rendered child"}}]
    }]}});
    let fixture = Fixture::new(saved.clone()).await;
    let source = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../plugins/content-grid");
    let manifest: Value = serde_json::from_slice(&std::fs::read(source.join("plugin.json")).unwrap()).unwrap();
    let destination = fixture.directory.join("content-grid");
    std::fs::create_dir_all(&destination).unwrap();
    for name in ["plugin.json", manifest["wasm"].as_str().unwrap()] {
        std::fs::copy(source.join(name), destination.join(name)).unwrap();
    }
    fixture.plugins.load_plugins().await.unwrap();
    let html = fixture.renderer.render_page("fixture", HashMap::new(), HashMap::new(), false).await.unwrap();
    assert!(html.contains("Preserved rendered child"));
    assert_eq!(fixture.content.0, saved);
}

#[tokio::test]
#[ignore = "requires built FAQ and Data Table WASM artifacts"]
async fn projected_colors_reach_real_faq_and_comparison_headings() {
    let saved = json!({"root":{"id":"root","type":"container","flex":{},"children":[
        {"id":"faq","type":"block","plugin":"faq","data":{"question_color":"","_dark_colors":{"question_color":"#abcdef"},"items":[{"question":"Question","answer":"Answer"}]}},
        {"id":"comparison","type":"block","plugin":"data-table","data":{"plans":[{"name":"Styled option"}],"heading_styles":{"option_name":{"color":"#112233","_dark_colors":{"color":"#abcdef"}}}}},
        {"id":"kept","type":"block","plugin":"data-table","data":{"plans":[{"name":"Kept option"}],"heading_styles":{"option_name":{"color":"#445566","_dark_colors":{"color":"light"}}}}}
    ]}});
    let fixture = Fixture::new(saved.clone()).await;
    for id in ["faq", "data-table"] {
        let source = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../plugins").join(id);
        let manifest: Value = serde_json::from_slice(&std::fs::read(source.join("plugin.json")).unwrap()).unwrap();
        let destination = fixture.directory.join(id);
        std::fs::create_dir_all(&destination).unwrap();
        for name in ["plugin.json", manifest["wasm"].as_str().unwrap()] {
            std::fs::copy(source.join(name), destination.join(name)).unwrap();
        }
    }
    fixture.plugins.load_plugins().await.unwrap();
    let html = fixture.renderer.render_page("fixture", HashMap::new(), HashMap::new(), false).await.unwrap();
    assert!(html.contains("--faq-question-color: var(--cms-only-dark, revert-layer) var(--cms-only-light, #abcdef)"));
    assert!(!html.contains("--faq-question-color: transparent"));
    assert!(html.contains("color:light-dark(#112233, #abcdef)"));
    assert!(html.contains("color:light-dark(#445566, #445566)"));
    assert_eq!(fixture.content.0, saved);
}


#[tokio::test]
#[ignore = "requires built Navbar WASM artifact"]
async fn additional_navbar_color_overrides_reach_the_guest() {
    let saved = json!({"root":{"id":"root","type":"container","flex":{},"children":[]},"localization":{"site_elements":{"navigation":{"logo_text":"Site","appearance":{"enabled":true,"default_mode":"light"},"additional_ctas":[{"cta_text":"Extra action","cta_url":"/extra","cta_style":"primary","cta_color":"#112233","_dark_colors":{"cta_color":"#abcdef","_cell_html":"#123456"}}]}}}});
    let fixture = Fixture::new(saved.clone()).await;
    let source = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../plugins/nav-bar");
    let manifest: Value = serde_json::from_slice(&std::fs::read(source.join("plugin.json")).unwrap()).unwrap();
    let destination = fixture.directory.join("nav-bar");
    std::fs::create_dir_all(&destination).unwrap();
    for name in ["plugin.json", manifest["wasm"].as_str().unwrap()] {
        std::fs::copy(source.join(name), destination.join(name)).unwrap();
    }
    fixture.plugins.load_plugins().await.unwrap();
    let html = fixture.renderer.render_page("fixture", HashMap::new(), HashMap::new(), false).await.unwrap();
    assert!(html.contains("Extra action"));
    assert!(html.contains("light-dark(#112233, #abcdef)"));
    assert_eq!(fixture.content.0, saved);
}
