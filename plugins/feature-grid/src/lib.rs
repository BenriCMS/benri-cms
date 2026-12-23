#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{adaptive_background,escape_attr, escape_html, size_to_css, spacing_to_css, ClassBuilder, StyleBuilder};
use serde::Deserialize;

struct Component;

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct FeatureItem {
    icon: String,           // emoji, icon class, or SVG
    icon_image_scale: Option<f64>,
    icon_image_focus_x: Option<f64>,
    icon_image_focus_y: Option<f64>,
    icon_type: String,      // "emoji", "class", "svg", "image"
    image: String,
    image_alt: String,
    image_scale: Option<f64>,
    image_focus_x: Option<f64>,
    image_focus_y: Option<f64>,
    title: String,
    title_color: String,
    title_font_family: String,
    title_text_decoration: Vec<String>,
    description: String,
    description_color: String,
    description_font_family: String,
    description_text_decoration: Vec<String>,
    link_url: String,
    link_text: String,
    link_color: String,
    link_font_family: String,
    link_text_decoration: Vec<String>,
    element_order: Vec<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct FeatureGridData {
    // Section content
    section_title: String,
    section_subtitle: String,
    section_description: String,
    section_title_color: String,
    section_subtitle_color: String,
    section_description_color: String,
    element_order: Vec<String>,
    card_element_order: Vec<String>,
    
    // Features array
    features: Vec<FeatureItem>,
    
    // Layout
    columns: String,            // "2", "3", "4", "auto"
    variant: String,            // "cards", "icons-large", "inline", "minimal"
    alignment: String,          // "left", "center", "right"
    
    // Spacing
    gap: String,                // "sm", "md", "lg", "xl"
    incomplete_row: String,     // "start", "center", "stretch", "space"
    padding_top: String,
    padding_bottom: String,
    padding_horizontal: String,
    
    // Background
    background_type: String,    // "color", "gradient", "none"
    background_color: String,
    background_gradient: String,
    
    // Card styling (for cards variant)
    card_style: String,         // "elevated", "bordered", "flat"
    card_hover: bool,
    card_hover_effect: String,
    card_background_color: String,
    card_background_light_explicit: bool,
    card_padding: String,
    card_border_color: String,
    card_border_width: String,
    card_border_radius: String,
    card_shadow_size: String,
    card_shadow_color: String,
    
    // Icon styling
    icon_size: String,          // "sm", "md", "lg", "xl"
    icon_color: String,
    icon_background: bool,
    icon_background_color: String,
    
    // Typography
    title_size: String,         // "sm", "md", "lg"
    text_color: String,
    
    // Effects
    animate: bool,              // scroll-triggered animations
    stagger_delay: bool,        // staggered animation for each item
    
    // Extra CSS class
    custom_class: String,
}

fn image_style(feature: &FeatureItem) -> String {
    StyleBuilder::new()
        .var(
            "--feature-image-scale",
            &format!("{}", feature.image_scale.unwrap_or(100.0).clamp(100.0, 400.0) / 100.0),
        )
        .var(
            "--feature-image-position-x",
            &format!("{}%", feature.image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)),
        )
        .var(
            "--feature-image-position-y",
            &format!("{}%", feature.image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)),
        )
        .build_attr()
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let grid: FeatureGridData = match serde_json::from_str(&data) {
            Ok(g) => g,
            Err(_) => FeatureGridData::default(),
        };
        
        // ── Classes ──────────────────────────────────────────────────────
        // Only structural/state classes — not one-value-to-one-class mappings.
        let classes = ClassBuilder::new("feature-grid")
            // Columns (structural — affects layout)
            .add_if(grid.columns == "2", "feature-grid--cols-2")
            .add_if(grid.columns == "3", "feature-grid--cols-3")
            .add_if(grid.columns == "4", "feature-grid--cols-4")
            .add_if(grid.columns == "auto", "feature-grid--cols-auto")
            // Variant (structural — affects rendering)
            .add_if(grid.variant == "cards", "feature-grid--variant-cards")
            .add_if(grid.variant == "icons-large", "feature-grid--variant-icons-large")
            .add_if(grid.variant == "inline", "feature-grid--variant-inline")
            .add_if(grid.variant == "minimal", "feature-grid--variant-minimal")
            // Alignment (structural — affects layout)
            .add_if(grid.alignment == "left", "feature-grid--align-left")
            .add_if(grid.alignment == "center", "feature-grid--align-center")
            .add_if(grid.alignment == "right", "feature-grid--align-right")
            // Incomplete row alignment (structural — affects layout)
            .add_if(grid.incomplete_row == "center", "feature-grid--lastrow-center")
            .add_if(grid.incomplete_row == "end", "feature-grid--lastrow-end")
            .add_if(grid.incomplete_row == "stretch", "feature-grid--lastrow-stretch")
            .add_if(grid.incomplete_row == "space", "feature-grid--lastrow-space")
            // Background type (structural — affects rendering)
            .add_if(grid.background_type == "color", "feature-grid--bg-color")
            .add_if(grid.background_color.starts_with("light-dark(") || grid.background_color.starts_with("var(--cms-only-dark,"), "feature-grid--custom-appearance")
            .add_if(grid.background_type == "gradient", "feature-grid--bg-gradient")
            .add_if(grid.background_type == "none", "feature-grid--bg-none")
            // Card style (structural — affects rendering)
            .add_if((grid.variant == "cards" || grid.variant.is_empty()) && grid.card_style == "elevated", "feature-grid--cards-elevated")
            .add_if((grid.variant == "cards" || grid.variant.is_empty()) && grid.card_style == "bordered", "feature-grid--cards-bordered")
            .add_if((grid.variant == "cards" || grid.variant.is_empty()) && grid.card_style == "flat", "feature-grid--cards-flat")
            // Card hover (state)
            .add_if(grid.card_hover, "feature-grid--hover")
            // Icon background (state)
            .add_if(grid.icon_background, "feature-grid--icon-bg")
            // Animation (state)
            .add_if(grid.animate, "feature-grid--animate")
            .add_if(grid.stagger_delay, "feature-grid--stagger")
            // Custom class
            .add_if(!grid.custom_class.is_empty(), &escape_attr(&grid.custom_class))
            .build();

        // ── Styles (CSS custom properties) ───────────────────────────────
        // Value-based properties are set as CSS vars. The theme CSS reads them
        // via var(--fg-*, fallback). Adding a new value requires ZERO changes
        // to CSS — only Rust.
        let mut style = StyleBuilder::new();

        // Padding
        if !grid.padding_top.is_empty() {
            style = style.var("--fg-pt", &spacing_to_css(&grid.padding_top));
        }
        if !grid.padding_bottom.is_empty() {
            style = style.var("--fg-pb", &spacing_to_css(&grid.padding_bottom));
        }
        if !grid.padding_horizontal.is_empty() {
            let padding_h = spacing_to_css(&grid.padding_horizontal);
            style = style.var("--fg-px", &padding_h);
        }

        // Background
        match grid.background_type.as_str() {
            "color" if !grid.background_color.is_empty() => {
                style = style.var("--fg-bg-color", &adaptive_background(&grid.background_color));
            }
            "gradient" if !grid.background_gradient.is_empty() => {
                style = style.raw(&format!("background: {}", escape_attr(&adaptive_background(&grid.background_gradient))));
            }
            _ => {}
        }

        // Text color
        if !grid.text_color.is_empty() {
            style = style.var("--fg-color", &grid.text_color);
            // Also set directly as CSS property for shadow DOM compatibility
            style = style.prop("color", &grid.text_color);
        }

        // Gap
        if !grid.gap.is_empty() {
            style = style.var("--fg-gap", &spacing_to_css(&grid.gap));
        }

        // Icon size
        if !grid.icon_size.is_empty() && grid.icon_size != "auto" {
            style = style.var("--fg-icon-size", size_to_css(&grid.icon_size));
        }

        // Icon color
        if !grid.icon_color.is_empty() {
            style = style.var("--fg-icon-color", &grid.icon_color);
        }

        // Icon background color
        if grid.icon_background && !grid.icon_background_color.is_empty() {
            style = style.var("--fg-icon-bg-color", &adaptive_background(&grid.icon_background_color));
        }

        // Title size
        if !grid.title_size.is_empty() && grid.title_size != "auto" {
            style = style.var("--fg-title-size", size_to_css(&grid.title_size));
        }

        // Section title color
        if !grid.section_title_color.is_empty() {
            style = style.var("--fg-section-title-color", &grid.section_title_color);
        }

        // Section subtitle color
        if !grid.section_subtitle_color.is_empty() {
            style = style.var("--fg-section-subtitle-color", &grid.section_subtitle_color);
        }

        // Section description color
        if !grid.section_description_color.is_empty() {
            style = style.var("--fg-section-description-color", &grid.section_description_color);
        }

        let style_attr = style.build_attr();
        
        // Render the saved section order, preserving the existing header and grid wrappers
        // for consecutive elements of the same kind.
        let mut ordered_parts = Vec::new();
        let mut header_parts = Vec::new();
        let mut feature_parts = Vec::new();
        let flush_header = |ordered: &mut Vec<String>, parts: &mut Vec<String>| {
            if !parts.is_empty() {
                ordered.push(format!(
                    r#"<header class="feature-grid__header">{}</header>"#,
                    parts.join("")
                ));
                parts.clear();
            }
        };
        let flush_features = |ordered: &mut Vec<String>, parts: &mut Vec<String>| {
            if !parts.is_empty() {
                ordered.push(format!(
                    r#"<div class="feature-grid__items">{}</div>"#,
                    parts.join("")
                ));
                parts.clear();
            }
        };

        for key in normalized_element_order(&grid) {
            if let Some(index) = key.strip_prefix("feature:").and_then(|value| value.parse::<usize>().ok()) {
                flush_header(&mut ordered_parts, &mut header_parts);
                if let Some(feature) = grid.features.get(index) {
                    feature_parts.push(render_feature_item(feature, index, &grid));
                }
            } else {
                flush_features(&mut ordered_parts, &mut feature_parts);
                if let Some(html) = render_section_element(&key, &grid) {
                    header_parts.push(html);
                }
            }
        }
        flush_header(&mut ordered_parts, &mut header_parts);
        flush_features(&mut ordered_parts, &mut feature_parts);
        
        // Build scroll animation script (only if animate is enabled)
        let script_html = if grid.animate {
            r#"<script>(function(){if(typeof IntersectionObserver==='undefined')return;var grids=document.querySelectorAll('.feature-grid--animate:not(.feature-grid--visible)');var observer=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(entry.isIntersecting){entry.target.classList.add('feature-grid--visible');observer.unobserve(entry.target);}});},{threshold:0.15,rootMargin:'0px 0px -50px 0px'});grids.forEach(function(g){observer.observe(g);});}());</script>"#
        } else {
            ""
        };
        
        // Assemble final HTML
        format!(
            r#"<section class="{}"{} data-animate="fade-up"><div class="feature-grid__container">{}{}</div></section>{}"#,
            escape_attr(&classes),
            style_attr,
            ordered_parts.join(""),
            "",
            script_html
        )
    }
}

fn default_element_order(grid: &FeatureGridData) -> Vec<String> {
    let mut order = vec![
        "subtitle".to_string(),
        "title".to_string(),
        "description".to_string(),
    ];
    for index in 0..grid.features.len() {
        order.push(format!("feature:{}", index));
    }
    order
}

fn normalized_element_order(grid: &FeatureGridData) -> Vec<String> {
    let visible = default_element_order(grid);
    let mut order = Vec::new();
    for key in &grid.element_order {
        if visible.contains(key) && !order.contains(key) {
            order.push(key.clone());
        }
    }
    for key in visible {
        if !order.contains(&key) {
            order.push(key);
        }
    }
    order
}

fn render_section_element(key: &str, grid: &FeatureGridData) -> Option<String> {
    match key {
        "subtitle" if !grid.section_subtitle.is_empty() => Some(format!(
            r#"<span class="feature-grid__subtitle" data-feature-grid-element-key="subtitle">{}</span>"#,
            escape_html(&grid.section_subtitle)
        )),
        "title" if !grid.section_title.is_empty() => Some(format!(
            r#"<h2 class="feature-grid__title" data-feature-grid-element-key="title">{}</h2>"#,
            escape_html(&grid.section_title)
        )),
        "description" if !grid.section_description.is_empty() => Some(format!(
            r#"<p class="feature-grid__description" data-feature-grid-element-key="description">{}</p>"#,
            escape_html(&grid.section_description)
        )),
        _ => None,
    }
}

fn normalized_feature_element_order(feature: &FeatureItem, shared_order: &[String]) -> Vec<String> {
    let mut visible = vec!["icon", "title", "description", "link"];
    if !feature.image.is_empty()
        || feature.element_order.iter().any(|key| key == "image")
        || shared_order.iter().any(|key| key == "image")
    {
        visible.insert(1, "image");
    }
    let mut order = Vec::new();
    let saved_order = if shared_order.is_empty() {
        &feature.element_order
    } else {
        shared_order
    };
    for key in saved_order {
        if visible.contains(&key.as_str()) && !order.contains(key) {
            order.push(key.clone());
        }
    }
    for key in visible {
        if !order.iter().any(|saved| saved == key) {
            order.push(key.to_string());
        }
    }
    order
}

fn render_feature_item(feature: &FeatureItem, index: usize, grid: &FeatureGridData) -> String {
    let shared_order = if grid.card_element_order.is_empty() {
        grid.features
            .first()
            .map(|item| item.element_order.as_slice())
            .unwrap_or(&[])
    } else {
        grid.card_element_order.as_slice()
    };
    let text_style_attr = |color: &str, font: &str, decoration: &[String]| {
        let mut style = StyleBuilder::new();
        if !color.is_empty() {
            style = style.prop("color", color);
        }
        if !font.is_empty() && font != "inherit" {
            style = style.prop("font-family", font);
        }
        if decoration.iter().any(|value| value == "underline") {
            style = style.prop("text-decoration", "underline");
        }
        if decoration.iter().any(|value| value == "bold") {
            style = style.prop("font-weight", "700");
        }
        if decoration.iter().any(|value| value == "italic") {
            style = style.prop("font-style", "italic");
        }
        style.build_attr()
    };
    // Icon HTML
    let icon_html = if !feature.icon.is_empty() {
        let icon_type = if feature.icon_type.is_empty() { "emoji" } else { &feature.icon_type };
        
        let icon_content = match icon_type {
            "emoji" => {
                // Convert shortcodes to emoji if needed
                let emoji = shortcode_to_emoji(&feature.icon);
                escape_html(&emoji)
            }
            "class" => format!(r#"<i class="{}"></i>"#, escape_attr(&feature.icon)),
            "svg" => feature.icon.clone(),
            "image" => format!(
                r#"<span class="feature-grid__icon-image-frame"{}><img src="{}" alt="" class="feature-grid__icon-image" loading="lazy" /></span>"#,
                StyleBuilder::new()
                    .var("--feature-icon-image-scale", &format!("{}", feature.icon_image_scale.unwrap_or(100.0).clamp(100.0, 400.0) / 100.0))
                    .var("--feature-icon-image-position-x", &format!("{}%", feature.icon_image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)))
                    .var("--feature-icon-image-position-y", &format!("{}%", feature.icon_image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)))
                    .build_attr(),
                escape_attr(&feature.icon)
            ),
            _ => escape_html(&feature.icon),
        };
        
        // Icon colors are handled via CSS custom properties in container style
        format!(
            r#"<div class="feature-grid__icon-wrapper" data-feature-grid-item-element-key="icon"><span class="feature-grid__icon">{}</span></div>"#,
            icon_content
        )
    } else {
        String::new()
    };

    let image_html = if normalized_feature_element_order(feature, shared_order)
        .iter()
        .any(|key| key == "image")
    {
        if feature.image.is_empty() {
            r#"<div class="feature-grid__item-image-wrap" data-feature-grid-item-element-key="image"><div class="feature-grid__item-image-placeholder" aria-label="Add an image">🖼️</div></div>"#.to_string()
        } else {
            format!(
                r#"<div class="feature-grid__item-image-wrap" data-feature-grid-item-element-key="image"{}><img src="{}" alt="{}" class="feature-grid__item-image" loading="lazy" /></div>"#,
                image_style(feature),
                escape_attr(&feature.image),
                escape_attr(&feature.image_alt)
            )
        }
    } else {
        String::new()
    };
    
    // Title HTML
    let title_html = if !feature.title.is_empty() {
        format!(
            r#"<h3 class="feature-grid__item-title" data-feature-grid-item-element-key="title"{}>{}</h3>"#,
            text_style_attr(&feature.title_color, &feature.title_font_family, &feature.title_text_decoration),
            escape_html(&feature.title)
        )
    } else {
        String::new()
    };
    
    // Description HTML
    let description_html = if !feature.description.is_empty() {
        format!(
            r#"<p class="feature-grid__item-description" data-feature-grid-item-element-key="description"{}>{}</p>"#,
            text_style_attr(&feature.description_color, &feature.description_font_family, &feature.description_text_decoration),
            escape_html(&feature.description)
        )
    } else {
        String::new()
    };
    
    // Link HTML
    let link_html = if !feature.link_url.is_empty() {
        let link_text = if feature.link_text.is_empty() {
            "Learn more"
        } else {
            &feature.link_text
        };
        format!(
            r#"<a href="{}" class="feature-grid__item-link" data-feature-grid-item-element-key="link"{}><span>{}</span><svg class="feature-grid__item-link-arrow" width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></a>"#,
            escape_attr(&feature.link_url),
            text_style_attr(&feature.link_color, &feature.link_font_family, &feature.link_text_decoration),
            escape_html(link_text)
        )
    } else {
        String::new()
    };
    
    let item_classes = ClassBuilder::new("feature-grid__item")
        .add_if(grid.card_background_light_explicit, "feature-grid__item--explicit-light-background")
        .add_if(grid.card_hover && grid.card_hover_effect == "none", "feature-grid__item--hover-none")
        .add_if(grid.card_hover && grid.card_hover_effect == "lift", "feature-grid__item--hover-lift")
        .add_if(grid.card_hover && grid.card_hover_effect == "scale", "feature-grid__item--hover-scale")
        .add_if(grid.card_shadow_size == "none", "feature-grid__item--shadow-none")
        .add_if(grid.card_shadow_size == "sm", "feature-grid__item--shadow-sm")
        .add_if(grid.card_shadow_size == "md", "feature-grid__item--shadow-md")
        .add_if(grid.card_shadow_size == "lg", "feature-grid__item--shadow-lg")
        .add_if(grid.card_shadow_size == "xl", "feature-grid__item--shadow-xl")
        .build();
    let mut item_style = StyleBuilder::new();
    if grid.stagger_delay {
        item_style = item_style.var("--stagger-delay", &index.to_string());
    }
    if !grid.card_background_color.is_empty() {
        item_style = item_style.prop("background", &adaptive_background(&grid.card_background_color));
        // Preserve the legacy workflow baseline only until the light background
        // is explicitly edited. A color value alone cannot identify author intent.
        let unedited_projection = !grid.card_background_light_explicit
            && cms_plugin_utils::is_projected_color(&grid.card_background_color);
        if grid.card_background_color.starts_with("var(--cms-only-dark,") || unedited_projection {
            item_style = item_style.var("--fg-appearance-background", &grid.card_background_color);
        }
    }
    if !grid.card_padding.is_empty() {
        item_style = item_style.prop("padding", &spacing_to_css(&grid.card_padding));
    }
    if !grid.card_border_color.is_empty() {
        item_style = item_style.prop("border-color", &grid.card_border_color);
        item_style = item_style.prop("border-style", "solid");
    }
    let border_width = match grid.card_border_width.as_str() {
        "none" => Some("0"),
        "thin" => Some("1px"),
        "normal" => Some("2px"),
        "thick" => Some("4px"),
        _ => None,
    };
    if let Some(width) = border_width {
        item_style = item_style.prop("border-width", width);
        if width != "0" {
            item_style = item_style.prop("border-style", "solid");
        }
    }
    let border_radius = match grid.card_border_radius.as_str() {
        "none" => Some("0"),
        "sm" => Some("0.375rem"),
        "md" => Some("0.5rem"),
        "lg" => Some("0.75rem"),
        "xl" => Some("1rem"),
        "2xl" => Some("1.5rem"),
        _ => None,
    };
    if let Some(radius) = border_radius {
        item_style = item_style.prop("border-radius", radius);
    }
    if !grid.card_shadow_color.is_empty() {
        item_style = item_style.var("--fg-item-shadow-color", &grid.card_shadow_color);
    }
    let item_style_attr = item_style.build_attr();
    
    let mut ordered_content = Vec::new();
    let mut copy_parts = Vec::new();
    let flush_copy = |ordered: &mut Vec<String>, copy: &mut Vec<String>| {
        if !copy.is_empty() {
            ordered.push(format!(
                r#"<div class="feature-grid__item-copy">{}</div>"#,
                copy.join("")
            ));
            copy.clear();
        }
    };
    for key in normalized_feature_element_order(feature, shared_order) {
        if key == "icon" {
            flush_copy(&mut ordered_content, &mut copy_parts);
            if !icon_html.is_empty() {
                ordered_content.push(icon_html.clone());
            }
        } else if key == "image" {
            flush_copy(&mut ordered_content, &mut copy_parts);
            if !image_html.is_empty() {
                ordered_content.push(image_html.clone());
            }
        } else {
            let html = match key.as_str() {
                "title" => &title_html,
                "description" => &description_html,
                "link" => &link_html,
                _ => continue,
            };
            if !html.is_empty() {
                copy_parts.push(html.clone());
            }
        }
    }
    flush_copy(&mut ordered_content, &mut copy_parts);
    let content_html = ordered_content.join("");
    
    format!(
        r#"<article class="{}" data-index="{}" data-feature-grid-element-key="feature:{}"{} data-animate-item="fade-up"><div class="feature-grid__item-content">{}</div></article>"#,
        item_classes,
        index,
        index,
        item_style_attr,
        content_html
    )
}

/// Convert common shortcodes to emoji
fn shortcode_to_emoji(s: &str) -> String {
    // If it's already an emoji (starts with non-ASCII), return as-is
    if s.chars().next().map(|c| !c.is_ascii()).unwrap_or(false) {
        return s.to_string();
    }
    
    // Remove colons if present (e.g., ":heart:" -> "heart")
    let key = s.trim_matches(':').to_lowercase();
    
    // Common shortcodes mapping
    match key.as_str() {
        // Objects & Symbols
        "star" | "stars" => "⭐",
        "heart" | "love" => "❤️",
        "fire" | "hot" => "🔥",
        "rocket" => "🚀",
        "lightning" | "bolt" | "zap" => "⚡",
        "check" | "checkmark" | "tick" => "✅",
        "sparkles" | "sparkle" => "✨",
        "gem" | "diamond" => "💎",
        "trophy" | "award" => "🏆",
        "medal" | "gold" => "🥇",
        "target" | "bullseye" => "🎯",
        "clock" | "time" => "⏰",
        "calendar" | "date" => "📅",
        "bell" | "notification" => "🔔",
        "lock" | "secure" | "security" => "🔒",
        "unlock" | "open" => "🔓",
        "key" => "🔑",
        "shield" | "protect" => "🛡️",
        "tools" | "settings" | "wrench" => "🔧",
        "gear" | "cog" => "⚙️",
        "chart" | "graph" | "analytics" => "📊",
        "money" | "dollar" | "cash" => "💰",
        "credit" | "card" | "payment" => "💳",
        "gift" | "present" => "🎁",
        "package" | "box" => "📦",
        "email" | "mail" | "envelope" => "✉️",
        "phone" | "call" => "📞",
        "mobile" | "smartphone" => "📱",
        "laptop" | "computer" => "💻",
        "cloud" => "☁️",
        "sun" | "sunny" => "☀️",
        "moon" => "🌙",
        "earth" | "globe" | "world" => "🌍",
        "link" | "chain" => "🔗",
        "pin" | "location" | "map" => "📍",
        "home" | "house" => "🏠",
        "building" | "office" => "🏢",
        // People & Actions
        "user" | "person" => "👤",
        "users" | "people" | "team" => "👥",
        "handshake" | "deal" => "🤝",
        "thumbsup" | "like" | "thumb" => "👍",
        "clap" | "applause" => "👏",
        "wave" | "hello" | "hi" => "👋",
        "muscle" | "strong" | "strength" => "💪",
        "brain" | "mind" | "smart" => "🧠",
        "eyes" | "view" | "see" => "👀",
        "speech" | "talk" | "chat" => "💬",
        "idea" | "bulb" | "lightbulb" => "💡",
        // Nature & Animals
        "tree" | "nature" => "🌳",
        "leaf" | "eco" | "green" => "🌿",
        "flower" | "bloom" => "🌸",
        "rainbow" => "🌈",
        // Arrows & Directions
        "arrow" | "right" | "next" => "→",
        "up" | "increase" | "growth" => "📈",
        "down" | "decrease" => "📉",
        // Numbers & Letters
        "one" | "1" => "1️⃣",
        "two" | "2" => "2️⃣",
        "three" | "3" => "3️⃣",
        "four" | "4" => "4️⃣",
        "five" | "5" => "5️⃣",
        // Status
        "new" | "badge" => "🆕",
        "free" => "🆓",
        "info" | "information" => "ℹ️",
        "warning" | "alert" => "⚠️",
        "error" | "x" | "cross" => "❌",
        "question" | "help" => "❓",
        // Default: return original if no match
        _ => return s.to_string(),
    }.to_string()
}
bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod image_position_tests {
    use super::*;

    #[test]
    fn image_crop_is_scoped_and_clamped_without_losing_content() {
        let html = Component::render(serde_json::json!({"features": [
            {"title": "Before", "cell_type": "text"},
            {"image": "/photo.jpg", "image_alt": "A photo", "image_scale": 900,
             "image_focus_x": -20, "image_focus_y": 75.25, "title": "With photo"},
            {"image": "/second.jpg", "image_alt": "Default photo"}
        ]}).to_string(), "{}".into());
        assert!(html.contains("--feature-image-scale: 4"));
        assert!(html.contains("--feature-image-position-x: 0%"));
        assert!(html.contains("--feature-image-position-y: 75.25%"));
        assert!(html.contains("--feature-image-scale: 1"));
        assert!(html.contains("--feature-image-position-x: 50%"));
        assert!(html.contains("alt=\"A photo\""));
        assert!(html.contains("Before"));
        assert!(html.contains("With photo"));
        assert!(html.contains("data-index=\"1\""));
    }
}

#[cfg(test)]
mod icon_image_position_tests {
    use super::*;

    #[test]
    fn image_icon_crop_is_clamped_and_keeps_a_separate_frame() {
        let item = serde_json::json!({
            "icon": "/icon.svg", "icon_type": "image", "icon_image_scale": 900,
            "icon_image_focus_x": -20, "icon_image_focus_y": 75.25
        });
        let html = Component::render(serde_json::json!({"features": [item]}).to_string(), "{}".into());
        assert!(html.contains("class=\"feature-grid__icon-image-frame\""));
        assert!(html.contains("--feature-icon-image-scale: 4"));
        assert!(html.contains("--feature-icon-image-position-x: 0%"));
        assert!(html.contains("--feature-icon-image-position-y: 75.25%"));
        assert!(html.contains("src=\"/icon.svg\""));
    }
}

#[cfg(test)]
mod appearance_surface_tests {
    #[test]
    fn dark_only_card_background_exposes_theme_hook_without_changing_background() {
        let color = "var(--cms-only-dark, revert-layer) var(--cms-only-light, #123456)";
        let html = Component::render(serde_json::json!({"card_background_color":color,"features":[{"title":"A"}]}).to_string(), "{}".into());
        assert!(html.contains(&format!("background: {color}")));
        assert!(html.contains(&format!("--fg-appearance-background: {color}")));
        for color in ["", "#abcdef"] {
            let html = Component::render(serde_json::json!({"card_background_color":color,"features":[{"title":"A"}]}).to_string(), "{}".into());
            assert!(!html.contains("--fg-appearance-background"));
        }
    }

    #[test]
    fn unedited_projected_cards_expose_transparent_light_baseline_hook() {
        for light in ["#ffffff", "#FFFFFF", "#fff", "white", "#ffffffff", "#abcdef"] {
            let color = format!("light-dark({light}, #123456)");
            let html = Component::render(serde_json::json!({"card_background_color":color,"features":[{"title":"A"}]}).to_string(), "{}".into());
            assert!(html.contains(&format!("--fg-appearance-background: {color}")));
            assert!(html.contains(&format!("background: {color}")));
        }
        let html = Component::render(serde_json::json!({"card_background_color":"#ffffff","features":[{"title":"A"}]}).to_string(), "{}".into());
        assert!(!html.contains("--fg-appearance-background"));
    }

    #[test]
    fn explicit_light_white_is_distinct_from_legacy_white_and_dark_only() {
        for color in ["#ffffff", "light-dark(#ffffff, #123456)", "light-dark(#ffffff, #ffffff)", "light-dark(#abcdef, #123456)"] {
            let html = Component::render(serde_json::json!({"card_background_color":color,"card_background_light_explicit":true,"features":[{"title":"A"}]}).to_string(), "{}".into());
            assert!(html.contains("feature-grid__item--explicit-light-background"));
            assert!(!html.contains("--fg-appearance-background"));
        }
        let legacy = Component::render(serde_json::json!({"card_background_color":"#ffffff","features":[{"title":"A"}]}).to_string(), "{}".into());
        assert!(!legacy.contains("feature-grid__item--explicit-light-background"));
        let dark_only = Component::render(serde_json::json!({"card_background_color":"var(--cms-only-dark, revert-layer) var(--cms-only-light, #123456)","features":[{"title":"A"}]}).to_string(), "{}".into());
        assert!(!dark_only.contains("feature-grid__item--explicit-light-background"));
        assert!(dark_only.contains("--fg-appearance-background"));
    }

    use super::*;
    #[test]
    fn neutral_gradients_and_cards_adapt_while_custom_colors_remain() {
        let html = Component::render(serde_json::json!({"background_type":"gradient","background_gradient":"linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%)","card_background_color":"#ffffff","features":[{"title":"A feature"}]}).to_string(), "{}".into());
        assert!(html.contains("var(--cms-dark-surface-elevated, #ffffff)"));
        assert!(html.contains("var(--cms-dark-surface, #f1f5f9)"));
        assert!(html.contains("background: var(--cms-dark-surface-elevated, #ffffff)"));
        let branded = Component::render(serde_json::json!({"background_type":"color","background_color":"#146c4c","features":[]}).to_string(), "{}".into());
        assert!(branded.contains("--fg-bg-color: #146c4c"));
        assert!(!branded.contains("feature-grid--custom-appearance"));
        let explicit = Component::render(serde_json::json!({"background_type":"color","background_color":"light-dark(#ffffff, #123456)","features":[]}).to_string(), "{}".into());
        assert!(explicit.contains("feature-grid--custom-appearance"));
        assert!(explicit.contains("--fg-bg-color: light-dark(#ffffff, #123456)"));
        let dark_only = Component::render(serde_json::json!({"background_type":"color","background_color":"var(--cms-only-dark, revert-layer) var(--cms-only-light, #123456)","features":[]}).to_string(), "{}".into());
        assert!(dark_only.contains("feature-grid--custom-appearance"));
        assert!(dark_only.contains("--fg-bg-color: var(--cms-only-dark, revert-layer) var(--cms-only-light, #123456)"));
    }
}
