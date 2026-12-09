#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{
    ClassBuilder, StyleBuilder, escape_attr, escape_html, scope_scroll_animation_css,
    scroll_animation_script, spacing_to_css,
};
use serde::Deserialize;

struct Component;

#[derive(Deserialize, Default)]
#[serde(default)]
struct LayoutElement {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    children: Vec<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct HeroData {
    // Content
    eyebrow: String,
    title: String,
    subtitle: String,
    description: String,
    image_enabled: bool,
    image_url: String,
    image_alt: String,
    image_size: String,
    image_scale: Option<u32>,
    image_focus_x: Option<f64>,
    image_focus_y: Option<f64>,
    icon: String,
    icon_size: String,
    icon_color: String,

    // Primary CTA button
    primary_button_text: String,
    primary_button_url: String,
    primary_button_new_tab: bool,
    primary_button_style: String, // "solid", "outline", "ghost"
    primary_button_size: String,
    primary_button_font_family: String,
    primary_button_text_decoration: Vec<String>,
    primary_button_bold: Option<bool>,
    primary_button_italic: Option<bool>,
    primary_button_underline: Option<bool>,
    primary_button_text_color: String,
    primary_button_background_color: String,
    primary_button_border_color: String,
    primary_button_border_width: Option<u8>,
    primary_button_border_radius: String,

    // Secondary CTA button
    secondary_button_text: String,
    secondary_button_url: String,
    secondary_button_new_tab: bool,
    secondary_button_style: String,
    secondary_button_size: String,
    secondary_button_font_family: String,
    secondary_button_text_decoration: Vec<String>,
    secondary_button_bold: Option<bool>,
    secondary_button_italic: Option<bool>,
    secondary_button_underline: Option<bool>,
    secondary_button_text_color: String,
    secondary_button_background_color: String,
    secondary_button_border_color: String,
    secondary_button_border_width: Option<u8>,
    secondary_button_border_radius: String,

    // Background
    background_type: String, // "color", "image", "gradient"
    background_color: String,
    background_image: String,
    background_focus_x: Option<f64>,
    background_focus_y: Option<f64>,
    background_gradient: String,
    background_position: String, // "center", "top", "bottom", "left", "right"
    background_size: String,     // "cover", "contain", "auto"

    // Overlay
    overlay_enabled: bool,
    overlay_color: String,
    overlay_opacity: f64, // 0.0 - 1.0

    // Layout
    height: String,         // "auto", "screen", "half", custom like "500px"
    content_width: String,  // "narrow", "medium", "wide", "full"
    content_align: String,  // "left", "center", "right"
    vertical_align: String, // "top", "center", "bottom"

    // Spacing
    padding_top: String,
    padding_bottom: String,
    padding_horizontal: String,
    element_order: Vec<String>,
    layout_elements: Vec<LayoutElement>,

    // Typography
    eyebrow_size: String,
    eyebrow_font_family: String,
    eyebrow_text_decoration: Vec<String>,
    eyebrow_bold: Option<bool>,
    eyebrow_italic: Option<bool>,
    eyebrow_underline: Option<bool>,
    eyebrow_color: String,
    title_size: String, // "sm", "md", "lg", "xl", "2xl", "3xl", "4xl"
    title_font_family: String,
    title_text_decoration: Vec<String>,
    title_bold: Option<bool>,
    title_italic: Option<bool>,
    title_underline: Option<bool>,
    title_color: String,
    subtitle_size: String,
    subtitle_font_family: String,
    subtitle_text_decoration: Vec<String>,
    subtitle_bold: Option<bool>,
    subtitle_italic: Option<bool>,
    subtitle_underline: Option<bool>,
    subtitle_color: String,
    description_size: String,
    description_font_family: String,
    description_text_decoration: Vec<String>,
    description_bold: Option<bool>,
    description_italic: Option<bool>,
    description_underline: Option<bool>,
    description_color: String,
    text_color: String,

    // Effects
    parallax: bool,
    animate: bool,
    animation_style: String,
    custom_animation_css: String,
    decoration: String, // "none", "dots", "lines", "circles", "gradient-orbs"

    // Extra CSS class
    custom_class: String,
}

fn size_to_css(size: &str, fallback: &str) -> String {
    if size.ends_with("px") && size[..size.len() - 2].parse::<f32>().is_ok() {
        return size.to_string();
    }

    match size {
        "sm" => "0.9375rem".to_string(),
        "md" => "1.0625rem".to_string(),
        "lg" => "1.25rem".to_string(),
        "xl" => "1.5rem".to_string(),
        "2xl" => "2rem".to_string(),
        "3xl" => "2.75rem".to_string(),
        "4xl" => "3.5rem".to_string(),
        _ => match fallback {
            "heading" => "2.5rem",
            "tagline" => "1.25rem",
            "button" => "1rem",
            "eyebrow" => "0.875rem",
            _ => "1.0625rem",
        }
        .to_string(),
    }
}

fn font_family_to_css(font: &str) -> &str {
    match font {
        "heading" => "var(--theme-font-heading)",
        "mono" => "var(--theme-font-mono)",
        "body" => "var(--theme-font-body)",
        "inherit" | "" => "",
        "system" => "system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif",
        value => value,
    }
}

fn image_size_to_css(size: &str) -> &'static str {
    match size {
        "sm" => "180px",
        "md" => "320px",
        "lg" => "480px",
        "xl" => "640px",
        "full" => "100%",
        _ => "320px",
    }
}

struct ButtonAppearance<'a> {
    background_color: &'a str,
    border_color: &'a str,
    border_width: Option<u8>,
    border_radius: &'a str,
}

fn text_style_attr(
    size: &str,
    size_fallback: &str,
    font_family: &str,
    text_decoration: &[String],
    legacy_bold: Option<bool>,
    legacy_italic: Option<bool>,
    legacy_underline: Option<bool>,
    color: &str,
    button: Option<ButtonAppearance<'_>>,
) -> String {
    let mut style = StyleBuilder::new().prop("font-size", &size_to_css(size, size_fallback));

    let font_value = font_family_to_css(font_family);
    if !font_value.is_empty() {
        style = style.prop("font-family", font_value);
    }

    let has_decoration = |value: &str| text_decoration.iter().any(|item| item == value);
    let uses_new_decoration = !text_decoration.is_empty();

    if has_decoration("underline") || (!uses_new_decoration && legacy_underline.unwrap_or(false)) {
        style = style.prop("text-decoration", "underline");
    }
    if has_decoration("bold") || (!uses_new_decoration && legacy_bold.unwrap_or(false)) {
        style = style.prop("font-weight", "700");
    }
    if has_decoration("italic") || (!uses_new_decoration && legacy_italic.unwrap_or(false)) {
        style = style.prop("font-style", "italic");
    }

    if !color.is_empty() {
        style = style.prop("color", color);
    }

    if let Some(button) = button {
        if !button.background_color.is_empty() {
            style = style.prop("background", button.background_color);
        }
        if !button.border_color.is_empty() {
            style = style.prop("border-color", button.border_color);
        }
        if let Some(width) = button.border_width {
            style = style.var("--hero-button-border-width", &format!("{}px", width.min(8)));
        }
        let radius = match button.border_radius {
            "none" => Some("0"),
            "sm" => Some("4px"),
            "md" => Some("8px"),
            "lg" => Some("12px"),
            "xl" => Some("16px"),
            "full" => Some("9999px"),
            _ => None,
        };
        if let Some(radius) = radius {
            style = style.var("--hero-button-border-radius", radius);
        }
    }

    style.build_attr()
}

fn default_element_order(hero: &HeroData) -> Vec<String> {
    let mut order = Vec::new();
    if hero.image_enabled || !hero.image_url.trim().is_empty() {
        order.push("image".to_string());
    }
    if !hero.icon.trim().is_empty() {
        order.push("icon".to_string());
    }
    if !hero.eyebrow.trim().is_empty() {
        order.push("eyebrow".to_string());
    }
    if !hero.subtitle.trim().is_empty() {
        order.push("tagline".to_string());
    }
    if !hero.title.trim().is_empty() {
        order.push("heading".to_string());
    }
    if !hero.description.trim().is_empty() {
        order.push("text".to_string());
    }
    if !hero.primary_button_text.trim().is_empty() {
        order.push("button:primary".to_string());
    }
    if !hero.secondary_button_text.trim().is_empty() {
        order.push("button:secondary".to_string());
    }
    for element in &hero.layout_elements {
        order.push(format!("layout:{}", element.id));
    }
    order
}

fn render_layout_element(element: &LayoutElement, content: &str) -> String {
    let kind = match element.kind.as_str() {
        "row" => "row",
        "column" => "column",
        _ => "separator",
    };
    let role = if kind == "separator" {
        r#" role="separator""#
    } else {
        ""
    };
    format!(
        r#"<div class="plugin-layout-element plugin-layout-element--{}" data-hero-element-key="layout:{}"{}>{}</div>"#,
        kind,
        escape_attr(&element.id),
        role,
        content
    )
}

fn normalized_element_order(hero: &HeroData) -> Vec<String> {
    let visible = default_element_order(hero);
    let grouped: Vec<&String> = hero
        .layout_elements
        .iter()
        .flat_map(|element| element.children.iter())
        .collect();
    let mut normalized = Vec::new();

    for key in &hero.element_order {
        if visible.contains(key) && !grouped.contains(&key) && !normalized.contains(key) {
            normalized.push(key.clone());
        }
    }

    for key in visible {
        if !grouped.contains(&&key) && !normalized.contains(&key) {
            normalized.push(key);
        }
    }

    normalized
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let hero: HeroData = match serde_json::from_str(&data) {
            Ok(h) => h,
            Err(_) => HeroData::default(),
        };
        let custom_animation = if hero.animate {
            scope_scroll_animation_css(&hero.custom_animation_css, ".hero")
        } else {
            None
        };
        let has_custom_animation = custom_animation.is_some();
        let animation_style = match hero.animation_style.as_str() {
            "fade-in" | "scale" | "slide-left" | "slide-right" => hero.animation_style.as_str(),
            _ => "fade-up",
        };

        // ── Classes ──────────────────────────────────────────────────────
        // Only structural/state classes — not one-value-to-one-class mappings.
        let classes = ClassBuilder::new("hero")
            // Height (structural — affects layout)
            .add_if(hero.height == "screen", "hero--height-screen")
            .add_if(hero.height == "half", "hero--height-half")
            // Content width (structural — affects layout)
            .add_if(hero.content_width == "narrow", "hero--width-narrow")
            .add_if(hero.content_width == "medium", "hero--width-medium")
            .add_if(hero.content_width == "wide", "hero--width-wide")
            .add_if(hero.content_width == "full", "hero--width-full")
            // Content alignment (structural — affects child layout)
            .add_if(hero.content_align == "left", "hero--align-left")
            .add_if(hero.content_align == "center", "hero--align-center")
            .add_if(hero.content_align == "right", "hero--align-right")
            // Vertical alignment (structural — affects layout)
            .add_if(hero.vertical_align == "top", "hero--valign-top")
            .add_if(hero.vertical_align == "center", "hero--valign-center")
            .add_if(hero.vertical_align == "bottom", "hero--valign-bottom")
            // Background type (structural — affects rendering)
            .add_if(hero.background_type == "image", "hero--bg-image")
            .add_if(hero.background_type == "gradient", "hero--bg-gradient")
            .add_if(hero.background_type == "color", "hero--bg-color")
            // Effects (structural — affects behavior)
            .add_if(hero.parallax, "hero--parallax")
            .add_if(hero.animate, "hero--animate")
            .add_if(has_custom_animation, "hero--anim-custom")
            .add_if(
                hero.animate && !has_custom_animation && animation_style == "fade-up",
                "hero--anim-fade-up",
            )
            .add_if(
                hero.animate && !has_custom_animation && animation_style == "fade-in",
                "hero--anim-fade-in",
            )
            .add_if(
                hero.animate && !has_custom_animation && animation_style == "scale",
                "hero--anim-scale",
            )
            .add_if(
                hero.animate && !has_custom_animation && animation_style == "slide-left",
                "hero--anim-slide-left",
            )
            .add_if(
                hero.animate && !has_custom_animation && animation_style == "slide-right",
                "hero--anim-slide-right",
            )
            // Decoration (structural — needs pseudo-elements or multi-property rules)
            .add_if(hero.decoration == "dots", "hero--deco-dots")
            .add_if(hero.decoration == "lines", "hero--deco-lines")
            .add_if(hero.decoration == "circles", "hero--deco-circles")
            .add_if(hero.decoration == "gradient-orbs", "hero--deco-orbs")
            // Custom class
            .add_if(
                !hero.custom_class.is_empty(),
                &escape_attr(&hero.custom_class),
            )
            .build();

        // ── Styles (CSS custom properties) ───────────────────────────────
        // Value-based properties are set as CSS vars. The theme CSS reads them
        // via var(--hero-*, fallback). Adding a new value requires ZERO changes
        // to CSS — only Rust.
        let mut style = StyleBuilder::new();

        // Height — only set if user picked a custom value (otherwise class default kicks in)
        if !hero.height.is_empty() && !["screen", "half", "auto"].contains(&hero.height.as_str()) {
            style = style.var("--hero-height", &hero.height);
        }

        // Background color
        if hero.background_type == "color" && !hero.background_color.is_empty() {
            style = style.var("--hero-bg-color", &hero.background_color);
        }

        // Background image
        if hero.background_type == "image" && !hero.background_image.is_empty() {
            style = style.var(
                "--hero-bg-image",
                &format!("url('{}')", escape_attr(&hero.background_image)),
            );
            if !hero.background_position.is_empty() {
                style = style.var("--hero-bg-position", &hero.background_position);
            }
            if hero.background_focus_x.is_some() || hero.background_focus_y.is_some() {
                style = style.var("--hero-bg-position", &format!("{}% {}%",
                    hero.background_focus_x.unwrap_or(50.0).clamp(0.0, 100.0),
                    hero.background_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)));
            }
            let bg_size = if hero.background_size.is_empty() {
                "cover"
            } else {
                &hero.background_size
            };
            style = style.var("--hero-bg-size", bg_size);
        }

        // Background gradient
        if hero.background_type == "gradient" && !hero.background_gradient.is_empty() {
            style = style.raw(&format!(
                "background: {}",
                escape_attr(&hero.background_gradient)
            ));
        }

        // Padding
        if !hero.padding_top.is_empty() {
            style = style.var("--hero-pt", &spacing_to_css(&hero.padding_top));
        }
        if !hero.padding_bottom.is_empty() {
            style = style.var("--hero-pb", &spacing_to_css(&hero.padding_bottom));
        }
        if !hero.padding_horizontal.is_empty() {
            let padding_h = spacing_to_css(&hero.padding_horizontal);
            style = style.var("--hero-px", &padding_h);
        }

        // Text color
        if !hero.text_color.is_empty() {
            style = style.var("--hero-color", &hero.text_color);
            // Also set directly as CSS property for shadow DOM compatibility
            style = style.prop("color", &hero.text_color);
        }

        let style_attr = style.build_attr();

        // Build overlay
        let overlay_html = if hero.overlay_enabled {
            let opacity = if hero.overlay_opacity > 0.0 {
                hero.overlay_opacity
            } else {
                0.5
            };
            let mut overlay_style = StyleBuilder::new();
            if !hero.overlay_color.is_empty() {
                overlay_style = overlay_style.var("--hero-overlay-color", &hero.overlay_color);
            } else {
                overlay_style = overlay_style.var("--hero-overlay-color", "rgba(0, 0, 0, 1)");
            }
            overlay_style = overlay_style.var("--hero-overlay-opacity", &opacity.to_string());
            let overlay_style_attr = overlay_style.build_attr();
            format!(r#"<div class="hero__overlay"{}></div>"#, overlay_style_attr)
        } else {
            String::new()
        };

        let image_html = if hero.image_enabled || !hero.image_url.is_empty() {
            let image_style_attr = StyleBuilder::new()
                .prop("max-width", image_size_to_css(&hero.image_size))
                .var(
                    "--hero-image-scale",
                    &(hero.image_scale.unwrap_or(100).clamp(100, 400) as f64 / 100.0).to_string(),
                )
                .var(
                    "--hero-image-position-x",
                    &format!("{}%", hero.image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)),
                )
                .var(
                    "--hero-image-position-y",
                    &format!("{}%", hero.image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)),
                )
                .build_attr();
            if hero.image_url.trim().is_empty() {
                format!(
                    r#"<div class="hero__image-placeholder" data-hero-element-key="image"{}><span class="hero__image-placeholder-icon" aria-hidden="true">▧</span></div>"#,
                    image_style_attr
                )
            } else {
                format!(
                    r#"<div class="hero__image-wrap" data-hero-element-key="image"{}><img class="hero__image" src="{}" alt="{}" loading="lazy" /></div>"#,
                    image_style_attr,
                    escape_attr(&hero.image_url),
                    escape_attr(&hero.image_alt)
                )
            }
        } else {
            String::new()
        };

        let icon_html = if !hero.icon.is_empty() {
            let mut icon_style =
                StyleBuilder::new().prop("font-size", &size_to_css(&hero.icon_size, "icon"));
            if !hero.icon_color.is_empty() {
                icon_style = icon_style.prop("color", &hero.icon_color);
            }
            let icon_style_attr = icon_style.build_attr();
            format!(
                r#"<div class="hero__icon" data-hero-element-key="icon"{}>{}</div>"#,
                icon_style_attr,
                escape_html(&hero.icon)
            )
        } else {
            String::new()
        };

        // Build text elements
        let eyebrow_html = if !hero.eyebrow.is_empty() {
            let eyebrow_style_attr = text_style_attr(
                &hero.eyebrow_size,
                "eyebrow",
                &hero.eyebrow_font_family,
                &hero.eyebrow_text_decoration,
                hero.eyebrow_bold,
                hero.eyebrow_italic,
                hero.eyebrow_underline,
                &hero.eyebrow_color,
                None,
            );
            format!(
                r#"<p class="hero__eyebrow" data-hero-element-key="eyebrow"{}>{}</p>"#,
                eyebrow_style_attr,
                escape_html(&hero.eyebrow)
            )
        } else {
            String::new()
        };

        let title_html = if !hero.title.is_empty() {
            let title_style_attr = text_style_attr(
                &hero.title_size,
                "heading",
                &hero.title_font_family,
                &hero.title_text_decoration,
                hero.title_bold,
                hero.title_italic,
                hero.title_underline,
                &hero.title_color,
                None,
            );
            format!(
                r#"<h1 class="hero__title" data-hero-element-key="heading"{}>{}</h1>"#,
                title_style_attr,
                escape_html(&hero.title)
            )
        } else {
            String::new()
        };

        // Build subtitle
        let subtitle_html = if !hero.subtitle.is_empty() {
            let subtitle_style_attr = text_style_attr(
                &hero.subtitle_size,
                "tagline",
                &hero.subtitle_font_family,
                &hero.subtitle_text_decoration,
                hero.subtitle_bold,
                hero.subtitle_italic,
                hero.subtitle_underline,
                &hero.subtitle_color,
                None,
            );
            format!(
                r#"<p class="hero__subtitle" data-hero-element-key="tagline"{}>{}</p>"#,
                subtitle_style_attr,
                escape_html(&hero.subtitle)
            )
        } else {
            String::new()
        };

        // Build description
        let description_html = if !hero.description.is_empty() {
            let description_style_attr = text_style_attr(
                &hero.description_size,
                "body",
                &hero.description_font_family,
                &hero.description_text_decoration,
                hero.description_bold,
                hero.description_italic,
                hero.description_underline,
                &hero.description_color,
                None,
            );
            format!(
                r#"<p class="hero__description" data-hero-element-key="text"{}>{}</p>"#,
                description_style_attr,
                escape_html(&hero.description)
            )
        } else {
            String::new()
        };

        let primary_button_html = if !hero.primary_button_text.is_empty() {
            let style_class = match hero.primary_button_style.as_str() {
                "outline" => "hero__button--outline",
                "ghost" => "hero__button--ghost",
                _ => "hero__button--solid",
            };
            let href = if hero.primary_button_url.is_empty() {
                "#"
            } else {
                &hero.primary_button_url
            };
            let button_style_attr = text_style_attr(
                &hero.primary_button_size,
                "button",
                &hero.primary_button_font_family,
                &hero.primary_button_text_decoration,
                hero.primary_button_bold,
                hero.primary_button_italic,
                hero.primary_button_underline,
                &hero.primary_button_text_color,
                Some(ButtonAppearance {
                    background_color: &hero.primary_button_background_color,
                    border_color: &hero.primary_button_border_color,
                    border_width: hero.primary_button_border_width,
                    border_radius: &hero.primary_button_border_radius,
                }),
            );
            format!(
                r#"<a href="{}"{} class="hero__button hero__button--primary {}" data-hero-element-key="button:primary"{}>{}</a>"#,
                escape_attr(href),
                if hero.primary_button_new_tab && !hero.primary_button_url.is_empty() {
                    " target=\"_blank\" rel=\"noopener noreferrer\""
                } else {
                    ""
                },
                style_class,
                button_style_attr,
                escape_html(&hero.primary_button_text)
            )
        } else {
            String::new()
        };

        let secondary_button_html = if !hero.secondary_button_text.is_empty() {
            let style_class = match hero.secondary_button_style.as_str() {
                "solid" => "hero__button--solid",
                "ghost" => "hero__button--ghost",
                _ => "hero__button--outline",
            };
            let href = if hero.secondary_button_url.is_empty() {
                "#"
            } else {
                &hero.secondary_button_url
            };
            let button_style_attr = text_style_attr(
                &hero.secondary_button_size,
                "button",
                &hero.secondary_button_font_family,
                &hero.secondary_button_text_decoration,
                hero.secondary_button_bold,
                hero.secondary_button_italic,
                hero.secondary_button_underline,
                &hero.secondary_button_text_color,
                Some(ButtonAppearance {
                    background_color: &hero.secondary_button_background_color,
                    border_color: &hero.secondary_button_border_color,
                    border_width: hero.secondary_button_border_width,
                    border_radius: &hero.secondary_button_border_radius,
                }),
            );
            format!(
                r#"<a href="{}"{} class="hero__button hero__button--secondary {}" data-hero-element-key="button:secondary"{}>{}</a>"#,
                escape_attr(href),
                if hero.secondary_button_new_tab && !hero.secondary_button_url.is_empty() {
                    " target=\"_blank\" rel=\"noopener noreferrer\""
                } else {
                    ""
                },
                style_class,
                button_style_attr,
                escape_html(&hero.secondary_button_text)
            )
        } else {
            String::new()
        };

        let render_native_element = |key: &str| match key {
            "image" => Some(image_html.clone()),
            "icon" => Some(icon_html.clone()),
            "eyebrow" => Some(eyebrow_html.clone()),
            "tagline" => Some(subtitle_html.clone()),
            "heading" => Some(title_html.clone()),
            "text" => Some(description_html.clone()),
            "button:primary" => Some(primary_button_html.clone()),
            "button:secondary" => Some(secondary_button_html.clone()),
            _ => None,
        };
        let ordered_elements: Vec<String> = normalized_element_order(&hero)
            .iter()
            .filter_map(|key| {
                if let Some(element) = hero
                    .layout_elements
                    .iter()
                    .find(|element| key == &format!("layout:{}", element.id))
                {
                    let children = element
                        .children
                        .iter()
                        .filter_map(|child_key| render_native_element(child_key))
                        .filter(|html| !html.is_empty())
                        .collect::<String>();
                    Some(render_layout_element(element, &children))
                } else {
                    render_native_element(key)
                }
            })
            .filter(|html| !html.is_empty())
            .collect();

        // Decoration elements
        let decoration_html = if !hero.decoration.is_empty() && hero.decoration != "none" {
            r#"<div class="hero__decoration" aria-hidden="true"></div>"#
        } else {
            ""
        };
        let animation_attrs = if hero.animate {
            match custom_animation.as_ref() {
                Some(custom) => format!(
                    r#" data-scroll-animate data-scroll-animation="{}""#,
                    custom.scope
                ),
                None => " data-scroll-animate".to_string(),
            }
        } else {
            String::new()
        };
        let custom_animation_style = custom_animation
            .as_ref()
            .map(|custom| format!(r#"<style type="text/css">{}</style>"#, custom.css))
            .unwrap_or_default();
        let animation_script = if hero.animate {
            scroll_animation_script()
        } else {
            ""
        };

        // Assemble final HTML
        format!(
            r#"<section class="{}"{}{}>{}{}<div class="hero__container"><div class="hero__content">{}</div></div></section>{}{}"#,
            classes,
            style_attr,
            animation_attrs,
            overlay_html,
            decoration_html,
            ordered_elements.join(""),
            custom_animation_style,
            animation_script
        )
    }
}
bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod button_appearance_tests {
    use super::*;

    #[test]
    fn hero_buttons_render_custom_borders_and_new_tab() {
        let html = Component::render(
            r##"{"primary_button_text":"Start","primary_button_url":"/start","primary_button_new_tab":true,"primary_button_background_color":"#112233","primary_button_border_color":"#aabbcc","primary_button_border_width":4,"primary_button_border_radius":"full","secondary_button_text":"More","secondary_button_url":"/more","secondary_button_border_radius":"none"}"##.to_string(),
            String::new(),
        );
        assert!(html.contains("target=\"_blank\" rel=\"noopener noreferrer\""));
        assert!(html.contains("background: #112233"));
        assert!(html.contains("border-color: #aabbcc"));
        assert!(html.contains("--hero-button-border-width: 4px"));
        assert!(html.contains("--hero-button-border-radius: 9999px"));
        assert!(html.contains("--hero-button-border-radius: 0"));
    }
}

#[cfg(test)]
mod image_geometry_tests {
    use super::*;

    #[test]
    fn image_geometry_clamps_and_preserves_fractional_focus() {
        let html = Component::render(
            r#"{"image_url":"/photo.png","image_scale":900,"image_focus_x":-20,"image_focus_y":72.25}"#.to_string(),
            String::new(),
        );
        assert!(html.contains("hero__image-wrap"));
        assert!(html.contains("--hero-image-scale: 4"));
        assert!(html.contains("--hero-image-position-x: 0%"));
        assert!(html.contains("--hero-image-position-y: 72.25%"));
    }

    #[test]
    fn existing_images_keep_default_geometry() {
        let html = Component::render(
            r#"{"image_url":"/photo.png"}"#.to_string(),
            String::new(),
        );
        assert!(html.contains("--hero-image-scale: 1"));
        assert!(html.contains("--hero-image-position-x: 50%"));
        assert!(html.contains("--hero-image-position-y: 50%"));
    }
}

#[cfg(test)]
mod background_position_tests {
    use super::*;
    #[test]
    fn background_position_is_clamped_and_preserves_fractional_focus() {
        let html = Component::render(r#"{"background_type":"image","background_image":"/test.png","background_focus_x":-5,"background_focus_y":75.25}"#.into(), "{}".into());
        assert!(html.contains("--hero-bg-position: 0% 75.25%"));
    }
}

#[cfg(test)]
mod scroll_animation_tests {
    use super::*;

    #[test]
    fn custom_scroll_animation_is_scoped_and_replaces_the_preset_class() {
        let html = Component::render(
            r#"{"animate":true,"animation_style":"slide-left","custom_animation_css":"& .hero__content { opacity: 0; } &.is-scroll-visible .hero__content { opacity: 1; }"}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("hero--anim-custom"));
        assert!(!html.contains("hero--anim-slide-left"));
        assert!(html.contains("data-scroll-animate"));
        assert!(html.contains(".hero[data-scroll-animation=\""));
        assert!(html.contains(".is-scroll-visible .hero__content"));
    }
}
