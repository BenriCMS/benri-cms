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

fn accepts_color(schema: Option<&Value>, key: &str) -> bool {
    // Names such as CTA's `text_color` can represent a mode enum rather than
    // a CSS color. Keep those authoring contracts intact.
    schema
        .and_then(|schema| schema.get("properties"))
        .and_then(|properties| properties.get(key))
        .is_none_or(|field| field.get("enum").is_none())
}

fn palette_gradient(colors: &Value) -> String {
    format!(
        "linear-gradient(135deg, {} 0%, {} 100%)",
        palette_color(colors, "primary"),
        palette_color(colors, "secondary")
    )
}

fn has_gradient(value: &str) -> bool {
    value.to_ascii_lowercase().contains("-gradient(")
}

fn has_background_image(value: &str) -> bool {
    value.to_ascii_lowercase().contains("url(")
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
    if plugin == "cookie-consent" {
        // Consent's API/editor contract accepts opaque #RRGGBB only. Its overlay
        // opacity is saved separately, so alpha in a site color is discarded.
        if let Some(object) = data.as_object_mut() {
            let roles: Vec<_> = object
                .keys()
                .filter(|key| color_key(key))
                .map(|key| (key.clone(), role(key, "", plugin, object)))
                .collect();
            for (key, role) in roles {
                let normalized = object
                    .get(&key)
                    .and_then(Value::as_str)
                    .and_then(opaque_hex)
                    .unwrap_or_else(|| palette_color(&Value::Null, role).to_string());
                object.insert(key, Value::String(normalized));
            }
        }
    }
}

/// Convert common CSS color forms without broadening the consent API contract.
/// Context-dependent expressions cannot be resolved during a database update;
/// callers use a valid role default for those expressions.
fn opaque_hex(color: &str) -> Option<String> {
    let color = color.trim().to_ascii_lowercase();
    if let Some(hex) = color.strip_prefix('#') {
        if !hex.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return None;
        }
        return match hex.len() {
            3 | 4 => Some(format!(
                "#{}",
                hex.chars()
                    .take(3)
                    .flat_map(|ch| [ch, ch])
                    .collect::<String>()
            )),
            6 | 8 => Some(format!("#{}", &hex[..6])),
            _ => None,
        };
    }
    let named = match color.as_str() {
        "black" => "#000000",
        "silver" => "#c0c0c0",
        "gray" | "grey" => "#808080",
        "white" => "#ffffff",
        "maroon" => "#800000",
        "red" => "#ff0000",
        "purple" => "#800080",
        "fuchsia" | "magenta" => "#ff00ff",
        "green" => "#008000",
        "lime" => "#00ff00",
        "olive" => "#808000",
        "yellow" => "#ffff00",
        "navy" => "#000080",
        "blue" => "#0000ff",
        "teal" => "#008080",
        "aqua" | "cyan" => "#00ffff",
        "orange" => "#ffa500",
        "pink" => "#ffc0cb",
        "rebeccapurple" => "#663399",
        _ => "",
    };
    if !named.is_empty() {
        return Some(named.to_string());
    }
    let (function, arguments) = color.split_once('(')?;
    let arguments = arguments.strip_suffix(')')?;
    let parts: Vec<_> = arguments
        .split(|ch: char| ch == ',' || ch == '/' || ch.is_ascii_whitespace())
        .filter(|part| !part.is_empty())
        .collect();
    if parts.len() < 3 {
        return None;
    }
    fn number(value: &str) -> Option<f64> {
        value.parse::<f64>().ok().filter(|value| value.is_finite())
    }
    fn percent(value: &str) -> Option<f64> {
        number(value.strip_suffix('%')?).map(|value| (value / 100.0).clamp(0.0, 1.0))
    }
    fn byte(value: f64) -> u8 {
        (value.clamp(0.0, 1.0) * 255.0).round() as u8
    }
    let channels = match function {
        "rgb" | "rgba" => {
            let component = |value: &str| {
                if value.ends_with('%') {
                    percent(value)
                } else {
                    number(value).map(|value| (value / 255.0).clamp(0.0, 1.0))
                }
            };
            [
                component(parts[0])?,
                component(parts[1])?,
                component(parts[2])?,
            ]
        }
        "hsl" | "hsla" => {
            let hue = parts[0];
            let degrees = if let Some(value) = hue.strip_suffix("turn") {
                number(value)? * 360.0
            } else if let Some(value) = hue.strip_suffix("grad") {
                number(value)? * 0.9
            } else if let Some(value) = hue.strip_suffix("rad") {
                number(value)?.to_degrees()
            } else {
                number(hue.strip_suffix("deg").unwrap_or(hue))?
            };
            let hue = degrees.rem_euclid(360.0) / 60.0;
            let saturation = percent(parts[1])?;
            let lightness = percent(parts[2])?;
            let chroma = (1.0 - (2.0 * lightness - 1.0).abs()) * saturation;
            let secondary = chroma * (1.0 - (hue.rem_euclid(2.0) - 1.0).abs());
            let channels = match hue as u8 {
                0 => [chroma, secondary, 0.0],
                1 => [secondary, chroma, 0.0],
                2 => [0.0, chroma, secondary],
                3 => [0.0, secondary, chroma],
                4 => [secondary, 0.0, chroma],
                _ => [chroma, 0.0, secondary],
            };
            channels.map(|channel| channel + lightness - chroma / 2.0)
        }
        _ => return None,
    };
    Some(format!(
        "#{:02x}{:02x}{:02x}",
        byte(channels[0]),
        byte(channels[1]),
        byte(channels[2])
    ))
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
                .filter(|(k, v)| {
                    color_key(k)
                        && accepts_color(schema, k)
                        && v.as_str().is_some_and(|s| {
                            !s.is_empty()
                                && !(plugin == "container"
                                    && k.to_ascii_lowercase().contains("background")
                                    && (has_gradient(s) || has_background_image(s)))
                        })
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
                    *value = Value::String(palette_gradient(colors));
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
                            | "text_above"
                            | "text_below"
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
                            if matches!(
                                name.as_str(),
                                "background"
                                    | "background-color"
                                    | "backgroundColor"
                                    | "background-image"
                                    | "backgroundImage"
                            ) {
                                if !has_background_image(css) {
                                    if has_gradient(css) {
                                        *value = Value::String(palette_gradient(colors));
                                    } else if !matches!(
                                        name.as_str(),
                                        "background-image" | "backgroundImage"
                                    ) {
                                        *value = Value::String(
                                            palette_color(colors, "background").to_string(),
                                        );
                                    }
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
                            "background" | "background-color" if !value.contains("url(") => {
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
    fn preserves_color_mode_enums_and_recolors_real_color_fields() {
        for mode in ["auto", "light", "dark"] {
            let mut cta = json!({"text_color":mode, "headline_color":"red", "buttons":[{"text_color":"red"}]});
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
                    value.starts_with('#')
                        && value[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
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
