use super::*;
use serde_json::json;

#[test]
fn validates_optional_configuration_and_preserves_legacy_pages() {
    assert!(valid_appearance(&json!({})));
    assert!(render_head(&json!({}), None).is_empty());
    assert!(render_head(&json!({"appearance":{"enabled":false}}), None).is_empty());
    assert!(valid_appearance(
        &json!({"appearance":{"enabled":true,"default_mode":"system"}})
    ));
    for invalid in [
        json!(null),
        json!([]),
        json!({"enabled":"yes"}),
        json!({"default_mode":"blue"}),
        json!({"unknown":true}),
    ] {
        assert!(!valid_appearance(&json!({"appearance":invalid})));
    }
}

#[test]
fn early_bootstrap_is_necessary_and_uses_validated_mode() {
    let html = render_head(
        &json!({"appearance":{"enabled":true,"default_mode":"dark"}}),
        None,
    );
    assert!(html.contains("data-consent-category=\"necessary\""));
    assert!(html.contains("cmsAppearanceDefault='dark'"));
    assert!(html.contains("localStorage.getItem"));
    assert!(html.contains("prefers-color-scheme: dark"));
    assert!(html.contains("addEventListener('change',apply)"));
}

#[test]
fn visitor_palette_matches_selectable_dark_theme_and_accepts_runtime_changes() {
    let definition: Value = serde_json::from_str(include_str!("../../../themes/dark-theme/theme.json")).unwrap();
    let css = dark_palette_css(None);
    for (name, value) in definition["colors"].as_object().unwrap() {
        assert!(css.contains(&format!("--theme-{}:{};", name.replace('_', "-"), value.as_str().unwrap())));
    }
    let mut runtime = fallback_dark_colors();
    runtime.background = Some("#121314".into());
    runtime.surface = Some("#232425".into());
    let custom = dark_palette_css(Some(&runtime));
    assert!(custom.contains("--theme-background:#121314;"));
    assert!(custom.contains("--theme-surface:#232425;"));
    assert!(!custom.contains("--theme-background:#0f172a;"));
}

#[test]
fn navigation_configuration_overrides_legacy_page_settings() {
    let legacy = json!({"appearance":{"enabled":true,"default_mode":"dark"}});
    assert_eq!(resolve_navigation(&json!({}), &legacy), legacy);
    let disabled = json!({"appearance":{"enabled":false,"default_mode":"system"}});
    assert_eq!(resolve_navigation(&disabled, &legacy), disabled);
    assert_eq!(resolve_navigation(&json!({}), &json!({})), json!({}));
}

#[test]
fn dark_palette_stylesheet_contains_html_end_tags() {
    let mut colors = fallback_dark_colors();
    colors.primary = Some("red/*</StYlE><img src=x onerror=alert(1)>*/".into());
    let html = render_head(&json!({"appearance":{"enabled":true}}), Some(&colors));
    assert!(!html.contains("</StYlE>"));
    assert!(!html.contains("<img src=x"));
    assert!(html.contains("\\3c /StYlE>"));
}

#[test]
fn dark_overrides_are_recursive_render_only_and_leave_legacy_colors_intact() {
    let source = json!({"background_color":"#ABCDEF", "title_color":"#111",
        "_dark_colors":{"background_color":"theme", "title_color":"#eee"},
        "cards":[{"text_color":"#123456", "_dark_colors":{"text_color":"light"}}],
        "legacy_color":"#fff"});
    let mut rendered = source.clone();
    apply_dark_colors(&mut rendered);
    assert_eq!(rendered["background_color"], "light-dark(#ABCDEF, var(--cms-appearance-surface))");
    assert_eq!(rendered["title_color"], "light-dark(#111, #eee)");
    assert_eq!(rendered["cards"][0]["text_color"], "light-dark(#123456, #123456)");
    assert_eq!(rendered["legacy_color"], "#fff");
    assert!(rendered.get("_dark_colors").is_none());
    assert!(source.get("_dark_colors").is_some());
}

#[test]
fn dark_override_values_cannot_inject_css_or_html() {
    for invalid in ["red);background:url(https://example.com)", "</style><script>", "#123456;", "var(--theme-text,red)"] {
        let mut data = json!({"text_color":"#111", "_dark_colors":{"text_color":invalid}});
        apply_dark_colors(&mut data);
        assert_eq!(data["text_color"], "#111");
        let mut data = json!({"text_color":invalid, "_dark_colors":{"text_color":"#fff"}});
        apply_dark_colors(&mut data);
        assert_eq!(data["text_color"], invalid);
    }
}


#[test]
fn dark_overrides_support_empty_inherited_fields_and_container_backgrounds() {
    let mut data = json!({"backgroundColor":"", "_dark_colors":{"backgroundColor":"#121212", "text_color":"theme"}});
    apply_dark_colors(&mut data);
    assert_eq!(data["backgroundColor"], "var(--cms-only-dark, revert-layer) var(--cms-only-light, #121212)");
    assert_eq!(data["text_color"], "var(--cms-only-dark, revert-layer) var(--cms-only-light, var(--cms-appearance-text))");
}


#[test]
fn dark_overrides_support_numeric_rgb_hsl_without_allowing_nested_css() {
    for color in ["rgb(10, 20, 30)", "rgba(10,20,30,0.5)", "rgb(10 20 30 / 50%)", "hsl(180deg 50% 20%)", "hsla(180,50%,20%,0.5)"] {
        assert!(safe_color(color), "{color}");
        let mut data = json!({"text_color":color,"_dark_colors":{"text_color":"#ffffff"}});
        apply_dark_colors(&mut data);
        assert_eq!(data["text_color"], format!("light-dark({color}, #ffffff)"));
    }
    for color in ["rgb(var(--x),0,0)", "rgba(0,0,0,url(x))", "rgb(0,0,0);background:red", "rgb(0,0,0)</style>", "hsl(NaN 0 0)"] {
        assert!(!safe_color(color), "{color}");
    }
}


#[test]
fn dark_only_overrides_preserve_missing_empty_auto_and_keep_light_semantics() {
    for value in [json!({}), json!({"background_color":""}), json!({"background_color":"auto"})] {
        let mut dark = value.clone();
        dark["_dark_colors"] = json!({"background_color":"#123456"});
        apply_dark_colors(&mut dark);
        assert_eq!(dark["background_color"], "var(--cms-only-dark, revert-layer) var(--cms-only-light, #123456)");
        let mut kept = value.clone();
        kept["_dark_colors"] = json!({"background_color":"light"});
        apply_dark_colors(&mut kept);
        assert_eq!(kept, value);
    }
}

#[test]
fn dark_metadata_cannot_replace_renderer_cells_or_non_color_fields() {
    let mut data = json!({
        "_cell_html":["<section>Rendered child</section>"],
        "title":"", "columns":3, "text_color":["not a color"],
        "_dark_colors":{"_cell_html":"#123456", "title":"#123456", "columns":"#123456", "text_color":"#123456", "invented":"#123456"}
    });
    let original = data.clone();
    apply_dark_colors(&mut data);
    for key in ["_cell_html", "title", "columns", "text_color"] {
        assert_eq!(data[key], original[key], "{key}");
    }
    assert!(data.get("invented").is_none());
}

#[test]
fn component_projection_respects_schema_and_explicit_color_controls() {
    let schema = json!({"properties":{
        "header_background":{"type":"string"}, "text_color":{"type":"string","enum":["auto","light"]},
        "colorful_count":{"type":"number"},
        "items":{"type":"array","items":{"properties":{"foreground":{"type":"string"}}}}
    }});
    let ui = json!({"fields":{"header_background":{"type":"color"},"items":{"fields":{"foreground":{"type":"color"}}}}});
    let mut data = json!({"header_background":"", "text_color":"auto", "colorful_count":5,
        "_dark_colors":{"header_background":"#123456","text_color":"#123456","colorful_count":"#123456","invented_color":"#123456"},
        "items":[{"foreground":"#abcdef","_dark_colors":{"foreground":"#123456"}}]});
    apply_component_dark_colors(&mut data, &schema, &ui);
    assert!(data["header_background"].as_str().unwrap().contains("#123456"));
    assert_eq!(data["text_color"], "auto");
    assert_eq!(data["colorful_count"], 5);
    assert!(data.get("invented_color").is_none());
    assert_eq!(data["items"][0]["foreground"], "light-dark(#abcdef, #123456)");
}


#[test]
fn additional_navigation_buttons_declare_and_project_the_editor_color_contract() {
    let manifest: Value = serde_json::from_str(include_str!("../../../plugins/nav-bar/plugin.json")).unwrap();
    let properties = &manifest["schema"]["properties"];
    for field in ["cta_color", "cta_text_color", "cta_border_color", "cta_icon_color", "cta_icon_hover_color", "cta_icon_background_color", "cta_icon_border_color"] {
        let declared = &properties["additional_ctas"]["items"]["properties"][field];
        let mut top = properties[field].clone();
        top.as_object_mut().unwrap().remove("default");
        assert_eq!(declared, &top, "{field}");
        assert!(declared.get("default").is_none());
    }
    let saved = json!({"additional_ctas":[{"cta_text":"Action","cta_color":"#112233","_dark_colors":{"cta_color":"#abcdef","_cell_html":"#123456","invented_color":"#123456"}}]});
    let mut rendered = saved.clone();
    apply_component_dark_colors(&mut rendered, &manifest["schema"], &manifest["ui_config"]);
    assert_eq!(rendered["additional_ctas"][0]["cta_color"], "light-dark(#112233, #abcdef)");
    assert!(rendered["additional_ctas"][0].get("_cell_html").is_none());
    assert!(rendered["additional_ctas"][0].get("invented_color").is_none());
    assert!(saved["additional_ctas"][0].get("_dark_colors").is_some());
    let mut inherited = json!({"additional_ctas":[{"cta_color":"","_dark_colors":{"cta_color":"#abcdef"}}]});
    apply_component_dark_colors(&mut inherited, &manifest["schema"], &manifest["ui_config"]);
    assert_eq!(inherited["additional_ctas"][0]["cta_color"], "var(--cms-only-dark, revert-layer) var(--cms-only-light, #abcdef)");
}
