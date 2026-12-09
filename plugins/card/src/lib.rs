#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{
    ClassBuilder, StyleBuilder, escape_attr, escape_html, heading_size_to_css, size_to_css,
    spacing_to_css,
};
use serde::{Deserialize, Deserializer};
use std::collections::BTreeMap;

struct Component;

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct LayoutElement {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    children: Vec<String>,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct CardData {
    // Image
    image: String,
    show_image: bool,
    image_alt: String,
    image_height: u32,
    image_focus_x: Option<f64>,
    image_focus_y: Option<f64>,
    image_scale: Option<u32>,
    image_position: String, // "top", "bottom", "background"

    // Content
    icon: String,
    icon_image_scale: Option<f64>,
    icon_image_focus_x: Option<f64>,
    icon_image_focus_y: Option<f64>,
    icon_type: String,
    #[serde(deserialize_with = "deserialize_string_or_number")]
    icon_size: String,
    icon_position: String,
    icon_color: String,
    icon_background: bool,
    icon_background_color: String,
    icon_background_radius: String,
    title: String,
    title_level: String,
    description: String,
    texts: Vec<CardText>,

    // Button
    button_text: String,
    button_url: String,
    button_action: String,
    button_variant: String, // "solid", "outline", "ghost", "gradient"
    button_size: String,    // "xs", "sm", "md", "lg", "xl"
    button_icon: String,
    button_icon_position: String, // "left", "right", "both"
    button_icon_left: String,
    button_icon_right: String,
    button_new_tab: bool,
    buttons: Vec<CardButton>,

    // Card styling
    card_variant: String, // "elevated", "bordered", "glass"

    // Link overlay
    link_overlay: bool,
    link_overlay_url: String,
    link_overlay_action: String,
    link_overlay_new_tab: bool,

    // Layout
    padding: String,       // "none", "sm", "md", "lg", "xl"
    content_align: String, // "left", "center", "right"
    max_width: String,
    aspect_ratio: String, // "auto", "square", "video", "portrait", "landscape"
    border_radius: String,
    background_color: String,
    border_color: String,
    border_width: String,
    block_spacing: String,
    image_fit: String,
    image_padding: String,
    image_border_radius: String,
    title_size: String,
    description_size: String,
    title_color: String,
    title_font_family: String,
    title_text_decoration: Vec<String>,
    description_color: String,
    disable_hover: bool,
    #[serde(default = "default_true")]
    shadow_enabled: bool,
    shadow_size: String,
    shadow_color: String,
    #[serde(default = "default_true")]
    shadow_hover: bool,
    button_full_width: bool,
    badges: Vec<CardBadge>,
    element_order: Vec<String>,
    layout_elements: Vec<LayoutElement>,
    #[serde(rename = "_reserve_card_top_badge_row")]
    reserve_card_top_badge_row: bool,

    // Extra
    custom_class: String,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct CardBadge {
    text: String,
    variant: String,
    icon: String,
    icon_left: String,
    icon_right: String,
    icon_position: String,
    area: String,
    position: String,
    background_color: String,
    text_color: String,
    font_family: String,
    text_decoration: Vec<String>,
    border_color: String,
    border_width: String,
    border_radius: String,
    font_size: String,
    font_weight: String,
    elevation: Option<u32>,
    shadow: Option<u32>,
    custom_css: String,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct CardText {
    text: String,
    text_color: String,
    font_family: String,
    text_decoration: Vec<String>,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct CardButton {
    text: String,
    url: String,
    action: String,
    variant: String,
    size: String,
    text_color: String,
    background_color: String,
    border_color: String,
    border_width: Option<u8>,
    border_radius: String,
    font_family: String,
    text_decoration: Vec<String>,
    icon: String,
    icon_position: String,
    icon_left: String,
    icon_right: String,
    new_tab: bool,
}

fn default_true() -> bool {
    true
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let card: CardData = match serde_json::from_str(&data) {
            Ok(c) => c,
            Err(_) => CardData::default(),
        };

        // ── Classes ──────────────────────────────────────────────────────
        // Only structural/state classes — not one-value-to-one-class mappings.
        let classes = ClassBuilder::new("card")
            // Card variant (structural — affects rendering)
            .add_if(card.card_variant == "elevated", "card--elevated")
            .add_if(card.card_variant == "bordered", "card--bordered")
            .add_if(card.card_variant == "glass", "card--glass")
            // Content alignment (structural — affects layout)
            .add_if(card.content_align == "left", "card--align-left")
            .add_if(card.content_align == "center", "card--align-center")
            .add_if(card.content_align == "right", "card--align-right")
            // Image position (structural — affects layout)
            .add_if(card.image_position == "top", "card--image-top")
            .add_if(card.image_position == "bottom", "card--image-bottom")
            .add_if(
                card.image_position == "background",
                "card--image-background",
            )
            // Aspect ratio (structural — affects layout)
            .add_if(card.aspect_ratio == "square", "card--aspect-square")
            .add_if(card.aspect_ratio == "video", "card--aspect-video")
            .add_if(card.aspect_ratio == "portrait", "card--aspect-portrait")
            .add_if(card.aspect_ratio == "landscape", "card--aspect-landscape")
            .add_if(
                card.image_fit.is_empty() || card.image_fit == "cover",
                "card--img-fit-cover",
            )
            .add_if(card.image_fit == "contain", "card--img-fit-contain")
            .add_if(card.image_fit == "fill", "card--img-fit-fill")
            .add_if(card.image_fit == "scale-down", "card--img-fit-scale-down")
            .add_if(has_image_padding(&card.image_padding), "card--image-padded")
            .add_if(
                radius_to_css(&card.image_border_radius).is_some(),
                "card--image-rounded",
            )
            .add_if(!card.background_color.is_empty(), "card--custom-surface")
            .add_if(
                !card.border_color.is_empty() || !card.border_width.is_empty(),
                "card--custom-border",
            )
            .add_if(card.disable_hover, "card--no-hover")
            .add_if(!card.shadow_enabled, "card--shadow-none")
            .add_if(
                card.shadow_enabled && card.shadow_size == "sm",
                "card--shadow-sm",
            )
            .add_if(
                card.shadow_enabled && (card.shadow_size.is_empty() || card.shadow_size == "md"),
                "card--shadow-md",
            )
            .add_if(
                card.shadow_enabled && card.shadow_size == "lg",
                "card--shadow-lg",
            )
            .add_if(
                card.shadow_enabled && card.shadow_size == "xl",
                "card--shadow-xl",
            )
            .add_if(
                card.shadow_enabled && card.shadow_hover,
                "card--shadow-hover",
            )
            .add_if(card.button_full_width, "card--button-full")
            // Custom class
            .add_if(
                !card.custom_class.is_empty(),
                &escape_attr(&card.custom_class),
            )
            .build();

        // ── Styles (CSS custom properties) ───────────────────────────────
        // Value-based properties are set as CSS vars. The theme CSS reads them
        // via var(--card-*, fallback). Adding a new value requires ZERO changes
        // to CSS — only Rust.
        let mut style = StyleBuilder::new();

        // Padding
        if !card.padding.is_empty() {
            style = style.var("--card-padding", &spacing_to_css(&card.padding));
        }

        // Max width
        if !card.max_width.is_empty() && card.max_width != "100%" {
            style = style.var("--card-max-width", &card.max_width);
        }
        if !card.background_color.is_empty() {
            style = style.var("--card-surface-custom", &card.background_color);
        }
        if !card.border_color.is_empty() {
            style = style.var("--card-border-custom", &card.border_color);
            style = style.prop("border-color", &card.border_color);
        }
        if !card.border_width.is_empty() {
            let border_width = border_width_to_css(&card.border_width);
            style = style.var("--card-border-width", border_width);
            style = style.prop("border-width", border_width);
            style = style.prop("border-style", "solid");
        }
        if !card.title_color.is_empty() {
            style = style.var("--card-title-color", &card.title_color);
        }
        if !card.description_color.is_empty() {
            style = style.var("--card-description-color", &card.description_color);
        }
        if !card.shadow_color.is_empty() {
            style = style.var("--card-shadow-color", &card.shadow_color);
        }
        if !card.title_size.is_empty() && card.title_size != "default" {
            style = style.var("--card-title-size", heading_size_to_css(&card.title_size));
        }
        if !card.description_size.is_empty() && card.description_size != "default" {
            style = style.var(
                "--card-description-size",
                size_to_css(&card.description_size),
            );
        }
        if !card.block_spacing.is_empty() && card.block_spacing != "default" {
            style = style.var("--card-content-gap", &spacing_to_css(&card.block_spacing));
        }
        if let Some(radius) = radius_to_css(&card.border_radius) {
            style = style.var("--card-radius", radius);
        }
        if !card.image_padding.is_empty() {
            style = style.var("--card-image-padding", &spacing_to_css(&card.image_padding));
        }
        if card.image_height > 0 {
            style = style.var(
                "--card-image-height",
                &format!("{}px", card.image_height.clamp(40, 600)),
            );
        }
        if let Some(x) = card.image_focus_x {
            style = style.var("--card-image-position-x", &format!("{}%", x.clamp(0.0, 100.0)));
        }
        if let Some(y) = card.image_focus_y {
            style = style.var("--card-image-position-y", &format!("{}%", y.clamp(0.0, 100.0)));
        }
        style = style
            .var(
                "--card-image-scale",
                &format!("{}", card.image_scale.unwrap_or(100).clamp(100, 400) as f32 / 100.0),
            );
        if let Some(radius) = radius_to_css(&card.image_border_radius) {
            style = style.var("--card-image-radius", radius);
        }

        let style_attr = style.build_attr();

        // Determine link overlay attributes
        let (link_attrs, is_link_card) = if card.link_overlay
            && (!card.link_overlay_url.is_empty() || !card.link_overlay_action.is_empty())
        {
            let href = if !card.link_overlay_url.is_empty() {
                format!(r#"href="{}""#, escape_attr(&card.link_overlay_url))
            } else {
                format!(
                    r#"href="javascript:{}""#,
                    escape_attr(&card.link_overlay_action)
                )
            };

            let target = if card.link_overlay_new_tab {
                r#" target="_blank" rel="noopener noreferrer""#
            } else {
                ""
            };

            (format!(r#"{}{} tabindex="0""#, href, target), true)
        } else {
            (String::new(), false)
        };

        // Card element type
        let (card_open, card_close) = if is_link_card {
            (
                format!(
                    r#"<a class="{}"{} {}>"#,
                    escape_attr(&classes),
                    style_attr,
                    link_attrs
                ),
                "</a>".to_string(),
            )
        } else {
            (
                format!(r#"<div class="{}"{}>"#, escape_attr(&classes), style_attr),
                "</div>".to_string(),
            )
        };

        // Build image HTML
        let image_html = if card.image_position == "background" {
            if card.image.is_empty() {
                String::new()
            } else {
                let alt = if card.image_alt.is_empty() {
                    ""
                } else {
                    &card.image_alt
                };
                let bg_style = StyleBuilder::new()
                    .var(
                        "--card-bg-image",
                        &format!("url('{}')", escape_attr(&card.image)),
                    )
                    .build_attr();
                format!(
                    r#"<div class="card__background"{} aria-label="{}" data-card-element-key="image"></div>"#,
                    bg_style,
                    escape_attr(alt)
                )
            }
        } else {
            render_card_image(&card)
        };
        let card_top_badges = render_card_top_badges(&card);
        let card_top_badges = if card_top_badges.is_empty() && card.reserve_card_top_badge_row {
            render_empty_card_top_badge_row()
        } else {
            card_top_badges
        };

        let texts = normalized_texts(&card);
        let buttons = normalized_buttons(&card);
        let mut sequence_parts = Vec::new();
        let mut content_parts = Vec::new();
        let mut button_parts = Vec::new();
        let flush_button_parts = |content_parts: &mut Vec<String>,
                                  button_parts: &mut Vec<String>| {
            if button_parts.is_empty() {
                return;
            }
            content_parts.append(button_parts);
        };
        let flush_content_parts =
            |sequence_parts: &mut Vec<String>,
             content_parts: &mut Vec<String>,
             button_parts: &mut Vec<String>| {
                flush_button_parts(content_parts, button_parts);
                if !content_parts.is_empty() {
                    sequence_parts.push(format!(
                        r#"<div class="card__content">{}</div>"#,
                        content_parts.join("")
                    ));
                    content_parts.clear();
                }
            };
        let render_nested_element = |key: &str| -> String {
            if key == "image" {
                image_html.clone()
            } else if key == "heading" {
                render_heading(&card).unwrap_or_default()
            } else if key == "icon" {
                render_card_icon(&card).unwrap_or_default()
            } else if let Some(index) = key
                .strip_prefix("badge:")
                .and_then(|value| value.parse::<usize>().ok())
            {
                card.badges
                    .get(index)
                    .filter(|badge| badge.area == "content")
                    .map(|badge| render_content_badge(badge, index))
                    .unwrap_or_default()
            } else if let Some(index) = key
                .strip_prefix("text:")
                .and_then(|value| value.parse::<usize>().ok())
            {
                texts
                    .get(index)
                    .filter(|text| !text.text.is_empty())
                    .map(|text| format!(
                        r#"<p class="card__description"{} data-card-element-key="text:{}">{}</p>"#,
                        text_style_attr(text),
                        index,
                        escape_html(&text.text)
                    ))
                    .unwrap_or_default()
            } else if let Some(index) = key
                .strip_prefix("button:")
                .and_then(|value| value.parse::<usize>().ok())
            {
                buttons
                    .get(index)
                    .filter(|button| !button.text.is_empty())
                    .map(|button| render_button(button, index))
                    .unwrap_or_default()
            } else {
                String::new()
            }
        };
        for key in normalized_element_order(&card) {
            if let Some(element) = card
                .layout_elements
                .iter()
                .find(|element| key == format!("layout:{}", element.id))
            {
                flush_button_parts(&mut content_parts, &mut button_parts);
                let children = element
                    .children
                    .iter()
                    .map(|child_key| render_nested_element(child_key))
                    .collect::<String>();
                content_parts.push(render_layout_element(element, &children));
            } else if key == "image" {
                flush_content_parts(&mut sequence_parts, &mut content_parts, &mut button_parts);
                if !image_html.is_empty() {
                    sequence_parts.push(image_html.clone());
                }
            } else if key == "heading" {
                flush_button_parts(&mut content_parts, &mut button_parts);
                if let Some(html) = render_heading(&card) {
                    content_parts.push(html);
                }
            } else if key == "icon" {
                flush_button_parts(&mut content_parts, &mut button_parts);
                if let Some(html) = render_card_icon(&card) {
                    content_parts.push(html);
                }
            } else if let Some(index) = key
                .strip_prefix("badge:")
                .and_then(|value| value.parse::<usize>().ok())
            {
                if let Some(badge) = card.badges.get(index) {
                    if badge.area == "content" {
                        flush_button_parts(&mut content_parts, &mut button_parts);
                        let html = render_content_badge(badge, index);
                        if !html.is_empty() {
                            content_parts.push(html);
                        }
                    }
                }
            } else if let Some(index) = key
                .strip_prefix("text:")
                .and_then(|value| value.parse::<usize>().ok())
            {
                if let Some(text) = texts.get(index) {
                    if !text.text.is_empty() {
                        flush_button_parts(&mut content_parts, &mut button_parts);
                        content_parts.push(format!(
                            r#"<p class="card__description"{} data-card-element-key="text:{}">{}</p>"#,
                            text_style_attr(text),
                            index,
                            escape_html(&text.text)
                        ));
                    }
                }
            } else if let Some(index) = key
                .strip_prefix("button:")
                .and_then(|value| value.parse::<usize>().ok())
            {
                if let Some(button) = buttons.get(index) {
                    if !button.text.is_empty() {
                        button_parts.push(render_button(button, index));
                    }
                }
            }
        }
        flush_content_parts(&mut sequence_parts, &mut content_parts, &mut button_parts);

        // Arrange elements based on image position
        let card_content = if card.image_position == "background" {
            format!(
                "{}{}<div class=\"card__background-overlay\">{}</div>{}",
                card_top_badges,
                render_overlay_badges(&card),
                sequence_parts.join(""),
                image_html
            )
        } else {
            format!("{}{}", card_top_badges, sequence_parts.join(""))
        };

        format!("{}{}{}", card_open, card_content, card_close)
    }
}

fn badge_variant_class(value: &str) -> &str {
    match value {
        "default" => "card__badge--default",
        "ghost" => "card__badge--ghost",
        "outline" => "card__badge--outline",
        "danger" => "card__badge--danger",
        "success" => "card__badge--success",
        "warning" => "card__badge--warning",
        "info" => "card__badge--info",
        _ => "card__badge--pill",
    }
}

fn overlay_position(value: &str, prefix: &str) -> String {
    let position = normalized_badge_position(value);
    format!("{prefix}--{position}")
}

fn normalized_badge_position(value: &str) -> &str {
    match value {
        "top-left" | "bottom-left" | "bottom-right" | "top-center" | "center-left" | "center" => {
            value
        }
        _ => "top-right",
    }
}

fn normalized_card_top_badge_position(value: &str) -> &str {
    match value {
        "top-left" | "top-center" | "top-right" => value,
        _ => "top-right",
    }
}

fn render_heading(card: &CardData) -> Option<String> {
    if card.title.is_empty() {
        return None;
    }
    let tag = match card.title_level.as_str() {
        "h2" => "h2",
        "h4" => "h4",
        _ => "h3",
    };
    Some(format!(
        r#"<{} class="card__title"{} data-card-element-key="heading">{}</{}>"#,
        tag,
        title_style_attr(card),
        escape_html(&card.title),
        tag
    ))
}

fn render_card_icon(card: &CardData) -> Option<String> {
    if card.icon.is_empty() {
        return None;
    }

    let mut style = StyleBuilder::new();
    if !card.icon_size.is_empty() {
        style = style.var("--card-icon-size", &icon_size_to_css(&card.icon_size));
    }
    if !card.icon_color.is_empty() {
        style = style.var("--card-icon-color", &card.icon_color);
    }
    if !card.icon_background_color.is_empty() {
        style = style.var("--card-icon-background", &card.icon_background_color);
    }
    if let Some(radius) = radius_to_css(&card.icon_background_radius) {
        style = style.var("--card-icon-background-radius", radius);
    }
    let style_attr = style.build_attr();
    let icon_type = if card.icon_type.is_empty() {
        "emoji"
    } else {
        &card.icon_type
    };
    let content = match icon_type {
        "class" => format!(r#"<i class="{}"></i>"#, escape_attr(&card.icon)),
        "svg" => card.icon.clone(),
        "image" => format!(
            r#"<span class="card__icon-image-frame"{}><img src="{}" alt="" class="card__icon-image" loading="lazy" /></span>"#,
                StyleBuilder::new()
                    .var("--card-icon-image-scale", &format!("{}", card.icon_image_scale.unwrap_or(100.0).clamp(100.0, 400.0) / 100.0))
                    .var("--card-icon-image-position-x", &format!("{}%", card.icon_image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)))
                    .var("--card-icon-image-position-y", &format!("{}%", card.icon_image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)))
                    .build_attr(),
                escape_attr(&card.icon)
        ),
        "emoji" if card.icon.trim_start().starts_with("<svg") => card.icon.clone(),
        "emoji" => escape_html(&shortcode_to_emoji(&card.icon)),
        _ => {
            let svg = get_icon_svg(&card.icon);
            if !svg.is_empty() {
                svg.to_string()
            } else {
                escape_html(&shortcode_to_emoji(&card.icon))
            }
        }
    };
    let classes = ClassBuilder::new("card__icon")
        .add_if(card.icon_background, "card__icon--background")
        .add_if(
            card.icon_position == "top-center"
                || card.icon_position == "bottom-center"
                || card.icon_position == "center",
            "card__icon--center",
        )
        .add_if(
            card.icon_position == "top-right"
                || card.icon_position == "bottom-right"
                || card.icon_position == "right",
            "card__icon--right",
        )
        .add_if(
            card.icon_position == "bottom-left"
                || card.icon_position == "bottom-center"
                || card.icon_position == "bottom-right",
            "card__icon--bottom",
        )
        .add_if(
            card.icon_position == "top-left"
                || card.icon_position == "bottom-left"
                || card.icon_position == "left"
                || card.icon_position.is_empty(),
            "card__icon--left",
        )
        .build();

    Some(format!(
        r#"<div class="{}"{} data-card-element-key="icon" aria-hidden="true">{}</div>"#,
        escape_attr(&classes),
        style_attr,
        content
    ))
}

fn badge_has_content(badge: &CardBadge) -> bool {
    !badge.text.is_empty()
        || !badge.icon.is_empty()
        || !badge.icon_left.is_empty()
        || !badge.icon_right.is_empty()
}

fn badge_area(badge: &CardBadge) -> &str {
    if badge.area.is_empty() {
        "image"
    } else {
        &badge.area
    }
}

fn render_card_image(card: &CardData) -> String {
    if !card.show_image
        && card.image.is_empty()
        && card
            .badges
            .iter()
            .all(|badge| badge_area(badge) != "image" || !badge_has_content(badge))
    {
        return String::new();
    }

    let image = if card.image.is_empty() {
        r#"<div class="card__image-placeholder" aria-label="Add an image"><span aria-hidden="true">🖼️</span></div>"#.to_string()
    } else {
        format!(
            r#"<img src="{}" alt="{}" class="card__image" loading="lazy" />"#,
            escape_attr(&card.image),
            escape_attr(&card.image_alt)
        )
    };

    let badges = render_overlay_badges(card);

    format!(
        r#"<div class="card__image-area" data-card-element-key="image"><div class="card__image-wrap">{}{}</div></div>"#,
        image, badges
    )
}

fn render_overlay_badges(card: &CardData) -> String {
    let mut grouped_badges: BTreeMap<String, Vec<(usize, &CardBadge)>> = BTreeMap::new();
    let mut placement_order: Vec<String> = Vec::new();

    for key in expanded_element_order(card) {
        let Some(index) = key
            .strip_prefix("badge:")
            .and_then(|value| value.parse::<usize>().ok())
        else {
            continue;
        };
        let Some(badge) = card.badges.get(index) else {
            continue;
        };
        if !badge_has_content(badge) || badge_area(badge) != "image" {
            continue;
        }

        let placement = normalized_badge_position(&badge.position).to_string();
        if !grouped_badges.contains_key(&placement) {
            placement_order.push(placement.clone());
        }
        grouped_badges
            .entry(placement)
            .or_default()
            .push((index, badge));
    }

    placement_order
        .iter()
        .filter_map(|placement| {
            let badges = grouped_badges.get(placement)?;
            let badge_html = badges
                .iter()
                .map(|(index, badge)| render_overlay_badge(badge, *index))
                .collect::<String>();
            Some(format!(
                r#"<div class="card__badge-group {}">{}</div>"#,
                overlay_position(placement, "card__badge-group"),
                badge_html
            ))
        })
        .collect::<String>()
}

fn render_card_top_badges(card: &CardData) -> String {
    let mut grouped_badges: BTreeMap<String, Vec<(usize, &CardBadge)>> = BTreeMap::new();
    let mut placement_order: Vec<String> = Vec::new();

    for key in expanded_element_order(card) {
        let Some(index) = key
            .strip_prefix("badge:")
            .and_then(|value| value.parse::<usize>().ok())
        else {
            continue;
        };
        let Some(badge) = card.badges.get(index) else {
            continue;
        };
        if !badge_has_content(badge) || badge_area(badge) != "card-top" {
            continue;
        }

        let placement = normalized_card_top_badge_position(&badge.position).to_string();
        if !grouped_badges.contains_key(&placement) {
            placement_order.push(placement.clone());
        }
        grouped_badges
            .entry(placement)
            .or_default()
            .push((index, badge));
    }

    placement_order
        .iter()
        .filter_map(|placement| {
            let badges = grouped_badges.get(placement)?;
            let badge_html = badges
                .iter()
                .map(|(index, badge)| render_overlay_badge(badge, *index))
                .collect::<String>();
            Some(format!(
                r#"<div class="card__badge-group card__badge-group--card-top {}">{}</div>"#,
                overlay_position(placement, "card__badge-group"),
                badge_html
            ))
        })
        .collect::<String>()
}

fn render_empty_card_top_badge_row() -> String {
    r#"<div class="card__badge-group card__badge-group--card-top card__badge-group--top-right card__badge-group--placeholder" aria-hidden="true"><span class="card__badge card__badge--placeholder">&nbsp;</span></div>"#.to_string()
}

fn render_overlay_badge(badge: &CardBadge, index: usize) -> String {
    let style_attr = badge_style_attr(badge);
    format!(
        r#"<span class="card__badge {}"{} data-card-element-key="badge:{}">{}</span>"#,
        badge_variant_class(&badge.variant),
        style_attr,
        index,
        render_badge_content(badge)
    )
}

fn render_content_badge(badge: &CardBadge, index: usize) -> String {
    if !badge_has_content(badge) {
        return String::new();
    }
    let style_attr = badge_style_attr(badge);
    format!(
        r#"<span class="card__badge {} card__badge--content"{} data-card-element-key="badge:{}">{}</span>"#,
        badge_variant_class(&badge.variant),
        style_attr,
        index,
        render_badge_content(badge)
    )
}

fn render_badge_content(badge: &CardBadge) -> String {
    let (left_icon, right_icon) = badge_icon_values(badge);
    format!(
        "{}{}{}",
        render_badge_icon(left_icon, "left"),
        render_badge_text(&badge.text),
        render_badge_icon(right_icon, "right")
    )
}

fn render_badge_text(text: &str) -> String {
    if text.is_empty() {
        return String::new();
    }
    format!(
        r#"<span class="card__badge-text">{}</span>"#,
        escape_html(text)
    )
}

fn title_style_attr(card: &CardData) -> String {
    let mut style = StyleBuilder::new();
    if !card.title_color.is_empty() {
        style = style.var("--card-title-color", &card.title_color);
    }
    style = add_text_style_vars(
        style,
        "--card-title-font-family",
        &card.title_font_family,
        "--card-title-text-decoration",
        "--card-title-font-weight",
        "--card-title-font-style",
        &card.title_text_decoration,
    );
    style.build_attr()
}

fn text_style_attr(text: &CardText) -> String {
    let mut style = StyleBuilder::new();
    if !text.text_color.is_empty() {
        style = style.var("--card-description-color", &text.text_color);
        style = style.prop("color", &text.text_color);
    }
    let font_value = font_family_to_css(&text.font_family);
    if !font_value.is_empty() {
        style = style.var("--card-description-font-family", font_value);
        style = style.prop("font-family", font_value);
    }
    if text.text_decoration.iter().any(|item| item == "underline") {
        style = style.var("--card-description-text-decoration", "underline");
        style = style.prop("text-decoration", "underline");
    }
    if text.text_decoration.iter().any(|item| item == "bold") {
        style = style.var("--card-description-font-weight", "700");
        style = style.prop("font-weight", "700");
    }
    if text.text_decoration.iter().any(|item| item == "italic") {
        style = style.var("--card-description-font-style", "italic");
        style = style.prop("font-style", "italic");
    }
    style.build_attr()
}

fn add_text_style_vars(
    mut style: StyleBuilder,
    font_var: &str,
    font_family: &str,
    decoration_var: &str,
    weight_var: &str,
    style_var: &str,
    text_decoration: &[String],
) -> StyleBuilder {
    let font_value = font_family_to_css(font_family);
    if !font_value.is_empty() {
        style = style.var(font_var, font_value);
    }
    if text_decoration.iter().any(|item| item == "underline") {
        style = style.var(decoration_var, "underline");
    }
    if text_decoration.iter().any(|item| item == "bold") {
        style = style.var(weight_var, "700");
    }
    if text_decoration.iter().any(|item| item == "italic") {
        style = style.var(style_var, "italic");
    }
    style
}

fn radius_to_css(value: &str) -> Option<&'static str> {
    match value {
        "none" => Some("0"),
        "sm" => Some("0.25rem"),
        "md" => Some("0.5rem"),
        "lg" => Some("0.75rem"),
        "xl" => Some("1rem"),
        "2xl" => Some("1.5rem"),
        "full" => Some("999px"),
        _ => None,
    }
}

fn has_image_padding(value: &str) -> bool {
    !matches!(value.trim(), "" | "none" | "0" | "0px" | "0rem")
}

fn border_width_to_css(value: &str) -> &'static str {
    match value {
        "none" => "0",
        "normal" => "2px",
        "thick" => "4px",
        _ => "1px",
    }
}

fn icon_size_to_css(value: &str) -> String {
    match value {
        "xs" => "24px".to_string(),
        "sm" => "32px".to_string(),
        "md" => "48px".to_string(),
        "lg" => "72px".to_string(),
        "xl" => "96px".to_string(),
        "2xl" => "128px".to_string(),
        "3xl" => "160px".to_string(),
        _ => {
            if value.parse::<f64>().is_ok() {
                format!("{value}px")
            } else if value.ends_with("px")
                || value.ends_with("rem")
                || value.ends_with("em")
                || value.ends_with('%')
            {
                value.to_string()
            } else {
                "48px".to_string()
            }
        }
    }
}

fn deserialize_string_or_number<'de, D>(deserializer: D) -> Result<String, D::Error>
where
    D: Deserializer<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum StringOrNumber {
        String(String),
        Number(f64),
    }

    Ok(match Option::<StringOrNumber>::deserialize(deserializer)? {
        Some(StringOrNumber::String(value)) => value,
        Some(StringOrNumber::Number(value)) => {
            if value.fract() == 0.0 {
                format!("{}", value as i64)
            } else {
                value.to_string()
            }
        }
        None => String::new(),
    })
}

fn normalized_texts(card: &CardData) -> Vec<CardText> {
    if !card.texts.is_empty() {
        return card.texts.clone();
    }
    if !card.description.is_empty() {
        return vec![CardText {
            text: card.description.clone(),
            text_color: card.description_color.clone(),
            font_family: "inherit".to_string(),
            text_decoration: vec!["none".to_string()],
        }];
    }
    Vec::new()
}

fn normalized_buttons(card: &CardData) -> Vec<CardButton> {
    if !card.buttons.is_empty() {
        return card.buttons.clone();
    }
    if card.button_text.is_empty() {
        return Vec::new();
    }
    vec![CardButton {
        text: card.button_text.clone(),
        url: card.button_url.clone(),
        action: card.button_action.clone(),
        variant: card.button_variant.clone(),
        size: card.button_size.clone(),
        text_color: String::new(),
        background_color: String::new(),
        border_color: String::new(),
        border_width: None,
        border_radius: String::new(),
        font_family: "inherit".to_string(),
        text_decoration: vec!["none".to_string()],
        icon: card.button_icon.clone(),
        icon_position: card.button_icon_position.clone(),
        icon_left: card.button_icon_left.clone(),
        icon_right: card.button_icon_right.clone(),
        new_tab: card.button_new_tab,
    }]
}

fn default_element_order(card: &CardData) -> Vec<String> {
    let mut order = Vec::new();
    let has_image_area = card.show_image
        || !card.image.is_empty()
        || card
            .badges
            .iter()
            .any(|badge| badge_area(badge) == "image" && badge_has_content(badge));
    if has_image_area && card.image_position != "bottom" && card.image_position != "background" {
        order.push("image".to_string());
    }
    if !card.icon.is_empty() {
        order.push("icon".to_string());
    }
    if !card.title.is_empty() {
        order.push("heading".to_string());
    }
    for (index, text) in normalized_texts(card).iter().enumerate() {
        if !text.text.is_empty() {
            order.push(format!("text:{index}"));
        }
    }
    for (index, badge) in card.badges.iter().enumerate() {
        if badge_has_content(badge) {
            order.push(format!("badge:{index}"));
        }
    }
    for (index, button) in normalized_buttons(card).iter().enumerate() {
        if !button.text.is_empty() {
            order.push(format!("button:{index}"));
        }
    }
    if has_image_area && card.image_position == "bottom" {
        order.push("image".to_string());
    }
    for element in &card.layout_elements {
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
        r#"<div class="plugin-layout-element plugin-layout-element--{}" data-card-element-key="layout:{}"{}>{}</div>"#,
        kind,
        escape_attr(&element.id),
        role,
        content
    )
}

fn normalized_element_order(card: &CardData) -> Vec<String> {
    let visible = default_element_order(card);
    let grouped: Vec<&String> = card
        .layout_elements
        .iter()
        .flat_map(|element| element.children.iter())
        .collect();
    let mut normalized = Vec::new();
    for key in &card.element_order {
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

// Overlay badges retain their placement even when their order is controlled by
// a content layout. Include those children in the same order as the layout.
fn expanded_element_order(card: &CardData) -> Vec<String> {
    fn append(card: &CardData, key: String, order: &mut Vec<String>) {
        if order.contains(&key) {
            return;
        }
        order.push(key.clone());
        if let Some(id) = key.strip_prefix("layout:") {
            if let Some(element) = card.layout_elements.iter().find(|item| item.id == id) {
                for child in &element.children {
                    append(card, child.clone(), order);
                }
            }
        }
    }

    let mut order = Vec::new();
    for key in normalized_element_order(card) {
        append(card, key, &mut order);
    }
    order
}

fn badge_icon_values(badge: &CardBadge) -> (&str, &str) {
    let left_icon = match badge.icon_position.as_str() {
        "both" => {
            if !badge.icon_left.is_empty() {
                &badge.icon_left
            } else {
                &badge.icon
            }
        }
        "left" | "" => &badge.icon,
        _ => "",
    };
    let right_icon = match badge.icon_position.as_str() {
        "both" => {
            if !badge.icon_right.is_empty() {
                &badge.icon_right
            } else {
                &badge.icon
            }
        }
        "right" => &badge.icon,
        _ => "",
    };
    (left_icon, right_icon)
}

fn render_badge_icon(icon: &str, position: &str) -> String {
    let icon = icon.trim();
    if icon.is_empty() {
        return String::new();
    }
    let svg = if icon.starts_with("<svg") && icon.ends_with("</svg>") {
        icon
    } else {
        get_icon_svg(icon)
    };
    if !svg.is_empty() {
        let data_icon = if svg == icon {
            String::new()
        } else {
            format!(r#" data-icon="{}""#, escape_attr(icon))
        };
        return format!(
            r#"<span class="card__badge-icon card__badge-icon--{}"{} aria-hidden="true">{}</span>"#,
            escape_attr(position),
            data_icon,
            svg
        );
    }
    let emoji = shortcode_to_emoji(icon);
    if emoji.chars().next().map(|c| !c.is_ascii()).unwrap_or(false) {
        return format!(
            r#"<span class="card__badge-icon card__badge-icon--{}" aria-hidden="true">{}</span>"#,
            escape_attr(position),
            escape_html(&emoji)
        );
    }
    String::new()
}

fn badge_style_attr(badge: &CardBadge) -> String {
    let mut style = StyleBuilder::new();
    if !badge.background_color.is_empty() {
        style = style.var("--card-badge-bg", &badge.background_color);
    }
    if !badge.text_color.is_empty() {
        style = style.var("--card-badge-color", &badge.text_color);
    }
    let font_value = font_family_to_css(&badge.font_family);
    if !font_value.is_empty() {
        style = style.var("--card-badge-font-family", font_value);
    }
    if badge.text_decoration.iter().any(|item| item == "underline") {
        style = style.var("--card-badge-text-decoration", "underline");
    }
    if badge.text_decoration.iter().any(|item| item == "bold") {
        style = style.var("--card-badge-font-weight", "700");
    }
    if badge.text_decoration.iter().any(|item| item == "italic") {
        style = style.var("--card-badge-font-style", "italic");
    }
    if badge.variant == "outline" {
        if !badge.border_color.is_empty() {
            style = style.var("--card-badge-border", &badge.border_color);
        }
        if !badge.border_width.is_empty() {
            style = style.var(
                "--card-badge-border-width",
                border_width_to_css(&badge.border_width),
            );
        }
    }
    if let Some(radius) = radius_to_css(&badge.border_radius) {
        style = style.var("--card-badge-radius", radius);
    }
    if !badge.font_size.is_empty() && badge.font_size != "default" {
        style = style.var("--card-badge-font-size", size_to_css(&badge.font_size));
    }
    if !badge.font_weight.is_empty() {
        style = style.var("--card-badge-font-weight", &badge.font_weight);
    }
    if badge.elevation.is_some() || badge.shadow.is_some() {
        let (default_elevation, default_blur) = if badge_area(badge) == "content"
            || matches!(badge.variant.as_str(), "ghost" | "outline")
        {
            (0, 0)
        } else {
            (3, 10)
        };
        let elevation = badge.elevation.unwrap_or(default_elevation).min(24);
        let blur = badge.shadow.unwrap_or(default_blur).min(40);
        let shadow = if elevation == 0 && blur == 0 {
            "none".to_string()
        } else {
            format!("0 {elevation}px {blur}px rgba(15, 23, 42, 0.16)")
        };
        style = style.var("--card-badge-shadow", &shadow);
    }
    for declaration in badge.custom_css.split(';') {
        let Some((property, value)) = declaration.split_once(':') else {
            continue;
        };
        let property = property.trim();
        let value = value.trim();
        if property.len() < 2
            || !property
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
            || !property.bytes().any(|byte| byte.is_ascii_lowercase())
            || value.is_empty()
            || value.chars().any(|character| {
                character.is_control() || matches!(character, '<' | '>' | '{' | '}')
            })
        {
            continue;
        }
        style = style.prop(property, value);
    }
    style.build_attr()
}

fn render_button(button: &CardButton, index: usize) -> String {
    // ── Classes ──────────────────────────────────────────────────────
    // Only structural/state classes — not one-value-to-one-class mappings.
    let classes = ClassBuilder::new("card__button")
        // Variant (structural — affects rendering)
        .add_if(
            button.variant == "solid" || button.variant.is_empty(),
            "card__button--solid",
        )
        .add_if(button.variant == "outline", "card__button--outline")
        .add_if(button.variant == "ghost", "card__button--ghost")
        .add_if(button.variant == "gradient", "card__button--gradient")
        // Icon position (structural — affects layout)
        .add_if(
            has_button_icon(button) && button.icon_position == "left",
            "card__button--icon-left",
        )
        .add_if(
            has_button_icon(button) && button.icon_position == "right",
            "card__button--icon-right",
        )
        .add_if(
            has_button_icon(button) && button.icon_position == "both",
            "card__button--icon-both",
        )
        .build();

    // ── Styles (CSS custom properties) ───────────────────────────────
    // Value-based properties are set as CSS vars. The theme CSS reads them
    // via var(--card-btn-*, fallback). Adding a new value requires ZERO changes
    // to CSS — only Rust.
    let mut style = StyleBuilder::new();

    // Button size — only set if user picked one (otherwise default kicks in)
    if !button.size.is_empty() && button.size != "auto" {
        style = style.var("--card-btn-size", size_to_css(&button.size));
    }
    if !button.text_color.is_empty() {
        style = style.var("--card-btn-text-color", &button.text_color);
    }
    if !button.background_color.is_empty() {
        style = style.var("--card-btn-bg", &button.background_color);
        style = style.var("--card-btn-bg-hover", &button.background_color);
        style = style.var("--card-btn-border-color", &button.background_color);
        style = style.prop("background", &button.background_color);
        style = style.prop("border-color", &button.background_color);
    }
    if !button.border_color.is_empty() {
        style = style.var("--card-btn-border-color", &button.border_color);
        style = style.prop("border-color", &button.border_color);
    }
    if let Some(width) = button.border_width {
        style = style.var("--card-btn-border-width", &format!("{}px", width.min(8)));
    }
    let button_radius = match button.border_radius.as_str() {
        "none" => Some("0"),
        "sm" => Some("4px"),
        "md" => Some("8px"),
        "lg" => Some("12px"),
        "xl" => Some("16px"),
        "full" => Some("9999px"),
        _ => None,
    };
    if let Some(radius) = button_radius {
        style = style.var("--card-btn-radius", radius);
    }
    let font_value = font_family_to_css(&button.font_family);
    if !font_value.is_empty() {
        style = style.var("--card-btn-font-family", font_value);
    }
    if button
        .text_decoration
        .iter()
        .any(|item| item == "underline")
    {
        style = style.var("--card-btn-text-decoration", "underline");
    }
    if button.text_decoration.iter().any(|item| item == "bold") {
        style = style.var("--card-btn-font-weight", "700");
    }
    if button.text_decoration.iter().any(|item| item == "italic") {
        style = style.var("--card-btn-font-style", "italic");
    }

    let style_attr = style.build_attr();

    // Attributes
    let mut attrs = Vec::new();

    if !button.url.is_empty() {
        attrs.push(format!(r#"href="{}""#, escape_attr(&button.url)));
        if button.new_tab {
            attrs.push(r#"target="_blank" rel="noopener noreferrer""#.to_string());
        }
    } else if !button.action.is_empty() {
        attrs.push(format!(
            r#"href="javascript:{}""#,
            escape_attr(&button.action)
        ));
    }

    let text = if button.text.is_empty() {
        "Button"
    } else {
        &button.text
    };
    let button_content = if button.icon_position == "left" || button.icon_position.is_empty() {
        format!(
            r#"{}<span class="card__button-text">{}</span>"#,
            render_button_icon(button, "left"),
            escape_html(text)
        )
    } else if button.icon_position == "both" {
        format!(
            r#"{}<span class="card__button-text">{}</span>{}"#,
            render_button_icon(button, "left"),
            escape_html(text),
            render_button_icon(button, "right")
        )
    } else {
        format!(
            r#"<span class="card__button-text">{}</span>{}"#,
            escape_html(text),
            render_button_icon(button, "right")
        )
    };

    format!(
        r#"<a class="{}"{} {} data-card-element-key="button:{}">{}</a>"#,
        escape_attr(&classes),
        style_attr,
        attrs.join(" "),
        index,
        button_content
    )
}

#[cfg(test)]
mod badge_visibility_tests {
    use super::*;

    #[test]
    fn image_transform_is_rendered_for_regular_and_background_cards() {
        for position in ["top", "background"] {
            let data = serde_json::json!({
                "image": "/image.png", "image_position": position,
                "image_scale": 175, "image_focus_x": 0, "image_focus_y": 75.25,
                "image_pan_x": -20, "image_pan_y": 15
            });
            let html = Component::render(data.to_string(), String::new());
            assert!(html.contains("--card-image-scale: 1.75"));
            assert!(html.contains("--card-image-position-x: 0%"));
            assert!(html.contains("--card-image-position-y: 75.25%"));
            assert!(!html.contains("--card-image-pan"));
            assert!(html.contains("data-card-element-key=\"image\""));
        }
    }

    #[test]
    fn badge_advanced_shadow_and_custom_css_render() {
        let data = serde_json::json!({
            "badges": [{
                "text": "Featured",
                "variant": "ghost",
                "area": "content",
                "elevation": 8,
                "shadow": 20,
                "custom_css": "letter-spacing: 1px; border-radius: 8px; bad property: ignored"
            }]
        });
        let html = Component::render(data.to_string(), String::new());
        assert!(html.contains("--card-badge-shadow: 0 8px 20px rgba(15, 23, 42, 0.16)"));
        assert!(html.contains("letter-spacing: 1px"));
        assert!(html.contains("border-radius: 8px"));
        assert!(!html.contains("bad property"));
    }

    #[test]
    fn badge_zero_shadow_settings_remove_default_shadow() {
        let badge: CardBadge = serde_json::from_value(serde_json::json!({
            "variant": "pill", "elevation": 0, "shadow": 0
        }))
        .unwrap();
        assert!(badge_style_attr(&badge).contains("--card-badge-shadow: none"));
    }

    #[test]
    fn badge_renders_selected_svg_and_outline_style() {
        let data = serde_json::json!({
            "badges": [{
                "text": "Travel",
                "variant": "outline",
                "area": "content",
                "border_color": "#123456",
                "icon": "<svg data-phosphor-icon=\"airplane\" viewBox=\"0 0 256 256\"><path d=\"M0 0\"/></svg>"
            }]
        });
        let html = Component::render(data.to_string(), String::new());
        assert!(html.contains("card__badge--outline"));
        assert!(html.contains("--card-badge-border: #123456"));
        assert!(html.contains("<svg data-phosphor-icon=\"airplane\""));
        assert!(!html.contains("&lt;svg"));
    }

    #[test]
    fn badge_border_settings_apply_only_to_outline() {
        for variant in ["outline", "pill", "ghost"] {
            let data = serde_json::json!({
                "badges": [{
                    "text": "New",
                    "variant": variant,
                    "area": "content",
                    "border_color": "#123456",
                    "border_width": "thick"
                }]
            });
            let html = Component::render(data.to_string(), String::new());
            assert!(html.contains(&format!("card__badge--{variant}")));
            assert_eq!(html.contains("--card-badge-border: #123456"), variant == "outline");
            assert_eq!(html.contains("--card-badge-border-width:"), variant == "outline");
        }
    }

    #[test]
    fn image_radius_works_without_padding() {
        let rounded = Component::render(
            serde_json::json!({
                "image": "/photo.jpg",
                "image_padding": "none",
                "image_border_radius": "lg"
            })
            .to_string(),
            String::new(),
        );
        assert!(rounded.contains("card--image-rounded"));
        assert!(!rounded.contains("card--image-padded"));
        assert!(rounded.contains("--card-image-radius: 0.75rem"));

        let padded = Component::render(
            serde_json::json!({"image": "/photo.jpg", "image_padding": "1rem"}).to_string(),
            String::new(),
        );
        assert!(padded.contains("card--image-padded"));
    }

    #[test]
    fn unknown_legacy_icon_name_is_not_printed_on_badge() {
        assert_eq!(render_badge_icon("not-a-renderable-icon", "left"), "");
        assert!(render_badge_icon("star", "left").contains("<svg"));
    }

    #[test]
    fn grouped_overlay_badges_follow_layout_child_order() {
        for area in ["image", "card-top"] {
            let data = serde_json::json!({
                "badges": [
                    { "text": "First", "area": area },
                    { "text": "Second", "area": area }
                ],
                "layout_elements": [
                    { "id": "row", "type": "row", "children": ["badge:1", "badge:0"] }
                ],
                "element_order": ["layout:row"]
            });
            let html = Component::render(data.to_string(), String::new());
            let second = html.find("data-card-element-key=\"badge:1\"").unwrap();
            let first = html.find("data-card-element-key=\"badge:0\"").unwrap();
            assert!(second < first);
            assert_eq!(html.matches("data-card-element-key=\"badge:0\"").count(), 1);
            assert_eq!(html.matches("data-card-element-key=\"badge:1\"").count(), 1);
        }
    }

    #[test]
    fn background_image_renders_image_badge_once() {
        let data = serde_json::json!({
            "image": "/photo.jpg",
            "image_position": "background",
            "badges": [{ "text": "Featured", "area": "image", "position": "top-right" }]
        });
        let html = Component::render(data.to_string(), String::new());
        assert!(html.contains("card__background"));
        assert!(html.contains("card__badge-group--top-right"));
        assert!(html.contains("Featured"));
        assert_eq!(html.matches("data-card-element-key=\"badge:0\"").count(), 1);
    }
}

#[cfg(test)]
mod button_appearance_tests {
    use super::*;

    #[test]
    fn embedded_button_uses_custom_border_and_radius() {
        let button: CardButton = serde_json::from_str(
            r##"{"text":"Open","url":"/page","background_color":"#112233","border_color":"#aabbcc","border_width":4,"border_radius":"full"}"##,
        )
        .unwrap();
        let html = render_button(&button, 0);
        assert!(html.contains("--card-btn-border-color: #aabbcc"));
        assert!(html.contains("--card-btn-border-width: 4px"));
        assert!(html.contains("--card-btn-radius: 9999px"));
        assert!(html.contains("href=\"/page\""));
    }
}

fn has_button_icon(button: &CardButton) -> bool {
    !button.icon.is_empty() || !button.icon_left.is_empty() || !button.icon_right.is_empty()
}

fn render_button_icon(button: &CardButton, position: &str) -> String {
    let icon = match (button.icon_position.as_str(), position) {
        ("both", "left") if !button.icon_left.is_empty() => &button.icon_left,
        ("both", "right") if !button.icon_right.is_empty() => &button.icon_right,
        ("both", _) => &button.icon,
        ("left", "left") | ("", "left") => &button.icon,
        ("right", "right") => &button.icon,
        _ => "",
    };
    render_icon_html(icon, position)
}

fn render_icon_html(icon_value: &str, position: &str) -> String {
    if icon_value.is_empty() {
        return String::new();
    }
    let position_class = format!("card__button-icon--{}", position);
    let svg = get_icon_svg(icon_value);
    if !svg.is_empty() {
        return format!(
            r#"<span class="card__button-icon {}" data-icon="{}" aria-hidden="true">{}</span>"#,
            escape_attr(&position_class),
            escape_attr(icon_value),
            svg
        );
    }

    let icon = shortcode_to_emoji(icon_value);
    if icon.chars().next().map(|c| !c.is_ascii()).unwrap_or(false) {
        format!(
            r#"<span class="card__button-icon {}" aria-hidden="true">{}</span>"#,
            escape_attr(&position_class),
            escape_html(&icon)
        )
    } else if icon.contains("fa-") || icon.contains("icon-") || icon.contains(" ") {
        format!(
            r#"<i class="card__button-icon {} {}" aria-hidden="true"></i>"#,
            escape_attr(&position_class),
            escape_attr(&icon)
        )
    } else {
        format!(
            r#"<span class="card__button-icon {}" aria-hidden="true">{}</span>"#,
            escape_attr(&position_class),
            escape_html(&icon)
        )
    }
}

fn font_family_to_css(font: &str) -> &str {
    match font {
        "" | "inherit" | "theme" | "theme-default" => "",
        "body" => "var(--theme-font-body, sans-serif)",
        "heading" => "var(--theme-font-heading, sans-serif)",
        "mono" => "var(--theme-font-mono, monospace)",
        value => value,
    }
}

fn get_icon_svg(icon: &str) -> &'static str {
    match icon {
        "home" | "house" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M218.8 103.7l-80-72a16 16 0 0 0-21.6 0l-80 72A16 16 0 0 0 48 131.6V208a16 16 0 0 0 16 16h48v-64h32v64h48a16 16 0 0 0 16-16v-76.4a16 16 0 0 0 10.8-27.9Z"/></svg>"#
        }
        "search" | "magnifying-glass" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M229.7 218.3l-45.1-45.1a92.1 92.1 0 1 0-11.3 11.3l45.1 45.1a8 8 0 0 0 11.3-11.3ZM40 112a72 72 0 1 1 72 72 72.1 72.1 0 0 1-72-72Z"/></svg>"#
        }
        "user" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>"#
        }
        "settings" | "gear-six" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M128 80a48 48 0 1 0 48 48 48.1 48.1 0 0 0-48-48Zm104 48a23.9 23.9 0 0 0-13.5-21.6l-16.9-8.5 1.6-18.8a24 24 0 0 0-33.9-23.8l-17.2 7.6-15.6-10.7a24 24 0 0 0-27 0L93.9 62.9l-17.2-7.6a24 24 0 0 0-33.9 23.8l1.6 18.8-16.9 8.5a24 24 0 0 0 0 43.2l16.9 8.5-1.6 18.8a24 24 0 0 0 33.9 23.8l17.2-7.6 15.6 10.7a24 24 0 0 0 27 0l15.6-10.7 17.2 7.6a24 24 0 0 0 33.9-23.8l-1.6-18.8 16.9-8.5A23.9 23.9 0 0 0 232 128Z"/></svg>"#
        }
        "mail" | "envelope" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M224 48H32a8 8 0 0 0-8 8v136a16 16 0 0 0 16 16h176a16 16 0 0 0 16-16V56a8 8 0 0 0-8-8Zm-96 85.2L52.6 64h150.8Z"/></svg>"#
        }
        "phone" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z"/></svg>"#
        }
        "info" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>"#
        }
        "star" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>"#
        }
        "heart" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>"#
        }
        "cart" | "shopping-cart" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M230.1 67.3A8 8 0 0 0 224 64H48.3L44.1 40.6A16 16 0 0 0 28.3 28H16a8 8 0 0 0 0 16h12.3l29.5 162.4A24 24 0 1 0 96 224h64a24 24 0 1 0 21.3-16H80.7l-4.4-24H184a24 24 0 0 0 23.6-19.7l24.3-90.1a8 8 0 0 0-1.8-6.9Z"/></svg>"#
        }
        "arrow-right" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M221.7 133.7l-72 72a8 8 0 0 1-11.4-11.4L196.7 136H40a8 8 0 0 1 0-16h156.7l-58.4-58.3a8 8 0 0 1 11.4-11.4l72 72a8.1 8.1 0 0 1 0 11.4Z"/></svg>"#
        }
        "arrow-left" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M216 120H59.3l58.4-58.3a8 8 0 0 0-11.4-11.4l-72 72a8.1 8.1 0 0 0 0 11.4l72 72a8 8 0 0 0 11.4-11.4L59.3 136H216a8 8 0 0 0 0-16Z"/></svg>"#
        }
        "caret-right" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="m181.7 133.7-80 80a8 8 0 0 1-11.4-11.4l74.4-74.3-74.4-74.3a8 8 0 0 1 11.4-11.4l80 80a8.1 8.1 0 0 1 0 11.4Z"/></svg>"#
        }
        "calendar-dots" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M208 32h-24v-8a8 8 0 0 0-16 0v8H88v-8a8 8 0 0 0-16 0v8H48a16 16 0 0 0-16 16v160a16 16 0 0 0 16 16h160a16 16 0 0 0 16-16V48a16 16 0 0 0-16-16ZM84 168a12 12 0 1 1 12-12 12 12 0 0 1-12 12Zm44 0a12 12 0 1 1 12-12 12 12 0 0 1-12 12Zm44 0a12 12 0 1 1 12-12 12 12 0 0 1-12 12Zm36-72H48V48h24v8a8 8 0 0 0 16 0v-8h80v8a8 8 0 0 0 16 0v-8h24Z"/></svg>"#
        }
        "download-simple" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M216 144v64a8 8 0 0 1-8 8H48a8 8 0 0 1-8-8v-64a8 8 0 0 1 16 0v56h144v-56a8 8 0 0 1 16 0Zm-93.7 5.7a8 8 0 0 0 11.4 0l40-40a8 8 0 0 0-11.4-11.4L136 124.7V32a8 8 0 0 0-16 0v92.7L93.7 98.3a8 8 0 0 0-11.4 11.4Z"/></svg>"#
        }
        "play-circle" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M128 24a104 104 0 1 0 104 104A104.1 104.1 0 0 0 128 24Zm36.4 110.7-48 32A8 8 0 0 1 104 160V96a8 8 0 0 1 12.4-6.7l48 32a8 8 0 0 1 0 13.4Z"/></svg>"#
        }
        "check-circle" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M128 24a104 104 0 1 0 104 104A104.1 104.1 0 0 0 128 24Zm45.7 85.7-56 56a8 8 0 0 1-11.4 0l-24-24a8 8 0 0 1 11.4-11.4l18.3 18.4 50.3-50.4a8 8 0 0 1 11.4 11.4Z"/></svg>"#
        }
        "plus-circle" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M128 24a104 104 0 1 0 104 104A104.1 104.1 0 0 0 128 24Zm40 112h-32v32a8 8 0 0 1-16 0v-32H88a8 8 0 0 1 0-16h32V88a8 8 0 0 1 16 0v32h32a8 8 0 0 1 0 16Z"/></svg>"#
        }
        "lightning" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M213.9 113.6a8 8 0 0 0-6.9-4.1h-73.5l14.4-80.1a8 8 0 0 0-14.3-6.3l-88 120a8 8 0 0 0 6.4 12.7h73.5l-14.4 80.1a8 8 0 0 0 14.3 6.3l88-120a8 8 0 0 0 .5-8.6Z"/></svg>"#
        }
        "globe" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M128 24a104 104 0 1 0 104 104A104.1 104.1 0 0 0 128 24Zm88 96h-40.4a152.7 152.7 0 0 0-12.4-64.2A88.2 88.2 0 0 1 216 120ZM128 40c10.9 15.8 28.2 46.4 31.5 80h-63C99.8 86.4 117.1 55.8 128 40Zm-35.2 15.8A152.7 152.7 0 0 0 80.4 120H40a88.2 88.2 0 0 1 52.8-64.2ZM40 136h40.4a152.7 152.7 0 0 0 12.4 64.2A88.2 88.2 0 0 1 40 136Zm88 80c-10.9-15.8-28.2-46.4-31.5-80h63c-3.3 33.6-20.6 64.2-31.5 80Zm35.2-15.8a152.7 152.7 0 0 0 12.4-64.2H216a88.2 88.2 0 0 1-52.8 64.2Z"/></svg>"#
        }
        "book-open" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M224 48h-72a32 32 0 0 0-24 10.9A32 32 0 0 0 104 48H32a8 8 0 0 0-8 8v144a8 8 0 0 0 8 8h72a16 16 0 0 1 16 16 8 8 0 0 0 16 0 16 16 0 0 1 16-16h72a8 8 0 0 0 8-8V56a8 8 0 0 0-8-8Z"/></svg>"#
        }
        "chat-circle" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M128 24a104 104 0 0 0-91.8 152.7l-11.9 35.8a16 16 0 0 0 20.2 20.2l35.8-11.9A104 104 0 1 0 128 24Z"/></svg>"#
        }
        "rocket-launch" => {
            r#"<svg viewBox="0 0 256 256" fill="currentColor"><path d="M223.9 32.1a8 8 0 0 0-7.9-7.9c-2.6.1-64.1 2.8-104.5 43.2L88 90.9 61.7 86a16 16 0 0 0-14.2 4.4L20.7 117.2a8 8 0 0 0 4.1 13.5l38.7 7.7 54.1 54.1 7.7 38.7a8 8 0 0 0 13.5 4.1l26.8-26.8a16 16 0 0 0 4.4-14.2l-4.9-26.3 23.5-23.5c40.4-40.4 43.1-101.9 43.2-104.5ZM164 92a20 20 0 1 1 20 20 20 20 0 0 1-20-20Z"/></svg>"#
        }
        _ => "",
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
        "arrow-up" | "up" | "↑" => "↑",
        "arrow-down" | "down" | "↓" => "↓",
        "check" | "checkmark" | "✓" => "✓",
        "cross" | "x" | "✗" => "✕",
        "star" | "⭐" => "⭐",
        "heart" | "❤️" => "❤️",
        "rocket" | "🚀" => "🚀",
        "sparkles" | "sparkle" | "✨" => "✨",
        "fire" | "hot" | "🔥" => "🔥",
        "lightning" | "bolt" | "zap" | "⚡" => "⚡",
        "gift" | "present" | "🎁" => "🎁",
        "phone" | "call" | "📞" => "📞",
        "email" | "mail" | "✉️" => "✉️",
        "download" | "⬇️" => "⬇️",
        "upload" | "⬆️" => "⬆️",
        "play" | "▶️" => "▶️",
        "pause" | "⏸️" => "⏸️",
        "stop" | "⏹️" => "⏹️",
        "search" | "🔍" => "🔍",
        "settings" | "⚙️" => "⚙️",
        "user" | "👤" => "👤",
        "users" | "👥" => "👥",
        "home" | "🏠" => "🏠",
        "info" | "ℹ️" => "ℹ️",
        "warning" | "⚠️" => "⚠️",
        "error" | "❌" => "❌",
        "success" | "✅" => "✅",
        "loading" | "⏳" => "⏳",
        "refresh" | "🔄" => "🔄",
        "menu" | "☰" => "☰",
        "close" | "✕" => "✕",
        _ => return s.to_string(),
    }
    .to_string()
}
bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod icon_image_position_tests {
    use super::*;

    #[test]
    fn image_icon_crop_is_clamped_and_keeps_a_separate_frame() {
        let item = serde_json::json!({
            "icon": "/icon.svg", "icon_type": "image", "icon_image_scale": 900,
            "icon_image_focus_x": -20, "icon_image_focus_y": 75.25
        });
        let html = Component::render(item.to_string(), "{}".into());
        assert!(html.contains("class=\"card__icon-image-frame\""));
        assert!(html.contains("--card-icon-image-scale: 4"));
        assert!(html.contains("--card-icon-image-position-x: 0%"));
        assert!(html.contains("--card-icon-image-position-y: 75.25%"));
        assert!(html.contains("src=\"/icon.svg\""));
    }
}

#[cfg(test)]
mod card_image_fit_tests {
    use super::*;

    #[test]
    fn card_images_default_to_cover() {
        let html = Component::render(
            r#"{"image":"/wide.jpg","image_position":"top"}"#.into(),
            "{}".into(),
        );
        assert!(html.contains("card--img-fit-cover"));
    }

    #[test]
    fn card_images_can_use_contain_in_regular_and_background_positions() {
        for position in ["top", "background"] {
            let data = serde_json::json!({
                "image": "/wide.jpg",
                "image_position": position,
                "image_fit": "contain"
            });
            let html = Component::render(data.to_string(), "{}".into());
            assert!(html.contains("card--img-fit-contain"));
        }
    }
}
