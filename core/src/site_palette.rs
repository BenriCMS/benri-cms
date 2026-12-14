//! Applying the site palette is an explicit authoring operation. It changes saved
//! color choices once; rendering never locks out subsequent element overrides.
use serde_json::{Map, Value};
use std::sync::LazyLock;

static DEFINITIONS: LazyLock<Vec<Value>> = LazyLock::new(|| {
    let mut definitions = crate::blocks::definitions();
    for raw in [
        include_str!("../../plugins/nav-bar/plugin.json"),
        include_str!("../../plugins/footer/plugin.json"),
        include_str!("../../plugins/hero/plugin.json"),
        include_str!("../../plugins/cta-section/plugin.json"),
        include_str!("../../plugins/card/plugin.json"),
        include_str!("../../plugins/feature-grid/plugin.json"),
        include_str!("../../plugins/content-grid/plugin.json"),
        include_str!("../../plugins/counter/plugin.json"),
        include_str!("../../plugins/faq/plugin.json"),
        include_str!("../../plugins/tabs/plugin.json"),
        include_str!("../../plugins/steps/plugin.json"),
        include_str!("../../plugins/data-table/plugin.json"),
        include_str!("../../plugins/gallery/plugin.json"),
        include_str!("../../plugins/blog-list/plugin.json"),
        include_str!("../../plugins/blog-post/plugin.json"),
        include_str!("../../plugins/video-embed/plugin.json"),
        include_str!("../../plugins/slider/plugin.json"),
        include_str!("../../plugins/cookie-consent/plugin.json"),
    ] {
        definitions.push(serde_json::from_str(raw).expect("valid bundled component schema"));
    }
    definitions
});

fn color_key(key: &str) -> bool {
    key == "color"
        || key == "announcement_background"
        || key.ends_with("_color")
        || key.ends_with("Color")
        || key.ends_with("-color")
}

fn palette_color<'a>(colors: &'a Value, role: &str) -> &'a str {
    colors
        .get(role)
        .and_then(Value::as_str)
        .unwrap_or(match role {
            "primary" => "#0a74da",
            "secondary" => "#ff5722",
            "accent" => "#6366f1",
            "background" => "#ffffff",
            "surface" => "#f8fafc",
            "border" => "#e2e8f0",
            "text_muted" => "#64748b",
            _ => "#1e293b",
        })
}

fn role<'a>(key: &str, path: &str, plugin: &str, object: &Map<String, Value>) -> &'a str {
    let name = key.to_ascii_lowercase();
    let context = format!("{path}_{name}");
    let button = plugin == "button"
        || context.contains("button")
        || context.contains("cta")
        || (key == "color" && plugin == "cta-section");
    let style_key = if name.starts_with("secondary_cta") {
        "secondary_cta_style"
    } else if name.starts_with("cta_") {
        "cta_style"
    } else if name.starts_with("primary_button") {
        "primary_button_style"
    } else if name.starts_with("secondary_button") {
        "secondary_button_style"
    } else {
        "variant"
    };
    let outline = object
        .get(style_key)
        .or_else(|| object.get("style"))
        .and_then(Value::as_str)
        .is_some_and(|v| matches!(v, "outline" | "ghost" | "text" | "link"));
    if name.contains("border") || context.contains("divider") || name.contains("shadow") {
        return "border";
    }
    if name.contains("overlay") {
        return "text";
    }
    if name.contains("background")
        || name == "bg_color"
        || name == "secondary_color"
        || name == "cta_color"
        || name == "secondary_cta_color"
    {
        return if button {
            if outline {
                "background"
            } else if context.contains("secondary") {
                "secondary"
            } else {
                "primary"
            }
        } else if context.contains("card") || plugin == "card" || name == "secondary_color" {
            "surface"
        } else if context.contains("icon") || context.contains("badge") {
            "accent"
        } else {
            "background"
        };
    }
    if button && (name.contains("text") || key == "color") {
        // CTA's bare `color` means button background, while text color is explicit.
        if key == "color" && plugin == "cta-section" {
            return "primary";
        }
        return if outline { "primary" } else { "background" };
    }
    if name.contains("primary")
        || name.contains("active")
        || name.contains("hover")
        || name.contains("link")
    {
        return "primary";
    }
    if name.contains("secondary") {
        return "secondary";
    }
    if name.contains("icon") || name.contains("accent") {
        return "accent";
    }
    if name.contains("muted")
        || name.contains("description")
        || name.contains("subtitle")
        || name.contains("caption")
    {
        return "text_muted";
    }
    "text"
}

pub(crate) fn apply_component(data: &mut Value, colors: &Value, plugin: &str) {
    // Raw HTML is intentionally custom markup, including scripts/styles, rather
    // than a structured visual component. Never rewrite its source code.
    if plugin == "raw-html" {
        return;
    }
    let schema = DEFINITIONS
        .iter()
        .find(|d| d["id"] == plugin)
        .map(|d| &d["schema"]);
    apply_object(data, colors, plugin, "", schema);
}

fn apply_object(
    data: &mut Value,
    colors: &Value,
    plugin: &str,
    path: &str,
    schema: Option<&Value>,
) {
    match data {
        Value::Array(items) => {
            for item in items {
                apply_object(
                    item,
                    colors,
                    plugin,
                    path,
                    schema.and_then(|s| s.get("items")),
                );
            }
        }
        Value::Object(object) => {
            // Materialize nonempty schema color defaults too: old documents may
            // omit them, but serde defaults would otherwise keep the old colors.
            if let Some(properties) = schema
                .and_then(|s| s.get("properties"))
                .and_then(Value::as_object)
            {
                for (key, field) in properties {
                    if (color_key(key)
                        || (key.ends_with("_gradient")
                            && object.get("background_type").and_then(Value::as_str)
                                == Some("gradient")))
                        && !object.contains_key(key)
                    {
                        if let Some(default) = field
                            .get("default")
                            .and_then(Value::as_str)
                            .filter(|s| !s.is_empty())
                        {
                            object.insert(key.clone(), Value::String(default.to_string()));
                        }
                    }
                }
            }
            let roles: Vec<_> = object
                .iter()
                .filter(|(key, value)| {
                    color_key(key)
                        && value.as_str().is_some_and(|s| !s.is_empty())
                        // A color-named field may select a semantic mode rather
                        // than contain a color, e.g. CTA auto/light/dark.
                        && !schema
                            .and_then(|s| s.get("properties"))
                            .and_then(|properties| properties.get(*key))
                            .and_then(|field| field.get("enum"))
                            .and_then(Value::as_array)
                            .is_some_and(|choices| choices.contains(value))
                })
                .map(|(key, _)| (key.clone(), role(key, path, plugin, object)))
                .collect();
            for (key, role) in roles {
                object.insert(key, Value::String(palette_color(colors, role).to_string()));
            }
            for (key, value) in object.iter_mut() {
                let field_schema = schema
                    .and_then(|s| s.get("properties"))
                    .and_then(|p| p.get(key));
                if (key.ends_with("_gradient") || key.ends_with("Gradient"))
                    && value.as_str().is_some_and(|s| !s.is_empty())
                {
                    // Keep the gradient mode, replacing its authored colors with
                    // the site's primary and secondary colors.
                    *value = Value::String(format!(
                        "linear-gradient(135deg, {} 0%, {} 100%)",
                        palette_color(colors, "primary"),
                        palette_color(colors, "secondary")
                    ));
                } else if let Some(html) = value.as_str().filter(|s| s.contains('<')) {
                    // Only inspect HTML-bearing content fields. URLs, scripts,
                    // identifiers and arbitrary unknown string fields stay intact.
                    if matches!(
                        key.as_str(),
                        "content"
                            | "answer"
                            | "description"
                            | "text"
                            | "title"
                            | "subtitle"
                            | "heading"
                            | "body"
                    ) {
                        *value = Value::String(recolor_rich_text(html, colors));
                    }
                } else if value.is_object() || value.is_array() {
                    apply_object(
                        value,
                        colors,
                        plugin,
                        &format!("{path}_{key}"),
                        field_schema,
                    );
                }
            }
        }
        _ => {}
    }
}

pub(crate) fn apply_layout(layout: &mut Value, colors: &Value) {
    fn walk(node: &mut Value, colors: &Value) {
        if let Some(plugin) = node
            .get("plugin")
            .and_then(Value::as_str)
            .map(str::to_string)
        {
            if let Some(data) = node.get_mut("data") {
                apply_component(data, colors, &plugin);
            }
        }
        for key in ["flex", "flexProps", "style"] {
            if let Some(props) = node.get_mut(key) {
                apply_object(props, colors, "container", "", None);
                if let Some(properties) = props.as_object_mut() {
                    for (name, value) in properties {
                        if let Some(css) = value.as_str().filter(|s| !s.is_empty()) {
                            if matches!(name.as_str(), "background" | "background-color") {
                                if !css.to_ascii_lowercase().contains("url(") {
                                    *value = Value::String(
                                        palette_color(colors, "background").to_string(),
                                    );
                                }
                            } else if matches!(
                                name.as_str(),
                                "border"
                                    | "border-top"
                                    | "border-right"
                                    | "border-bottom"
                                    | "border-left"
                            ) {
                                let tokens: Vec<_> = css.split_whitespace().take(2).collect();
                                if tokens.len() == 2 {
                                    *value = Value::String(format!(
                                        "{} {} {}",
                                        tokens[0],
                                        tokens[1],
                                        palette_color(colors, "border")
                                    ));
                                }
                            }
                        }
                    }
                }
            }
        }
        if let Some(children) = node.get_mut("children").and_then(Value::as_array_mut) {
            for child in children {
                walk(child, colors);
            }
        }
    }
    if let Some(root) = layout.get_mut("root") {
        walk(root, colors);
    }
    // Legacy page-local site elements can occur at either of these locations.
    fn elements(value: &mut Value, colors: &Value) {
        if let Some(object) = value.as_object_mut() {
            for (key, data) in object {
                match key.as_str() {
                    "navigation" | "navbar" | "nav-bar" => apply_component(data, colors, "nav-bar"),
                    "footer" => apply_component(data, colors, "footer"),
                    _ => elements(data, colors),
                }
            }
        }
    }
    if let Some(value) = layout.get_mut("site_elements") {
        elements(value, colors);
    }
    if let Some(value) = layout.get_mut("localization") {
        elements(value, colors);
    }
}

fn recolor_rich_text(html: &str, colors: &Value) -> String {
    let mut output = html.to_string();
    for tag in crate::html_tags::start_tags(html).into_iter().rev() {
        for attribute in tag.attributes.iter().rev() {
            if attribute.name.eq_ignore_ascii_case("style") {
                let mut changed = false;
                let declarations: Vec<_> = attribute
                    .value
                    .split(';')
                    .map(|declaration| {
                        let Some((property, value)) = declaration.split_once(':') else {
                            return declaration.to_string();
                        };
                        let role = match property.trim().to_ascii_lowercase().as_str() {
                            "color" | "-webkit-text-fill-color" => "text",
                            "background" | "background-color"
                                if !value.to_ascii_lowercase().contains("url(") =>
                            {
                                "background"
                            }
                            "border-color" => "border",
                            _ => return declaration.to_string(),
                        };
                        changed = true;
                        format!("{}: {}", property, palette_color(colors, role))
                    })
                    .collect();
                if changed {
                    output.replace_range(
                        attribute.range.clone(),
                        &format!(
                            "style=\"{}\"",
                            cms_plugin_utils::escape_attr(&declarations.join(";"))
                        ),
                    );
                }
            } else if attribute.name.eq_ignore_ascii_case("color") {
                output.replace_range(
                    attribute.range.clone(),
                    &format!(
                        "color=\"{}\"",
                        cms_plugin_utils::escape_attr(palette_color(colors, "text"))
                    ),
                );
            }
        }
    }
    output
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn colors() -> Value {
        json!({"primary":"#123456", "secondary":"#654321", "background":"#fafafa", "surface":"#eeeeee", "text":"#112233", "text_muted":"#445566", "border":"#cccccc", "accent":"#aabbcc"})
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
        let mut nav = json!({"logo_text":"Keep me", "menu_items":[{"label":"Home", "url":"/", "color":"red"}]});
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
            let html =
                format!("<p style='{background};color:red;font-weight:700'>Authored text</p>");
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
}
