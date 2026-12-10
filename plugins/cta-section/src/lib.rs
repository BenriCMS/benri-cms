#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{adaptive_background, adaptive_surface_text,
    ClassBuilder, StyleBuilder, escape_attr, escape_html, scope_scroll_animation_css,
    scroll_animation_script, size_to_css,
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

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct Button {
    text: String,
    url: String,
    variant: String, // "primary", "secondary", "outline", "ghost", "link"
    style: String,   // "solid", "outline", "ghost", "gradient"
    size: String,    // "sm", "md", "lg", "xl"
    color: String,
    text_color: String,
    border_color: String,
    border_radius: String,
    border_width: Option<f64>,
    shadow: Option<f64>,
    elevation: Option<f64>,
    font_family: String,
    text_decoration: Vec<String>,
    icon: String,
    icon_position: String, // "left", "right"
    icon_left: String,
    icon_right: String,
    new_tab: bool,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct CtaSectionData {
    // Content
    eyebrow: String,
    eyebrow_size: String,
    eyebrow_font_family: String,
    eyebrow_text_decoration: Vec<String>,
    eyebrow_color: String,
    headline: String,
    headline_size: String,
    headline_font_family: String,
    headline_text_decoration: Vec<String>,
    headline_color: String,
    description: String,
    description_size: String,
    description_font_family: String,
    description_text_decoration: Vec<String>,
    description_color: String,
    buttons: Vec<Button>,
    element_order: Vec<String>,
    layout_elements: Vec<LayoutElement>,

    // Layout
    layout: String, // "centered", "split", "floating", "stacked", "minimal"
    split_media_type: String,
    split_image: String,
    split_image_alt: String,
    image_presentation: String,
    split_image_size: f32,
    image_scale: Option<u32>,
    image_focus_x: Option<f64>,
    image_focus_y: Option<f64>,
    split_video_url: String,
    split_video_title: String,
    split_video_title_position: String,
    split_video_title_size: String,
    split_video_title_font_family: String,
    split_video_title_text_decoration: Vec<String>,
    split_video_title_color: String,
    split_video_size: f32,
    split_position: String,

    // Background
    background_type: String, // "none", "color", "gradient", "image"
    background_color: String,
    background_gradient: String,
    background_image: String,
    background_focus_x: Option<f64>,
    background_focus_y: Option<f64>,
    background_overlay: bool,
    background_overlay_opacity: f32,
    background_blur: bool,

    // Style
    text_alignment: String,   // "auto", "left", "center", "right"
    text_color: String,       // "auto", "light", "dark"
    content_width: String,    // "narrow", "medium", "wide", "full"
    padding_vertical: String, // "sm", "md", "lg", "xl", "2xl"
    border_radius: String,    // "none", "sm", "md", "lg", "xl", "full"
    decoration: String, // "none", "dots", "lines", "circles", "gradient-orbs"

    // Badge
    badge_text: String,
    badge_variant: String, // "default", "success", "warning", "info", "danger"
    badge_icon: String,
    badge_icon_position: String,
    badge_icon_left: String,
    badge_icon_right: String,

    // Animation
    animate: bool,
    animation_style: String, // "fade-up", "fade-in", "scale", "slide-left", "slide-right"
    custom_animation_css: String,

    // Extra
    custom_class: String,
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let cta: CtaSectionData = match serde_json::from_str(&data) {
            Ok(c) => c,
            Err(_) => CtaSectionData::default(),
        };
        let active_media = if cta.split_media_type == "image" || cta.split_media_type == "video" {
            cta.split_media_type.as_str()
        } else if !cta.split_image.trim().is_empty() {
            "image"
        } else {
            "video"
        };
        let media_empty = cta.layout == "split"
            && if active_media == "image" {
                cta.split_image.trim().is_empty()
            } else {
                cta.split_video_url.trim().is_empty()
            };
        let custom_animation = if cta.animate {
            scope_scroll_animation_css(&cta.custom_animation_css, ".cta-section")
        } else {
            None
        };
        let has_custom_animation = custom_animation.is_some();
        let animation_style = match cta.animation_style.as_str() {
            "fade-in" | "scale" | "slide-left" | "slide-right" => cta.animation_style.as_str(),
            _ => "fade-up",
        };

        // ── Classes ──────────────────────────────────────────────────────
        // Only structural/state classes — not one-value-to-one-class mappings.
        let classes = ClassBuilder::new("cta-section")
            // Layout (structural — affects layout)
            .add_if(cta.layout == "centered", "cta-section--layout-centered")
            .add_if(cta.layout == "split", "cta-section--layout-split")
            .add_if(media_empty, "cta-section--media-empty")
            .add_if(
                cta.layout == "split" && cta.split_position == "left",
                "cta-section--media-left",
            )
            .add_if(cta.layout == "floating", "cta-section--layout-floating")
            .add_if(cta.layout == "stacked", "cta-section--layout-stacked")
            .add_if(cta.layout == "minimal", "cta-section--layout-minimal")
            // Background type (structural — affects rendering)
            .add_if(cta.background_type == "color", "cta-section--bg-color")
            .add_if(
                cta.background_type == "gradient",
                "cta-section--bg-gradient",
            )
            .add_if(cta.background_type == "image", "cta-section--bg-image")
            .add_if(cta.background_type == "none", "cta-section--bg-none")
            // Background overlay (state)
            .add_if(
                cta.background_type == "image" && cta.background_overlay,
                "cta-section--has-overlay",
            )
            // Background blur (state)
            .add_if(cta.background_blur, "cta-section--bg-blur")
            // Text color (structural — affects rendering)
            .add_if(cta.text_color == "light", "cta-section--text-light")
            .add_if(cta.text_color == "dark", "cta-section--text-dark")
            .add_if(
                cta.text_color == "auto"
                    && (cta.background_type == "gradient" || cta.background_type == "image"),
                "cta-section--text-light",
            )
            .add_if(
                cta.text_color == "auto"
                    && cta.background_type != "gradient"
                    && cta.background_type != "image",
                "cta-section--text-dark",
            )
            // Content alignment (explicit values override layout defaults)
            .add_if(
                cta.text_alignment == "left",
                "cta-section--align-left",
            )
            .add_if(
                cta.text_alignment == "center",
                "cta-section--align-center",
            )
            .add_if(
                cta.text_alignment == "right",
                "cta-section--align-right",
            )
            // Content width (structural — affects layout)
            .add_if(cta.content_width == "narrow", "cta-section--width-narrow")
            .add_if(cta.content_width == "medium", "cta-section--width-medium")
            .add_if(cta.content_width == "wide", "cta-section--width-wide")
            .add_if(cta.content_width == "full", "cta-section--width-full")
            // Decoration (structural — needs pseudo-elements or multi-property rules)
            .add_if(cta.decoration == "dots", "cta-section--deco-dots")
            .add_if(cta.decoration == "lines", "cta-section--deco-lines")
            .add_if(cta.decoration == "circles", "cta-section--deco-circles")
            .add_if(cta.decoration == "gradient-orbs", "cta-section--deco-orbs")
            // Animation (state)
            .add_if(cta.animate, "cta-section--animate")
            .add_if(has_custom_animation, "cta-section--anim-custom")
            .add_if(
                cta.animate && !has_custom_animation && animation_style == "fade-up",
                "cta-section--anim-fade-up",
            )
            .add_if(
                cta.animate && !has_custom_animation && animation_style == "fade-in",
                "cta-section--anim-fade-in",
            )
            .add_if(
                cta.animate && !has_custom_animation && animation_style == "scale",
                "cta-section--anim-scale",
            )
            .add_if(
                cta.animate && !has_custom_animation && animation_style == "slide-left",
                "cta-section--anim-slide-left",
            )
            .add_if(
                cta.animate && !has_custom_animation && animation_style == "slide-right",
                "cta-section--anim-slide-right",
            )
            // Custom class
            .add_if(
                !cta.custom_class.is_empty(),
                &escape_attr(&cta.custom_class),
            )
            .build();

        // ── Styles (CSS custom properties) ───────────────────────────────
        // Value-based properties are set as CSS vars. The theme CSS reads them
        // via var(--cta-*, fallback). Adding a new value requires ZERO changes
        // to CSS — only Rust.
        let mut style = StyleBuilder::new();

        // Background
        match cta.background_type.as_str() {
            "color" if !cta.background_color.is_empty() => {
                style = style.var("--cta-bg-color", &adaptive_background(&cta.background_color));
            }
            "gradient" if !cta.background_gradient.is_empty() => {
                style = style.raw(&format!(
                    "background: {}",
                    escape_attr(&adaptive_background(&cta.background_gradient))
                ));
            }
            "image" if !cta.background_image.is_empty() => {
                style = style.var(
                    "--cta-bg-image",
                    &format!("url('{}')", escape_attr(&cta.background_image)),
                );
            if cta.background_focus_x.is_some() || cta.background_focus_y.is_some() {
                style = style.var("--cta-bg-position", &format!("{}% {}%",
                    cta.background_focus_x.unwrap_or(50.0).clamp(0.0, 100.0),
                    cta.background_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)));
            }
            }
            _ => {}
        }

        // Background overlay opacity
        if cta.background_overlay && cta.background_overlay_opacity > 0.0 {
            style = style.var(
                "--cta-overlay-opacity",
                &cta.background_overlay_opacity.to_string(),
            );
        }

        // Padding vertical
        if !cta.padding_vertical.is_empty() {
            let padding_value = match cta.padding_vertical.as_str() {
                "sm" => "var(--cta-padding-sm)",
                "md" => "var(--cta-padding-md)",
                "lg" => "var(--cta-padding-lg)",
                "xl" => "var(--cta-padding-xl)",
                "2xl" => "var(--cta-padding-2xl)",
                _ => "var(--cta-padding-xl)",
            };
            style = style.var(
                "--cta-padding-vertical",
                padding_value,
            );
        }

        // Border radius
        if !cta.border_radius.is_empty() {
            let radius_value = match cta.border_radius.as_str() {
                "none" => "0",
                "sm" => "8px",
                "md" => "16px",
                "lg" => "24px",
                "xl" => "32px",
                "full" => "9999px",
                _ => "0",
            };
            style = style.var("--cta-radius", radius_value);
        }

        let style_attr = style.build_attr();

        // Build content HTML
        let mut content_entries: Vec<(String, String)> = Vec::new();

        // Badge
        if !cta.badge_text.is_empty()
            || !cta.badge_icon.is_empty()
            || !cta.badge_icon_left.is_empty()
            || !cta.badge_icon_right.is_empty()
        {
            let badge_classes = ClassBuilder::new("cta-section__badge")
                .add_if(
                    cta.badge_variant == "success",
                    "cta-section__badge--success",
                )
                .add_if(
                    cta.badge_variant == "warning",
                    "cta-section__badge--warning",
                )
                .add_if(cta.badge_variant == "info", "cta-section__badge--info")
                .add_if(
                    cta.badge_variant == "danger",
                    "cta-section__badge--danger",
                )
                .add_if(
                    cta.badge_variant == "default",
                    "cta-section__badge--default",
                )
                .build();
            let (left_icon, right_icon) = badge_icon_values(&cta);
            content_entries.push((
                "badge".to_string(),
                format!(
                    r#"<span class="{}" data-cta-section-element-key="badge">{}<span class="cta-section__badge-text">{}</span>{}</span>"#,
                    escape_attr(&badge_classes),
                    render_badge_icon(left_icon, "left"),
                    escape_html(&cta.badge_text),
                    render_badge_icon(right_icon, "right")
                ),
            ));
        }

        // Eyebrow
        if !cta.eyebrow.is_empty() {
            let eyebrow_style_attr = text_style_attr(
                &cta.eyebrow_size,
                "eyebrow",
                &cta.eyebrow_font_family,
                &cta.eyebrow_text_decoration,
                &cta.eyebrow_color,
            );
            content_entries.push(("eyebrow".to_string(), format!(
                r#"<span class="cta-section__eyebrow" data-cta-section-element-key="eyebrow"{}>{}</span>"#,
                eyebrow_style_attr,
                escape_html(&cta.eyebrow)
            )));
        }

        // Headline
        if !cta.headline.is_empty() {
            let headline_style_attr = text_style_attr(
                &cta.headline_size,
                "heading",
                &cta.headline_font_family,
                &cta.headline_text_decoration,
                &cta.headline_color,
            );
            content_entries.push(("headline".to_string(), format!(
                r#"<h2 class="cta-section__headline" data-cta-section-element-key="headline"{}>{}</h2>"#,
                headline_style_attr,
                escape_html(&cta.headline)
            )));
        }

        // Description
        if !cta.description.is_empty() {
            let description_style_attr = text_style_attr(
                &cta.description_size,
                "body",
                &cta.description_font_family,
                &cta.description_text_decoration,
                &cta.description_color,
            );
            content_entries.push(("description".to_string(), format!(
                r#"<p class="cta-section__description" data-cta-section-element-key="description"{}>{}</p>"#,
                description_style_attr,
                escape_html(&cta.description)
                    .replace("\r\n", "<br />")
                    .replace('\r', "<br />")
                    .replace('\n', "<br />")
            )));
        }

        // Buttons
        for (index, btn) in cta.buttons.iter().enumerate() {
            if !btn.text.is_empty() {
                let key = format!("button:{}", index);
                content_entries.push((key.clone(), render_button(btn, &key)));
            }
        }

        if active_media == "image" {
            if let Some(image_html) = render_image(&cta) {
                content_entries.push(("image".to_string(), image_html));
            }
        }

        if active_media == "video" {
            if let Some(video_html) = render_video_media(&cta) {
                content_entries.push(("video".to_string(), video_html));
            }
        }
        if media_empty {
            content_entries.push((
                "split-media-placeholder".to_string(),
                r#"<div class="cta-section__media cta-section__media--empty" data-cta-section-element-key="media" aria-label="Add an image or video"></div>"#
                    .to_string(),
            ));
        }
        for element in &cta.layout_elements {
            let children = element
                .children
                .iter()
                .filter_map(|child_key| {
                    content_entries
                        .iter()
                        .find(|(entry_key, _)| entry_key == child_key)
                        .map(|(_, html)| html.as_str())
                })
                .collect::<String>();
            content_entries.push((
                format!("layout:{}", element.id),
                render_layout_element(element, &children),
            ));
        }

        let element_order = normalize_element_order(&cta, &content_entries);
        let mut container_parts: Vec<String> = Vec::new();
        let mut content_parts: Vec<String> = Vec::new();
        let mut button_group: Vec<String> = Vec::new();
        let flush_content = |container_parts: &mut Vec<String>,
                             content_parts: &mut Vec<String>,
                             button_group: &mut Vec<String>| {
            if !button_group.is_empty() {
                content_parts.push(format!(
                    r#"<div class="cta-section__buttons">{}</div>"#,
                    button_group.join("")
                ));
                button_group.clear();
            }
            if !content_parts.is_empty() {
                container_parts.push(format!(
                    r#"<div class="cta-section__content">{}</div>"#,
                    content_parts.join("")
                ));
                content_parts.clear();
            }
        };

        for key in element_order {
            if let Some((_, html)) = content_entries
                .iter()
                .find(|(entry_key, _)| entry_key == &key)
            {
                if key == "image" || key == "video" || key == "split-media-placeholder" {
                    flush_content(&mut container_parts, &mut content_parts, &mut button_group);
                    container_parts.push(html.clone());
                } else if key.starts_with("button:") {
                    button_group.push(html.clone());
                } else {
                    if !button_group.is_empty() {
                        content_parts.push(format!(
                            r#"<div class="cta-section__buttons">{}</div>"#,
                            button_group.join("")
                        ));
                        button_group.clear();
                    }
                    content_parts.push(html.clone());
                }
            }
        }

        flush_content(&mut container_parts, &mut content_parts, &mut button_group);

        // Decoration elements
        let decoration_html = if !cta.decoration.is_empty() && cta.decoration != "none" {
            r#"<div class="cta-section__decoration" aria-hidden="true"></div>"#
        } else {
            ""
        };

        // Background overlay element (for image background)
        let overlay_html = if cta.background_type == "image" && cta.background_overlay {
            r#"<div class="cta-section__overlay" aria-hidden="true"></div>"#
        } else {
            ""
        };

        // Scroll animation script
        let script_html = if cta.animate {
            scroll_animation_script()
        } else {
            ""
        };
        let animation_attrs = if cta.animate {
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

        // Assemble final HTML
        format!(
            r#"<section class="{}"{} data-animate="{}"{}>{}{}<div class="cta-section__container">{}</div></section>{}{}"#,
            escape_attr(&classes),
            style_attr,
            if cta.animate {
                animation_style
            } else {
                ""
            },
            animation_attrs,
            overlay_html,
            decoration_html,
            container_parts.join(""),
            custom_animation_style,
            script_html
        )
    }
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
        r#"<div class="plugin-layout-element plugin-layout-element--{}" data-cta-section-element-key="layout:{}"{}>{}</div>"#,
        kind,
        escape_attr(&element.id),
        role,
        content
    )
}

fn badge_icon_values(cta: &CtaSectionData) -> (&str, &str) {
    match cta.badge_icon_position.as_str() {
        "both" => (
            if cta.badge_icon_left.is_empty() {
                &cta.badge_icon
            } else {
                &cta.badge_icon_left
            },
            if cta.badge_icon_right.is_empty() {
                &cta.badge_icon
            } else {
                &cta.badge_icon_right
            },
        ),
        "right" => ("", &cta.badge_icon),
        _ => (&cta.badge_icon, ""),
    }
}

fn render_badge_icon(icon_value: &str, position: &str) -> String {
    let icon = icon_value.trim();
    if icon.is_empty() {
        return String::new();
    }
    if icon.starts_with("<svg") && icon.ends_with("</svg>") {
        return format!(
            r#"<span class="cta-section__badge-icon cta-section__badge-icon--{}" aria-hidden="true">{}</span>"#,
            escape_attr(position),
            icon
        );
    }
    let rendered = render_icon_html(icon);
    if rendered.is_empty() {
        String::new()
    } else {
        format!(
            r#"<span class="cta-section__badge-icon cta-section__badge-icon--{}" aria-hidden="true">{}</span>"#,
            escape_attr(position),
            rendered
        )
    }
}

fn text_style_attr(
    size: &str,
    size_fallback: &str,
    font_family: &str,
    text_decoration: &[String],
    color: &str,
) -> String {
    let mut style =
        StyleBuilder::new().prop("font-size", &text_size_to_css(size, size_fallback));

    let font_value = font_family_to_css(font_family);
    if !font_value.is_empty() {
        style = style.prop("font-family", font_value);
    }

    if text_decoration.iter().any(|item| item == "underline") {
        style = style.prop("text-decoration", "underline");
    }
    if text_decoration.iter().any(|item| item == "bold") {
        style = style.prop("font-weight", "700");
    }
    if text_decoration.iter().any(|item| item == "italic") {
        style = style.prop("font-style", "italic");
    }
    if !color.is_empty() {
        style = style.prop("color", color);
    }

    style.build_attr()
}

fn text_size_to_css(size: &str, fallback: &str) -> String {
    if size.ends_with("px") && size[..size.len() - 2].parse::<f32>().is_ok() {
        return size.to_string();
    }

    match size {
        "xs" => "0.75rem".to_string(),
        "sm" => "0.875rem".to_string(),
        "md" => "1rem".to_string(),
        "lg" => "1.25rem".to_string(),
        "xl" => "1.5rem".to_string(),
        "2xl" => "2rem".to_string(),
        "3xl" => "2.5rem".to_string(),
        "4xl" => "3rem".to_string(),
        "eyebrow" => "0.8125rem".to_string(),
        "heading" => "clamp(1.75rem, 5vw, 3rem)".to_string(),
        "body" => "clamp(1rem, 2vw, 1.25rem)".to_string(),
        "" | "default" => match fallback {
            "eyebrow" => "0.8125rem",
            "heading" => "clamp(1.75rem, 5vw, 3rem)",
            _ => "clamp(1rem, 2vw, 1.25rem)",
        }
        .to_string(),
        _ => match fallback {
            "eyebrow" => "0.8125rem",
            "heading" => "clamp(1.75rem, 5vw, 3rem)",
            _ => "clamp(1rem, 2vw, 1.25rem)",
        }
        .to_string(),
    }
}

fn font_family_to_css(font: &str) -> &str {
    match font {
        "heading" => "var(--theme-font-heading)",
        "mono" => "var(--theme-font-mono)",
        "body" => "var(--theme-font-body)",
        "serif" => "Georgia, 'Times New Roman', serif",
        "sans" => "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        "inherit" | "" => "",
        "system" => "system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif",
        value => value,
    }
}

fn render_image(cta: &CtaSectionData) -> Option<String> {
    if cta.layout != "split" {
        return None;
    }

    if cta.split_image.is_empty() {
        return None;
    }
    let alt = if cta.split_image_alt.is_empty() {
        ""
    } else {
        &cta.split_image_alt
    };
    let size = if cta.split_image_size > 0.0 {
        cta.split_image_size.clamp(25.0, 100.0)
    } else {
        100.0
    };
    let style_attr = StyleBuilder::new()
        .var("--cta-media-size", &format!("{}%", size))
        .var(
            "--cta-image-scale",
            &(cta.image_scale.unwrap_or(100).clamp(100, 400) as f64 / 100.0).to_string(),
        )
        .var(
            "--cta-image-position-x",
            &format!("{}%", cta.image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)),
        )
        .var(
            "--cta-image-position-y",
            &format!("{}%", cta.image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)),
        )
        .build_attr();
    let classes = ClassBuilder::new("cta-section__media")
        .add("cta-section__image")
        .add_if(
            cta.image_presentation == "seamless",
            "cta-section__image--seamless",
        )
        .build();
    Some(format!(
        r#"<div class="{}" data-cta-section-element-key="image"{}><div class="cta-section__image-frame"><img src="{}" alt="{}" class="cta-section__image-img" loading="lazy" /></div></div>"#,
        escape_attr(&classes),
        style_attr,
        escape_attr(&cta.split_image),
        escape_attr(alt)
    ))
}

fn render_video_media(cta: &CtaSectionData) -> Option<String> {
    if cta.layout != "split" {
        return None;
    }

    let video_url = cta.split_video_url.trim();
    if video_url.is_empty() {
        return None;
    }
    let title = if cta.split_video_title.is_empty() {
        "CTA video"
    } else {
        &cta.split_video_title
    };
    let style_attr = media_size_style_attr(cta.split_video_size);
    let caption_html = if cta.split_video_title.is_empty() {
        String::new()
    } else {
        let caption_style_attr = text_style_attr(
            &cta.split_video_title_size,
            "body",
            &cta.split_video_title_font_family,
            &cta.split_video_title_text_decoration,
            &cta.split_video_title_color,
        );
        format!(
            r#"<figcaption class="cta-section__video-caption"{}>{}</figcaption>"#,
            caption_style_attr,
            escape_html(&cta.split_video_title)
        )
    };
    let video_html = render_video(video_url, title);
    let content_html = if cta.split_video_title_position == "top" {
        format!("{}{}", caption_html, video_html)
    } else {
        format!("{}{}", video_html, caption_html)
    };
    Some(format!(
        r#"<figure class="cta-section__media cta-section__video" data-cta-section-element-key="video"{}>{}</figure>"#,
        style_attr, content_html
    ))
}

fn media_size_style_attr(size: f32) -> String {
    let clamped = if size > 0.0 {
        size.clamp(25.0, 100.0)
    } else {
        100.0
    };
    StyleBuilder::new()
        .var("--cta-media-size", &format!("{}%", clamped))
        .build_attr()
}

fn render_video(url: &str, title: &str) -> String {
    if let Some(embed_url) = video_embed_url(url) {
        return format!(
            r#"<iframe class="cta-section__video-frame" src="{}" title="{}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>"#,
            escape_attr(&embed_url),
            escape_attr(title)
        );
    }

    format!(
        r#"<video class="cta-section__video-player" src="{}" title="{}" controls playsinline></video>"#,
        escape_attr(url),
        escape_attr(title)
    )
}

fn video_embed_url(url: &str) -> Option<String> {
    if let Some(id) = url.split("youtu.be/").nth(1) {
        let id = id.split(['?', '&', '/']).next().unwrap_or("");
        if !id.is_empty() {
            return Some(format!("https://www.youtube.com/embed/{}", id));
        }
    }
    if url.contains("youtube.com/watch") {
        if let Some(id) = url.split("v=").nth(1) {
            let id = id.split(['&', '#']).next().unwrap_or("");
            if !id.is_empty() {
                return Some(format!("https://www.youtube.com/embed/{}", id));
            }
        }
    }
    if let Some(id) = url.split("vimeo.com/").nth(1) {
        let id = id.split(['?', '&', '/']).next().unwrap_or("");
        if !id.is_empty() {
            return Some(format!("https://player.vimeo.com/video/{}", id));
        }
    }
    None
}

fn normalize_element_order(cta: &CtaSectionData, entries: &[(String, String)]) -> Vec<String> {
    let visible: Vec<String> = entries.iter().map(|(key, _)| key.clone()).collect();
    let grouped: Vec<&String> = cta
        .layout_elements
        .iter()
        .flat_map(|element| element.children.iter())
        .collect();
    let mut normalized: Vec<String> = Vec::new();

    for key in &cta.element_order {
        if visible.contains(key) && !grouped.contains(&key) && !normalized.contains(key) {
            normalized.push(key.clone());
        }
    }

    for key in visible {
        if !grouped.contains(&&key) && !normalized.contains(&key) {
            normalized.push(key);
        }
    }

    if cta.layout == "split" {
        let mut media = Vec::new();
        normalized.retain(|key| {
            if key == "image" || key == "video" || key == "split-media-placeholder" {
                media.push(key.clone());
                false
            } else {
                true
            }
        });
        normalized.extend(media);
    }

    normalized
}

fn render_button(btn: &Button, element_key: &str) -> String {
    let style_val = if !btn.style.is_empty() {
        btn.style.as_str()
    } else {
        match btn.variant.as_str() {
            "outline" => "outline",
            "ghost" | "link" => "ghost",
            _ => "solid",
        }
    };

    // ── Classes ──────────────────────────────────────────────────────
    // Only structural/state classes — not one-value-to-one-class mappings.
    let classes = ClassBuilder::new("cta-section__button")
        // Variant (structural — affects rendering)
        .add_if(btn.variant == "primary", "cta-section__button--primary")
        .add_if(btn.variant == "secondary", "cta-section__button--secondary")
        .add_if(btn.variant == "outline", "cta-section__button--outline")
        .add_if(btn.variant == "ghost", "cta-section__button--ghost")
        .add_if(btn.variant == "link", "cta-section__button--link")
        .add_if(style_val == "solid", "cta-section__button--style-solid")
        .add_if(style_val == "outline", "cta-section__button--style-outline")
        .add_if(style_val == "ghost", "cta-section__button--style-ghost")
        .add_if(
            style_val == "gradient",
            "cta-section__button--style-gradient",
        )
        // Icon position (structural — affects layout)
        .add_if(
            has_button_icon(btn) && btn.icon_position == "left",
            "cta-section__button--icon-left",
        )
        .add_if(
            has_button_icon(btn) && btn.icon_position == "right",
            "cta-section__button--icon-right",
        )
        .build();

    // ── Styles (CSS custom properties) ───────────────────────────────
    // Value-based properties are set as CSS vars. The theme CSS reads them
    // via var(--cta-btn-*, fallback). Adding a new value requires ZERO changes
    // to CSS — only Rust.
    let mut style = StyleBuilder::new();

    // Button size — only set if user picked one (otherwise default kicks in)
    if !btn.size.is_empty() && btn.size != "auto" {
        style = style.var("--cta-btn-size", size_to_css(&btn.size));
    }

    if !btn.color.is_empty() {
        style = style.var("--cta-btn-bg", &adaptive_background(&btn.color));
    }
    if !btn.text_color.is_empty() {
        style = style.var("--cta-btn-color", &if adaptive_background(&btn.color) != btn.color {
            adaptive_surface_text(&btn.text_color)
        } else if btn.color.is_empty() && matches!(style_val, "solid" | "gradient") && matches!(btn.text_color.to_ascii_lowercase().as_str(), "#ffffff" | "#fff" | "white") {
            format!("var(--cms-primary-foreground, {})", btn.text_color)
        } else { btn.text_color.clone() });
    }
    if !btn.color.is_empty() {
        let text = if btn.text_color.is_empty() { "#ffffff" } else { &btn.text_color };
        let paired = if adaptive_background(&btn.color) != btn.color { adaptive_surface_text(text) } else { text.to_string() };
        style = style.var("--cta-legacy-btn-color", &paired);
    }
    if !btn.border_color.is_empty() {
        style = style.var("--cta-btn-border-color", &btn.border_color);
    }
    let button_radius = match btn.border_radius.as_str() {
        "none" => Some("0"),
        "sm" => Some("4px"),
        "md" => Some("8px"),
        "lg" => Some("12px"),
        "xl" => Some("16px"),
        "full" => Some("9999px"),
        _ => None,
    };
    if let Some(radius) = button_radius {
        style = style.var("--cta-btn-radius", radius);
    }
    if let Some(value) = btn.border_width {
        style = style.var("--cta-btn-border-width", &format!("{}px", value));
    }
    if let Some(value) = btn.shadow {
        style = style.var("--cta-btn-shadow", &format!("{}px", value));
    }
    if let Some(value) = btn.elevation {
        style = style.var("--cta-btn-elevation", &format!("{}px", value));
    }

    let font_value = font_family_to_css(&btn.font_family);
    if !font_value.is_empty() {
        style = style.var("--cta-btn-font-family", font_value);
    }

    if btn.text_decoration.iter().any(|item| item == "underline") {
        style = style.var("--cta-btn-text-decoration", "underline");
    }
    if btn.text_decoration.iter().any(|item| item == "bold") {
        style = style.var("--cta-btn-font-weight", "700");
    }
    if btn.text_decoration.iter().any(|item| item == "italic") {
        style = style.var("--cta-btn-font-style", "italic");
    }

    let style_attr = style.build_attr();

    // Target attribute
    let target_attr = if btn.new_tab {
        r#" target="_blank" rel="noopener noreferrer""#
    } else {
        ""
    };

    let left_icon_html = render_button_icon(btn, "left");
    let right_icon_html = render_button_icon(btn, "right");
    let fallback_icon_html = if left_icon_html.is_empty() && right_icon_html.is_empty() {
        render_legacy_button_icon(btn)
    } else {
        String::new()
    };

    let url = if btn.url.is_empty() { "#" } else { &btn.url };
    let text = if btn.text.is_empty() {
        "Click"
    } else {
        &btn.text
    };

    // Build button content based on icon position
    let button_content = if btn.icon_position == "left" {
        format!(
            r#"{}<span class="cta-section__button-text">{}</span>"#,
            if fallback_icon_html.is_empty() {
                left_icon_html
            } else {
                fallback_icon_html
            },
            escape_html(text)
        )
    } else {
        format!(
            r#"{}<span class="cta-section__button-text">{}</span>{}"#,
            left_icon_html,
            escape_html(text),
            if fallback_icon_html.is_empty() {
                right_icon_html
            } else {
                fallback_icon_html
            }
        )
    };

    format!(
        r#"<a href="{}" class="{}" data-cta-section-element-key="{}"{} {} role="button">{}</a>"#,
        escape_attr(url),
        escape_attr(&classes),
        escape_attr(element_key),
        style_attr,
        target_attr,
        button_content
    )
}

#[cfg(test)]
mod button_appearance_tests {
    use super::*;

    #[test]
    fn embedded_button_uses_custom_radius() {
        let button: Button = serde_json::from_str(
            r#"{"text":"Open","url":"/page","border_radius":"full"}"#,
        )
        .unwrap();
        let html = render_button(&button, "button:0");
        assert!(html.contains("--cta-btn-radius: 9999px"));
        assert!(html.contains("href=\"/page\""));
    }
}

fn has_button_icon(btn: &Button) -> bool {
    !btn.icon.is_empty() || !btn.icon_left.is_empty() || !btn.icon_right.is_empty()
}

fn render_button_icon(btn: &Button, position: &str) -> String {
    let icon = match position {
        "left" if !btn.icon_left.is_empty() => &btn.icon_left,
        "right" if !btn.icon_right.is_empty() => &btn.icon_right,
        _ => "",
    };
    render_icon_html(icon)
}

fn render_legacy_button_icon(btn: &Button) -> String {
    render_icon_html(&btn.icon)
}

fn render_icon_html(icon_value: &str) -> String {
    if icon_value.is_empty() {
        return String::new();
    }

    let icon = shortcode_to_emoji(icon_value);
    if icon.chars().next().map(|c| !c.is_ascii()).unwrap_or(false) {
        format!(
            r#"<span class="cta-section__button-icon">{}</span>"#,
            escape_html(&icon)
        )
    } else if icon.contains("fa-") || icon.contains("icon-") || icon.contains(" ") {
        format!(
            r#"<i class="cta-section__button-icon {}"></i>"#,
            escape_attr(&icon)
        )
    } else {
        format!(
            r#"<span class="cta-section__button-icon">{}</span>"#,
            escape_html(&icon)
        )
    }
}

/// Convert common shortcodes to emoji
fn shortcode_to_emoji(s: &str) -> String {
    if s.chars().next().map(|c| !c.is_ascii()).unwrap_or(false) {
        return s.to_string();
    }

    let key = s.trim_matches(':').to_lowercase();

    match key.as_str() {
        "arrow" | "right" | "->" | "→" => "→",
        "arrow-right" => "→",
        "arrow-left" | "<-" | "←" => "←",
        "check" | "checkmark" => "✓",
        "star" => "⭐",
        "rocket" => "🚀",
        "sparkles" | "sparkle" => "✨",
        "fire" | "hot" => "🔥",
        "heart" => "❤️",
        "lightning" | "bolt" | "zap" => "⚡",
        "gift" | "present" => "🎁",
        "phone" | "call" => "📞",
        "email" | "mail" => "✉️",
        "download" => "⬇️",
        "play" => "▶️",
        "info" => "ℹ️",
        _ => return s.to_string(),
    }
    .to_string()
}
bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod image_geometry_tests {
    use super::*;

    #[test]
    fn image_geometry_clamps_and_preserves_fractional_focus() {
        let html = Component::render(
            r#"{"layout":"split","split_image":"/photo.png","image_scale":900,"image_focus_x":-20,"image_focus_y":72.25}"#.to_string(),
            String::new(),
        );
        assert!(html.contains("cta-section__image-frame"));
        assert!(html.contains("--cta-image-scale: 4"));
        assert!(html.contains("--cta-image-position-x: 0%"));
        assert!(html.contains("--cta-image-position-y: 72.25%"));
    }

    #[test]
    fn existing_images_keep_default_geometry() {
        let html = Component::render(
            r#"{"layout":"split","split_image":"/photo.png"}"#.to_string(),
            String::new(),
        );
        assert!(html.contains("--cta-image-scale: 1"));
        assert!(html.contains("--cta-image-position-x: 50%"));
        assert!(html.contains("--cta-image-position-y: 50%"));
    }

    #[test]
    fn seamless_images_emit_the_unframed_presentation_class() {
        let html = Component::render(
            r#"{"layout":"split","split_image":"/collage.png","image_presentation":"seamless"}"#.to_string(),
            "{}".to_string(),
        );

        assert!(html.contains("cta-section__image--seamless"));
    }

    #[test]
    fn tile_remains_the_default_image_presentation() {
        let html = Component::render(
            r#"{"layout":"split","split_image":"/photo.png"}"#.to_string(),
            "{}".to_string(),
        );

        assert!(html.contains("cta-section__image"));
        assert!(!html.contains("cta-section__image--seamless"));
    }
}

#[cfg(test)]
mod background_position_tests {
    use super::*;
    #[test]
    fn background_position_is_clamped_and_preserves_fractional_focus() {
        let html = Component::render(r#"{"background_type":"image","background_image":"/test.png","background_focus_x":-5,"background_focus_y":75.25}"#.into(), "{}".into());
        assert!(html.contains("--cta-bg-position: 0% 75.25%"));
    }
}

#[cfg(test)]
mod section_appearance_tests {
    use super::*;

    #[test]
    fn section_radius_padding_and_alignment_are_rendered() {
        let html = Component::render(
            r#"{"border_radius":"xl","padding_vertical":"sm","text_alignment":"right"}"#
                .into(),
            "{}".into(),
        );

        assert!(html.contains("cta-section--align-right"));
        assert!(html.contains("--cta-radius: 32px"));
        assert!(html.contains("--cta-padding-vertical: var(--cta-padding-sm)"));
    }

    #[test]
    fn content_width_is_exposed_as_a_layout_class() {
        let html = Component::render(
            r#"{"layout":"split","content_width":"full"}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("cta-section--width-full"));
    }

    #[test]
    fn explicit_none_radius_overrides_rounded_layout_defaults() {
        let html = Component::render(
            r#"{"layout":"floating","border_radius":"none"}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("cta-section--layout-floating"));
        assert!(html.contains("--cta-radius: 0"));
    }

    #[test]
    fn legacy_floating_offset_data_is_ignored() {
        let html = Component::render(
            r#"{"layout":"floating","floating_offset":true}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("cta-section--layout-floating"));
        assert!(!html.contains("cta-section--floating-offset"));
    }

    #[test]
    fn custom_scroll_animation_is_scoped_and_replaces_the_preset_class() {
        let html = Component::render(
            r#"{"animate":true,"animation_style":"fade-up","custom_animation_css":"& .cta-section__content { opacity: 0; } &.is-scroll-visible .cta-section__content { opacity: 1; }"}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("cta-section--anim-custom"));
        assert!(!html.contains("cta-section--anim-fade-up"));
        assert!(html.contains("data-scroll-animate"));
        assert!(html.contains(".cta-section[data-scroll-animation=\""));
        assert!(html.contains(".is-scroll-visible .cta-section__content"));
    }

    #[test]
    fn automatic_alignment_does_not_emit_an_override_class() {
        let html = Component::render(
            r#"{"layout":"centered","text_alignment":"auto"}"#.into(),
            "{}".into(),
        );

        assert!(!html.contains("cta-section--align-"));
    }

    #[test]
    fn description_preserves_newlines_after_escaping_html() {
        let html = Component::render(
            r#"{"description":"First line\nSecond <line>"}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("First line<br />Second &lt;line&gt;"));
    }

    #[test]
    fn badge_supports_rich_icons_and_danger_style() {
        let html = Component::render(
            r#"{"badge_text":"Alert","badge_variant":"danger","badge_icon":"<svg viewBox=\"0 0 24 24\"><path d=\"M1 1\"/></svg>","badge_icon_position":"left"}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("cta-section__badge--danger"));
        assert!(html.contains("cta-section__badge-icon--left"));
        assert!(html.contains("<svg viewBox=\"0 0 24 24\">"));
        assert!(html.contains("cta-section__badge-text\">Alert"));
    }
}

#[cfg(test)]
mod appearance_surface_tests {
    use super::*;
    #[test]
    fn neutral_sections_and_buttons_use_live_dark_tokens() {
        let html = Component::render(serde_json::json!({"background_type":"color","background_color":"#f8fafc","headline":"Keep this headline","buttons":[{"text":"Neutral","url":"/next","color":"#ffffff","text_color":"#172b24"},{"text":"Brand","color":"#146c4c","text_color":"#ffffff"}]}).to_string(), "{}".into());
        assert!(html.contains("--cta-bg-color: var(--cms-dark-surface, #f8fafc)"));
        assert!(html.contains("--cta-btn-bg: var(--cms-dark-surface-elevated, #ffffff)"));
        assert!(html.contains("--cta-btn-color: var(--cms-dark-text, #172b24)"));
        assert!(html.contains("--cta-btn-bg: #146c4c"));
        assert!(html.contains("Keep this headline"));
    }
}
