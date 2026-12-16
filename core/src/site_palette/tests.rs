use super::*;
use serde_json::json;
fn colors() -> Value {
    json!({"primary":"#123456", "secondary":"#654321", "background":"#fafafa", "surface":"#eeeeee", "text":"#112233", "text_muted":"#445566", "border":"#cccccc", "accent":"#aabbcc"})
}

#[test]
fn preserves_color_mode_enums_and_recolors_real_color_fields() {
    for mode in ["auto", "light", "dark"] {
        let mut cta =
            json!({"text_color":mode, "headline_color":"red", "buttons":[{"text_color":"red"}]});
        apply_component(&mut cta, &colors(), "cta-section");
        assert_eq!(cta["text_color"], mode);
        assert_eq!(cta["headline_color"], "#112233");
        assert_eq!(cta["buttons"][0]["text_color"], "#fafafa");
    }
    let mut cta = json!({"headline":"Keep title"});
    apply_component(&mut cta, &colors(), "cta-section");
    assert_eq!(cta["text_color"], "auto");
}

#[test]
fn retains_container_gradients_and_preserves_background_image_urls() {
    let mut layout = json!({"root":{"type":"container", "flex":{
        "backgroundColor":"linear-gradient(red, blue)", "gap":"16px"
    }, "style":{
        "background":"radial-gradient(red, blue)",
        "background-image":"conic-gradient(red, blue)",
        "backgroundImage":"URL(/images/red.png)",
        "padding":"20px"
    }, "children":[{"type":"container", "flex":{"backgroundColor":"url(/pink.png)"}, "style":{"background":"url(/bg.png) center/cover no-repeat"}}]}});
    apply_layout(&mut layout, &colors());
    let gradient = palette_gradient(&colors());
    assert_eq!(layout["root"]["flex"]["backgroundColor"], gradient);
    assert_eq!(layout["root"]["style"]["background"], gradient);
    assert_eq!(layout["root"]["style"]["background-image"], gradient);
    assert_eq!(
        layout["root"]["style"]["backgroundImage"],
        "URL(/images/red.png)"
    );
    assert_eq!(layout["root"]["style"]["padding"], "20px");
    assert_eq!(
        layout["root"]["children"][0]["flex"]["backgroundColor"],
        "url(/pink.png)"
    );
    assert_eq!(
        layout["root"]["children"][0]["style"]["background"],
        "url(/bg.png) center/cover no-repeat"
    );
}

#[test]
fn recolors_video_rich_text_preserving_content_links_and_raw_html() {
    let mut video = json!({"text_above":"<p style='color:red'><a href='/red'>Above</a></p>", "text_below":"<p style='background-color:blue'>Below</p>", "video_url":"https://example.com/red"});
    apply_component(&mut video, &colors(), "video-embed");
    assert!(
        video["text_above"]
            .as_str()
            .unwrap()
            .contains("color: #112233")
    );
    assert!(
        video["text_above"]
            .as_str()
            .unwrap()
            .contains("href='/red'>Above</a>")
    );
    assert!(
        video["text_below"]
            .as_str()
            .unwrap()
            .contains("background-color: #fafafa")
    );
    assert_eq!(video["video_url"], "https://example.com/red");
    let mut raw = json!({"text_above":"<p style='color:red'>Above</p>"});
    let original = raw.clone();
    apply_component(&mut raw, &colors(), "raw-html");
    assert_eq!(raw, original);
}

#[test]
fn consent_palette_stays_within_opaque_hex_api_contract() {
    for (input, expected) in [
        ("#AbC", "#aabbcc"),
        ("#abc4", "#aabbcc"),
        ("#12345680", "#123456"),
        ("red", "#ff0000"),
        ("rgb(10, 20, 30)", "#0a141e"),
        ("rgba(100%, 0%, 0%, .5)", "#ff0000"),
        ("rgb(0 255 0 / 25%)", "#00ff00"),
        ("hsl(240, 100%, 50%)", "#0000ff"),
        ("hsla(.5turn 100% 50% / .2)", "#00ffff"),
    ] {
        assert_eq!(opaque_hex(input).as_deref(), Some(expected), "{input}");
    }
    let palette = json!({"primary":"rgb(10,20,30)", "background":"#fff", "text":"hsl(240,100%,50%)", "border":"var(--border)", "surface":"color(display-p3 1 0 0)"});
    let mut consent = json!({"title":"Original title", "primary_color":"red", "background_color":"blue", "text_color":"red", "border_color":"red", "secondary_color":"red", "revision":4});
    apply_component(&mut consent, &palette, "cookie-consent");
    assert_eq!(consent["primary_color"], "#0a141e");
    assert_eq!(consent["background_color"], "#ffffff");
    assert_eq!(consent["text_color"], "#0000ff");
    // Context-dependent/unsupported expressions use valid role defaults.
    assert_eq!(consent["border_color"], "#e2e8f0");
    assert_eq!(consent["secondary_color"], "#f8fafc");
    assert_eq!(consent["title"], "Original title");
    assert_eq!(consent["revision"], 4);
    for (key, value) in consent.as_object().unwrap() {
        if color_key(key) {
            let value = value.as_str().unwrap();
            assert_eq!(value.len(), 7, "{key}");
            assert!(
                value.starts_with('#') && value[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
            );
        }
    }
}

#[test]
fn resets_nested_native_and_external_colors_preserving_content() {
    let mut layout = json!({"title":"Saved title", "root":{"type":"container", "flex":{"backgroundColor":"red", "gap":"24px", "border":"1px solid red"}, "style":{"color":"red", "background-color":"blue"}, "children":[
        {"type":"block", "plugin":"button", "id":"button-1", "data":{"text":"Visit", "url":"/contact", "background_color":"pink", "text_color":"black", "unknown":42}},
        {"type":"block", "plugin":"hero", "data":{"title":"Hello", "title_color":"red", "description_color":"orange", "background_gradient":"linear-gradient(red, blue)", "background_type":"gradient"}},
        {"type":"block", "plugin":"content-grid", "data":{}, "children":[{"type":"block", "plugin":"card", "data":{"background_color":"pink", "buttons":[{"text":"Go", "background_color":"purple", "text_color":"yellow"}]}}]}
    ]}});
    apply_layout(&mut layout, &colors());
    assert_eq!(layout["root"]["flex"]["backgroundColor"], "#fafafa");
    assert_eq!(layout["root"]["flex"]["gap"], "24px");
    assert_eq!(layout["root"]["flex"]["border"], "1px solid #cccccc");
    assert_eq!(layout["root"]["style"]["color"], "#112233");
    assert_eq!(layout["root"]["style"]["background-color"], "#fafafa");
    let blocks = &layout["root"]["children"];
    assert_eq!(blocks[0]["data"]["background_color"], "#123456");
    assert_eq!(blocks[0]["data"]["text_color"], "#fafafa");
    assert_eq!(blocks[0]["data"]["url"], "/contact");
    assert_eq!(blocks[0]["data"]["unknown"], 42);
    assert_eq!(blocks[1]["data"]["title_color"], "#112233");
    assert_eq!(blocks[1]["data"]["description_color"], "#445566");
    assert_eq!(blocks[1]["data"]["background_type"], "gradient");
    assert!(
        !blocks[1]["data"]["background_gradient"]
            .as_str()
            .unwrap()
            .contains("red")
    );
    assert_eq!(
        blocks[2]["children"][0]["data"]["background_color"],
        "#eeeeee"
    );
    assert_eq!(
        blocks[2]["children"][0]["data"]["buttons"][0]["background_color"],
        "#123456"
    );
    // A later element edit is ordinary saved data, with no render-time override.
    layout["root"]["children"][0]["data"]["background_color"] = json!("#ff00ff");
    assert_eq!(
        layout["root"]["children"][0]["data"]["background_color"],
        "#ff00ff"
    );
}

#[test]
fn handles_button_variants_navigation_and_default_gradients() {
    let mut nav = json!({"cta_color":"red", "cta_text_color":"yellow", "announcement_background":"orange", "background_type":"gradient"});
    apply_component(&mut nav, &colors(), "nav-bar");
    assert_eq!(nav["cta_color"], "#123456");
    assert_eq!(nav["cta_text_color"], "#fafafa");
    assert_eq!(nav["announcement_background"], "#fafafa");
    assert!(
        nav["background_gradient"]
            .as_str()
            .unwrap()
            .contains("#123456")
    );
    for (plugin, data, background, text) in [
        (
            "button",
            json!({"variant":"outline", "background_color":"pink", "text_color":"red"}),
            "background_color",
            "text_color",
        ),
        (
            "nav-bar",
            json!({"cta_style":"outline", "cta_color":"pink", "cta_text_color":"red"}),
            "cta_color",
            "cta_text_color",
        ),
        (
            "hero",
            json!({"primary_button_style":"ghost", "primary_button_background_color":"pink", "primary_button_text_color":"red"}),
            "primary_button_background_color",
            "primary_button_text_color",
        ),
    ] {
        let mut data = data;
        apply_component(&mut data, &colors(), plugin);
        assert_eq!(data[background], "#fafafa", "{plugin}");
        assert_eq!(data[text], "#123456", "{plugin}");
    }
}

#[test]
fn preserves_cta_text_modes_and_recolors_nested_button_colors() {
    for mode in [None, Some("auto"), Some("light"), Some("dark")] {
        let mut data = json!({
            "title": "Authored title",
            "buttons": [{"text": "Keep this label", "url": "/contact", "color": "red", "text_color": "yellow"}]
        });
        if let Some(mode) = mode {
            data["text_color"] = json!(mode);
        }
        apply_component(&mut data, &colors(), "cta-section");
        assert_eq!(data["text_color"], mode.unwrap_or("auto"));
        assert_eq!(data["title"], "Authored title");
        assert_eq!(data["buttons"][0]["text"], "Keep this label");
        assert_eq!(data["buttons"][0]["url"], "/contact");
        assert_eq!(data["buttons"][0]["color"], "#123456");
        assert_eq!(data["buttons"][0]["text_color"], "#fafafa");
    }
}

#[test]
fn resets_schema_defaults_and_shared_localized_elements() {
    let mut layout = json!({"localization":{"site_elements":{"navigation":{"logo_text":"Kot", "logo_text_color":"red"}, "footer":{"text_color":"red"}}}});
    apply_layout(&mut layout, &colors());
    assert_eq!(
        layout["localization"]["site_elements"]["navigation"]["logo_text_color"],
        "#112233"
    );
    let mut nav =
        json!({"logo_text":"Keep me", "menu_items":[{"label":"Home", "url":"/", "color":"red"}]});
    apply_component(&mut nav, &colors(), "nav-bar");
    assert_eq!(nav["logo_text_color"], "#112233");
    assert_eq!(nav["menu_items"][0]["label"], "Home");
}

#[test]
fn rich_text_keeps_quoted_fonts_and_background_images() {
    let html = "<p style='font-family: \"Lato\";color: red;background:url(/red.png)'>Text</p>";
    let changed = recolor_rich_text(html, &colors());
    assert!(changed.contains("font-family: &quot;Lato&quot;"));
    assert!(changed.contains("background:url(/red.png)"));
    assert!(changed.contains("color: #112233"));
}

#[test]
fn rich_text_preserves_case_insensitive_background_urls_and_other_background_parts() {
    for function in ["url", "URL", "Url", "uRl"] {
        let background =
            format!("background:{function}(/authored.png) center / cover no-repeat red");
        let html = format!("<p style='{background};color:red;font-weight:700'>Authored text</p>");
        let changed = recolor_rich_text(&html, &colors());
        assert!(changed.contains(&background), "{changed}");
        assert!(changed.contains("color: #112233"));
        assert!(changed.contains("font-weight:700"));
        assert!(changed.contains("Authored text"));
    }
}

#[test]
fn layout_background_images_keep_their_full_css_declaration() {
    let background = "URL(/authored.png) center / cover no-repeat red";
    let mut layout = json!({"root":{"type":"container", "style":{"background":background, "color":"red"}, "children":[]}});
    apply_layout(&mut layout, &colors());
    assert_eq!(layout["root"]["style"]["background"], background);
    assert_eq!(layout["root"]["style"]["color"], "#112233");
}

#[test]
fn recolors_rich_text_without_changing_markup_or_embedded_code() {
    let mut data = json!({"content":"<p style='color:red;font-weight:700;background-color:blue'>Zażółć <a href='/red'>Link</a></p><!-- <p style='color:red'> --><script>const s = \"<p style='color:red'>\";</script>"});
    apply_component(&mut data, &colors(), "text-block");
    let html = data["content"].as_str().unwrap();
    assert!(html.contains("color: #112233;font-weight:700;background-color: #fafafa"));
    assert!(html.contains("href='/red'"));
    assert!(html.contains("<!-- <p style='color:red'> -->"));
    assert!(html.contains("<script>const s = \"<p style='color:red'>\";</script>"));
    let mut custom = json!({"html":"<div style='color:red'>Custom</div>", "color":"red"});
    let original = custom.clone();
    apply_component(&mut custom, &colors(), "raw-html");
    assert_eq!(custom, original);
}

#[test]
fn preserves_quoted_image_set_layers_with_gradients_during_apply_and_reset() {
    for image_set in ["image-set", "IMAGE-SET", "-webkit-image-set"] {
        let background = format!("linear-gradient(red, blue), {image_set}(\"/photo.webp\" 1x, '/photo@2x.webp' 2x)");
        for field in ["background", "backgroundImage", "background-image"] {
            let mut layout = json!({"root":{"type":"container", "style":{
                field: background, "color":"red"
            }, "children":[]}});
            for palette in [colors(), json!({"primary":"#abcdef", "secondary":"#fedcba", "text":"#010203"})] {
                apply_layout(&mut layout, &palette);
                assert_eq!(layout["root"]["style"][field], background);
                assert_eq!(layout["root"]["style"]["color"], palette["text"]);
            }
        }
        let html = format!("<p style='background:linear-gradient(red, blue), {image_set}(\"/photo.webp\" 1x);color:red'>Keep text</p>");
        let recolored = recolor_rich_text(&html, &colors());
        assert!(recolored.contains(&format!("{image_set}(&quot;/photo.webp&quot; 1x)")), "{recolored}");
        assert!(recolored.contains("linear-gradient(red, blue)"));
        assert!(recolored.contains("color: #112233"));
    }
}

#[test]
fn cta_button_styles_retain_distinct_background_and_label_colors() {
    for (style, background, text) in [
        ("solid", "#123456", "#fafafa"),
        ("outline", "#fafafa", "#123456"),
        ("ghost", "#fafafa", "#123456"),
    ] {
        let mut data = json!({"buttons": [{
            "style": style,
            "text": "Keep this label",
            "url": "/contact",
            "color": "red",
            "text_color": "yellow"
        }]});
        apply_component(&mut data, &colors(), "cta-section");
        assert_eq!(data["buttons"][0]["color"], background, "{style}");
        assert_eq!(data["buttons"][0]["text_color"], text, "{style}");
        assert_eq!(data["buttons"][0]["text"], "Keep this label");
        assert_eq!(data["buttons"][0]["url"], "/contact");
    }
}
