#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{
    ClassBuilder, StyleBuilder, escape_attr, escape_html, heading_size_to_css, size_to_css,
    spacing_to_css, weight_to_css,
};
use serde::{Deserialize, Deserializer};

struct Component;

#[derive(Deserialize, Default)]
#[serde(default)]
struct LayoutElement {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    children: Vec<String>,
    columns: u8,
    justify: String,
}

// ===== Data Structures =====

#[derive(Default, Clone)]
struct LinkItem {
    label: String,
    url: String,
    target: String,
    icon: String,
}

impl<'de> Deserialize<'de> for LinkItem {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        use serde::de::{self, MapAccess, Visitor};

        struct LinkItemVisitor;

        impl<'de> Visitor<'de> for LinkItemVisitor {
            type Value = LinkItem;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str("a string or an object")
            }

            fn visit_str<E>(self, value: &str) -> Result<LinkItem, E>
            where
                E: de::Error,
            {
                Ok(LinkItem {
                    label: value.to_string(),
                    url: "#".to_string(),
                    ..Default::default()
                })
            }

            fn visit_map<M>(self, mut map: M) -> Result<LinkItem, M::Error>
            where
                M: MapAccess<'de>,
            {
                let mut item = LinkItem::default();

                while let Some(key) = map.next_key::<String>()? {
                    match key.as_str() {
                        "label" => item.label = map.next_value()?,
                        "url" => item.url = map.next_value()?,
                        "target" => item.target = map.next_value()?,
                        "icon" => item.icon = map.next_value()?,
                        _ => {
                            let _ = map.next_value::<serde::de::IgnoredAny>()?;
                        }
                    }
                }

                Ok(item)
            }
        }

        deserializer.deserialize_any(LinkItemVisitor)
    }
}

#[derive(Default, Clone)]
struct LinkColumn {
    title: String,
    title_font_family: String,
    title_text_decoration: Vec<String>,
    title_color: String,
    links: Vec<LinkItem>,
}

impl<'de> Deserialize<'de> for LinkColumn {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        use serde::de::{MapAccess, Visitor};

        struct LinkColumnVisitor;

        impl<'de> Visitor<'de> for LinkColumnVisitor {
            type Value = LinkColumn;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str("an object with title and links")
            }

            fn visit_map<M>(self, mut map: M) -> Result<LinkColumn, M::Error>
            where
                M: MapAccess<'de>,
            {
                let mut column = LinkColumn::default();

                while let Some(key) = map.next_key::<String>()? {
                    match key.as_str() {
                        "title" => column.title = map.next_value()?,
                        "title_font_family" => column.title_font_family = map.next_value()?,
                        "title_text_decoration" => {
                            column.title_text_decoration = map.next_value()?
                        }
                        "title_color" => column.title_color = map.next_value()?,
                        "links" => column.links = map.next_value()?,
                        _ => {
                            let _ = map.next_value::<serde::de::IgnoredAny>()?;
                        }
                    }
                }

                Ok(column)
            }
        }

        deserializer.deserialize_any(LinkColumnVisitor)
    }
}

#[derive(Default, Clone)]
struct SocialLink {
    platform: String,
    url: String,
}

impl<'de> Deserialize<'de> for SocialLink {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        use serde::de::{self, MapAccess, Visitor};

        struct SocialLinkVisitor;

        impl<'de> Visitor<'de> for SocialLinkVisitor {
            type Value = SocialLink;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str("a string or an object")
            }

            fn visit_str<E>(self, value: &str) -> Result<SocialLink, E>
            where
                E: de::Error,
            {
                if value.starts_with("http") {
                    Ok(SocialLink {
                        platform: String::new(),
                        url: value.to_string(),
                    })
                } else {
                    Ok(SocialLink {
                        platform: value.to_string(),
                        url: String::new(),
                    })
                }
            }

            fn visit_map<M>(self, mut map: M) -> Result<SocialLink, M::Error>
            where
                M: MapAccess<'de>,
            {
                let mut item = SocialLink::default();

                while let Some(key) = map.next_key::<String>()? {
                    match key.as_str() {
                        "platform" => item.platform = map.next_value()?,
                        "url" => item.url = map.next_value()?,
                        _ => {
                            let _ = map.next_value::<serde::de::IgnoredAny>()?;
                        }
                    }
                }

                Ok(item)
            }
        }

        deserializer.deserialize_any(SocialLinkVisitor)
    }
}

#[derive(Default, Clone)]
struct LegalLink {
    label: String,
    url: String,
    target: String,
}

impl<'de> Deserialize<'de> for LegalLink {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        use serde::de::{self, MapAccess, Visitor};

        struct LegalLinkVisitor;

        impl<'de> Visitor<'de> for LegalLinkVisitor {
            type Value = LegalLink;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str("a string or an object")
            }

            fn visit_str<E>(self, value: &str) -> Result<LegalLink, E>
            where
                E: de::Error,
            {
                Ok(LegalLink {
                    label: value.to_string(),
                    url: "#".to_string(),
                    target: String::new(),
                })
            }

            fn visit_map<M>(self, mut map: M) -> Result<LegalLink, M::Error>
            where
                M: MapAccess<'de>,
            {
                let mut item = LegalLink::default();

                while let Some(key) = map.next_key::<String>()? {
                    match key.as_str() {
                        "label" => item.label = map.next_value()?,
                        "url" => item.url = map.next_value()?,
                        "target" => item.target = map.next_value()?,
                        _ => {
                            let _ = map.next_value::<serde::de::IgnoredAny>()?;
                        }
                    }
                }

                Ok(item)
            }
        }

        deserializer.deserialize_any(LegalLinkVisitor)
    }
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "snake_case")]
struct FooterData {
    // Logo
    logo_type: String,
    logo_image_url: String,
    logo_image_alt: String,
    logo_image_scale: Option<f64>,
    logo_image_focus_x: Option<f64>,
    logo_image_focus_y: Option<f64>,
    logo_image_size: f64,
    logo_image_width: String,
    logo_image_height: String,
    logo_text: String,
    logo_text_size: String,
    logo_text_weight: String,
    logo_text_color: String,
    logo_text_hover_effect: String,
    logo_text_hover_color: String,
    logo_url: String,
    tagline: String,

    // Link Columns
    link_columns: Vec<LinkColumn>,
    element_order: Vec<String>,
    brand_element_order: Vec<String>,
    layout_elements: Vec<LayoutElement>,

    // Social
    social_enabled: bool,
    social_title: String,
    social_links: Vec<SocialLink>,
    social_style: String,
    social_icon_size: String,
    social_icon_style: String,
    social_icon_color: String,
    social_icon_hover_color: String,

    // Newsletter
    newsletter_enabled: bool,
    newsletter_title: String,
    newsletter_description: String,
    newsletter_placeholder: String,
    newsletter_button_text: String,
    newsletter_action_url: String,
    newsletter_style: String,

    // Legal
    copyright_text: String,
    legal_links: Vec<LegalLink>,
    legal_element_order: Vec<String>,

    // Layout
    layout: String,
    container_width: String,

    // Background
    background_type: String,
    background_color: String,
    background_gradient: String,
    background_image: String,
    background_focus_x: Option<f64>,
    background_focus_y: Option<f64>,
    background_overlay: bool,
    background_overlay_color: String,
    background_overlay_opacity: f64,

    // Colors
    text_color: String,
    heading_color: String,
    link_color: String,
    link_hover_effect: String,
    link_hover_color: String,

    // Borders
    border_top_enabled: bool,
    border_top_color: String,
    border_top_width: String,
    divider_enabled: bool,
    divider_color: String,

    // Spacing
    padding_top: String,
    padding_bottom: String,
    padding_horizontal: String,

    // Extras
    back_to_top_enabled: bool,
    back_to_top_text: String,
    back_to_top_style: String,

    // Advanced
    custom_class: String,
    custom_id: String,
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let footer: FooterData = match serde_json::from_str(&data) {
            Ok(f) => f,
            Err(e) => {
                return format!(
                    r#"<!-- Footer JSON parse error: {} -->
                    <footer class="footer footer--error">
                        <div class="footer__container">
                            <div class="footer__error-message" style="color: red; padding: 1rem;">
                                Footer plugin error: Failed to parse configuration.
                            </div>
                        </div>
                    </footer>"#,
                    escape_html(&e.to_string())
                );
            }
        };

        let mut html = String::with_capacity(8192);

        // ── Classes ──────────────────────────────────────────────────────
        // Only structural/state classes — not one-value-to-one-class mappings.
        let layout = if footer.layout.is_empty() {
            "standard"
        } else {
            &footer.layout
        };
        let container_width = if footer.container_width.is_empty() {
            "wide"
        } else {
            &footer.container_width
        };
        let columns = footer.link_columns.len().max(1);
        let background_type = if footer.background_type.is_empty() {
            "solid"
        } else {
            &footer.background_type
        };
        let border_width = if footer.border_top_width.is_empty() {
            "thin"
        } else {
            &footer.border_top_width
        };
        let social_style = if footer.social_style.is_empty() {
            "icon-only"
        } else {
            &footer.social_style
        };
        let social_icon_style =
            if social_style != "icon-only" || footer.social_icon_style.is_empty() {
                "plain"
            } else {
                &footer.social_icon_style
            };
        let social_icon_size = if footer.social_icon_size.is_empty() {
            "md"
        } else {
            &footer.social_icon_size
        };
        let link_hover_effect = if footer.link_hover_effect.is_empty() {
            "color"
        } else {
            &footer.link_hover_effect
        };

        let classes = ClassBuilder::new("footer")
            // Layout (structural — affects layout)
            .add_if(layout == "standard", "footer--layout-standard")
            .add_if(layout == "centered", "footer--layout-centered")
            .add_if(layout == "mega", "footer--layout-mega")
            .add_if(layout == "minimal", "footer--layout-minimal")
            // Container width (structural — affects layout)
            .add_if(container_width == "narrow", "footer--container-narrow")
            .add_if(container_width == "medium", "footer--container-medium")
            .add_if(container_width == "wide", "footer--container-wide")
            .add_if(container_width == "full", "footer--container-full")
            // Columns (structural — affects layout)
            .add_if(columns == 1, "footer--columns-1")
            .add_if(columns == 2, "footer--columns-2")
            .add_if(columns == 3, "footer--columns-3")
            .add_if(columns == 4, "footer--columns-4")
            .add_if(columns == 5, "footer--columns-5")
            .add_if(columns == 6, "footer--columns-6")
            // Background type (structural — affects rendering)
            .add_if(background_type == "solid", "footer--bg-solid")
            .add_if(background_type == "gradient", "footer--bg-gradient")
            .add_if(background_type == "image", "footer--bg-image")
            .add_if(background_type == "none", "footer--bg-none")
            // Border top (state)
            .add_if(footer.border_top_enabled, "footer--has-border-top")
            .add_if(
                footer.border_top_enabled && border_width == "thin",
                "footer--border-width-thin",
            )
            .add_if(
                footer.border_top_enabled && border_width == "normal",
                "footer--border-width-normal",
            )
            .add_if(
                footer.border_top_enabled && border_width == "thick",
                "footer--border-width-thick",
            )
            // Divider (state)
            .add_if(footer.divider_enabled, "footer--has-divider")
            // Social style (structural — affects rendering)
            .add_if(
                footer.social_enabled && social_style == "icon-only",
                "footer--social-style-icon-only",
            )
            .add_if(
                footer.social_enabled && social_style == "icon-text",
                "footer--social-style-icon-text",
            )
            .add_if(
                footer.social_enabled && social_style == "text-only",
                "footer--social-style-text-only",
            )
            .add_if(
                footer.social_enabled && social_icon_style == "plain",
                "footer--social-icon-plain",
            )
            .add_if(
                footer.social_enabled && social_icon_style == "circle",
                "footer--social-icon-circle",
            )
            .add_if(
                footer.social_enabled && social_icon_style == "rounded",
                "footer--social-icon-rounded",
            )
            .add_if(
                footer.social_enabled && social_icon_style == "square",
                "footer--social-icon-square",
            )
            .add_if(link_hover_effect == "none", "footer--link-hover-none")
            .add_if(
                link_hover_effect == "highlight",
                "footer--link-hover-highlight",
            )
            .add_if(link_hover_effect == "color", "footer--link-hover-color")
            .add_if(
                link_hover_effect == "underline",
                "footer--link-hover-underline",
            )
            .add_if(link_hover_effect == "lift", "footer--link-hover-lift")
            .add_if(
                link_hover_effect == "background",
                "footer--link-hover-background",
            )
            // Custom class
            .add_if(
                !footer.custom_class.is_empty(),
                &escape_attr(&footer.custom_class),
            )
            .build();

        // ── Styles (CSS custom properties) ───────────────────────────────
        // Value-based properties are set as CSS vars. The theme CSS reads them
        // via var(--footer-*, fallback). Adding a new value requires ZERO changes
        // to CSS — only Rust.
        let mut style = StyleBuilder::new().var(
            "--footer-bg-position",
            &format!("{}% {}%", footer.background_focus_x.unwrap_or(50.0).clamp(0.0, 100.0), footer.background_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)),
        );

        // Background
        match footer.background_type.as_str() {
            "solid" | "" if !footer.background_color.is_empty() => {
                style = style.var("--footer-bg", &footer.background_color);
            }
            "gradient" if !footer.background_gradient.is_empty() => {
                style = style.raw(&format!(
                    "background: {}",
                    escape_attr(&footer.background_gradient)
                ));
            }
            "image" if !footer.background_image.is_empty() => {
                style = style.var(
                    "--footer-bg-image",
                    &format!("url('{}')", escape_attr(&footer.background_image)),
                );
            }
            _ => {}
        }

        // Overlay
        if footer.background_overlay && !footer.background_overlay_color.is_empty() {
            style = style.var("--footer-overlay-color", &footer.background_overlay_color);
            style = style.var(
                "--footer-overlay-opacity",
                &footer.background_overlay_opacity.to_string(),
            );
        }

        // Colors
        if !footer.text_color.is_empty() {
            style = style.var("--footer-text-color", &footer.text_color);
            // Also set directly as CSS property for shadow DOM compatibility
            style = style.prop("color", &footer.text_color);
        }
        if !footer.heading_color.is_empty() {
            style = style.var("--footer-heading-color", &footer.heading_color);
        }
        if !footer.link_color.is_empty() {
            style = style.var("--footer-link-color", &footer.link_color);
        }
        if !footer.link_hover_color.is_empty() {
            style = style.var("--footer-link-hover-color", &footer.link_hover_color);
        }
        if !footer.logo_text_color.is_empty() {
            style = style.var("--footer-logo-color", &footer.logo_text_color);
        }
        if !footer.logo_text_hover_color.is_empty() {
            style = style.var("--footer-logo-hover-color", &footer.logo_text_hover_color);
        }
        if !footer.social_icon_color.is_empty() {
            style = style.var("--footer-social-color", &footer.social_icon_color);
        }
        if !footer.social_icon_hover_color.is_empty() {
            style = style.var(
                "--footer-social-hover-color",
                &footer.social_icon_hover_color,
            );
        }

        // Borders
        if footer.border_top_enabled && !footer.border_top_color.is_empty() {
            style = style.var("--footer-border-color", &footer.border_top_color);
        }
        if footer.divider_enabled && !footer.divider_color.is_empty() {
            style = style.var("--footer-divider-color", &footer.divider_color);
        }

        // Padding
        if !footer.padding_top.is_empty() {
            style = style.var("--footer-padding-top", &spacing_to_css(&footer.padding_top));
        }
        if !footer.padding_bottom.is_empty() {
            style = style.var(
                "--footer-padding-bottom",
                &spacing_to_css(&footer.padding_bottom),
            );
        }
        if !footer.padding_horizontal.is_empty() {
            let padding_h = spacing_to_css(&footer.padding_horizontal);
            style = style.var("--footer-padding-x", &padding_h);
        }

        // Social icon size
        if footer.social_enabled && !social_icon_size.is_empty() && social_icon_size != "auto" {
            style = style.var("--footer-social-icon-size", size_to_css(social_icon_size));
        }

        let style_attr = style.build_attr();

        // ID attribute
        let id_attr = if !footer.custom_id.is_empty() {
            format!(r#" id="{}""#, escape_attr(&footer.custom_id))
        } else {
            String::new()
        };

        // Open footer element
        html.push_str(&format!(
            r#"<footer class="{}"{}{}>"#,
            escape_attr(&classes),
            id_attr,
            style_attr
        ));

        // Overlay for background image
        if footer.background_type == "image" && footer.background_overlay {
            html.push_str(r#"<div class="footer__overlay"></div>"#);
        }

        // Main content container
        html.push_str(r#"<div class="footer__container">"#);

        // Main content section
        html.push_str(r#"<div class="footer__main">"#);

        for key in normalized_section_order(&footer) {
            if let Some(element) = footer
                .layout_elements
                .iter()
                .find(|element| key == format!("layout:{}", element.id))
            {
                let children = element
                    .children
                    .iter()
                    .map(|child_key| render_footer_section(child_key, &footer))
                    .collect::<String>();
                html.push_str(&render_layout_element(element, &children));
            } else {
                html.push_str(&render_footer_section(&key, &footer));
            }
        }
        html.push_str("</div>"); // Close footer__main

        html.push_str("</div>"); // Close footer__container

        // Back to top button
        if footer.back_to_top_enabled {
            html.push_str(&build_back_to_top(&footer));
        }

        html.push_str("</footer>");

        // Add inline script for back to top
        if footer.back_to_top_enabled {
            html.push_str(&build_inline_script());
        }

        html
    }
}

fn normalized_section_order(footer: &FooterData) -> Vec<String> {
    let mut visible: Vec<String> = Vec::new();
    if !footer.logo_text.is_empty()
        || !footer.tagline.is_empty()
        || !footer.logo_image_url.is_empty()
    {
        visible.push("brand".to_string());
    }
    if !footer.link_columns.is_empty() {
        visible.push("links".to_string());
    }
    if footer.social_enabled && !footer.social_links.is_empty() {
        visible.push("social".to_string());
    }
    if footer.newsletter_enabled {
        visible.push("newsletter".to_string());
    }
    if footer.divider_enabled {
        visible.push("separator".to_string());
    }
    if !footer.copyright_text.is_empty() || !footer.legal_links.is_empty() {
        visible.push("legal".to_string());
    }
    for element in &footer.layout_elements {
        visible.push(format!("layout:{}", element.id));
    }
    let grouped: Vec<&String> = footer
        .layout_elements
        .iter()
        .flat_map(|element| element.children.iter())
        .collect();

    let mut order: Vec<String> = Vec::new();
    for key in &footer.element_order {
        let normalized = if key == "branding" || key == "logo" {
            "brand"
        } else {
            key.as_str()
        };
        if visible.iter().any(|item| item == normalized)
            && !grouped.iter().any(|item| item.as_str() == normalized)
            && !order.iter().any(|item| item == normalized)
        {
            order.push(normalized.to_string());
        }
    }
    for key in visible {
        if grouped.contains(&&key) || order.contains(&key) {
            continue;
        }
        if key == "separator" {
            if let Some(legal_index) = order.iter().position(|saved| saved == "legal") {
                order.insert(legal_index, key.to_string());
                continue;
            }
        }
        order.push(key);
    }
    order
}

fn render_footer_section(key: &str, footer: &FooterData) -> String {
    match key {
        "brand" => build_brand_section(footer),
        "links" => build_link_columns(footer),
        "social" => build_social_links(footer),
        "newsletter" => build_newsletter_section(footer),
        "separator" => build_separator(),
        "legal" => build_bottom_bar(footer),
        _ => String::new(),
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
    let columns = if kind == "row" && matches!(element.columns, 2..=4) {
        element.columns
    } else {
        0
    };
    let justify = match element.justify.as_str() {
        "start" | "center" | "end" | "space-between" => element.justify.as_str(),
        _ => "stretch",
    };
    let classes = ClassBuilder::new("plugin-layout-element")
        .add(&format!("plugin-layout-element--{kind}"))
        .add_if(columns > 0, &format!("footer-layout-row--columns-{columns}"))
        .add_if(
            kind == "row",
            &format!("footer-layout-row--justify-{justify}"),
        )
        .build();
    format!(
        r#"<div class="{}" data-footer-element-key="layout:{}"{}>{}</div>"#,
        escape_attr(&classes),
        escape_attr(&element.id),
        role,
        content
    )
}

fn normalized_brand_order(footer: &FooterData) -> Vec<String> {
    let mut visible = Vec::new();
    if !footer.logo_image_url.is_empty() {
        visible.push("logo");
    }
    if !footer.logo_text.is_empty() {
        visible.push("brandName");
    }
    if !footer.tagline.is_empty() {
        visible.push("description");
    }
    let mut order = Vec::new();
    for key in &footer.brand_element_order {
        if key == "branding" {
            for migrated in ["brandName", "description"] {
                if visible.contains(&migrated) && !order.iter().any(|item| item == migrated) {
                    order.push(migrated.to_string());
                }
            }
        } else if visible.contains(&key.as_str()) && !order.contains(key) {
            order.push(key.clone());
        }
    }
    for key in visible {
        if !order.iter().any(|item| item == key) {
            order.push(key.to_string());
        }
    }
    order
}

fn build_brand_section(footer: &FooterData) -> String {
    let mut html = String::new();
    html.push_str(r#"<div class="footer__brand" data-footer-element-key="brand">"#);
    for key in normalized_brand_order(footer) {
        if key == "logo" {
            html.push_str(&build_logo(footer, true));
        } else if key == "brandName" {
            html.push_str(&build_logo(footer, false));
        } else if key == "description" {
            html.push_str(&format!(
                r#"<p class="footer__tagline" data-footer-brand-element-key="description" data-footer-edit-field="description">{}</p>"#,
                escape_html(&footer.tagline)
            ));
        }
    }
    html.push_str("</div>"); // Close footer__brand
    html
}

fn build_logo(footer: &FooterData, image_only: bool) -> String {
    let logo_type = if image_only {
        "image"
    } else if footer.logo_type == "none" {
        "none"
    } else if !footer.logo_image_url.is_empty() && !footer.logo_text.is_empty() {
        "both"
    } else if !footer.logo_image_url.is_empty() {
        "image"
    } else if !footer.logo_text.is_empty() {
        "text"
    } else {
        "none"
    };

    if logo_type == "none" {
        return String::new();
    }

    let logo_url = if footer.logo_url.is_empty() {
        "/"
    } else {
        &footer.logo_url
    };
    let logo_text_size = if footer.logo_text_size.is_empty() {
        "xl"
    } else {
        &footer.logo_text_size
    };
    let logo_text_weight = if footer.logo_text_weight.is_empty() {
        "bold"
    } else {
        &footer.logo_text_weight
    };
    let hover_effect = if footer.logo_text_hover_effect.is_empty() {
        "fade"
    } else {
        &footer.logo_text_hover_effect
    };

    // ── Classes ──────────────────────────────────────────────────────
    let logo_classes = ClassBuilder::new("footer__logo")
        .add_if(logo_type == "image", "footer__logo--type-image")
        .add_if(logo_type == "text", "footer__logo--type-text")
        .add_if(logo_type == "both", "footer__logo--type-both")
        .add_if(logo_type == "none", "footer__logo--type-none")
        .add_if(
            !image_only && hover_effect == "fade",
            "footer__logo--hover-fade",
        )
        .add_if(
            !image_only && hover_effect == "color",
            "footer__logo--hover-color",
        )
        .add_if(
            !image_only && hover_effect == "underline",
            "footer__logo--hover-underline",
        )
        .add_if(
            !image_only && hover_effect == "lift",
            "footer__logo--hover-lift",
        )
        .add_if(
            !image_only && hover_effect == "none",
            "footer__logo--hover-none",
        )
        .build();

    // ── Styles (CSS custom properties) ───────────────────────────────
    let mut logo_style = StyleBuilder::new()
        .var("--footer-logo-image-scale", &format!("{}", footer.logo_image_scale.unwrap_or(100.0).clamp(100.0, 400.0) / 100.0))
        .var("--footer-logo-image-position-x", &format!("{}%", footer.logo_image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)))
        .var("--footer-logo-image-position-y", &format!("{}%", footer.logo_image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)));

    // Logo text size
    if !logo_text_size.is_empty() && logo_text_size != "auto" {
        logo_style = logo_style.var(
            "--footer-logo-text-size",
            heading_size_to_css(logo_text_size),
        );
    }

    // Logo text weight
    if !logo_text_weight.is_empty() && logo_text_weight != "auto" {
        logo_style = logo_style.var("--footer-logo-text-weight", weight_to_css(logo_text_weight));
    }

    // Logo image dimensions
    if !footer.logo_image_width.is_empty() {
        logo_style = logo_style.var("--footer-logo-image-width", &footer.logo_image_width);
    }
    if footer.logo_image_size > 0.0 {
        logo_style = logo_style.var(
            "--footer-logo-image-height",
            &format!("{}px", footer.logo_image_size),
        );
    } else if !footer.logo_image_height.is_empty() {
        logo_style = logo_style.var("--footer-logo-image-height", &footer.logo_image_height);
    }

    let logo_style_attr = logo_style.build_attr();

    let mut logo_content = String::new();

    // Image
    if image_only {
        if !footer.logo_image_url.is_empty() {
            let alt = if footer.logo_image_alt.is_empty() {
                "Logo"
            } else {
                &footer.logo_image_alt
            };
            logo_content.push_str(&format!(
                r#"<span class="footer__logo-image-frame"><img src="{}" alt="{}" class="footer__logo-image"></span>"#,
                escape_attr(&footer.logo_image_url),
                escape_attr(alt)
            ));
        }
    }

    // Text
    if !image_only && (logo_type == "text" || logo_type == "both") {
        if !footer.logo_text.is_empty() {
            logo_content.push_str(&format!(
                r#"<span class="footer__logo-text" data-footer-edit-field="brand-name">{}</span>"#,
                escape_html(&footer.logo_text)
            ));
        }
    }

    format!(
        r#"<a href="{}" class="{}" data-footer-brand-element-key="{}"{}>{}</a>"#,
        escape_attr(logo_url),
        escape_attr(&logo_classes),
        if image_only { "logo" } else { "brandName" },
        logo_style_attr,
        logo_content
    )
}

fn build_link_columns(footer: &FooterData) -> String {
    let mut html = String::new();

    html.push_str(r#"<div class="footer__columns" data-footer-element-key="links">"#);

    for (column_index, column) in footer.link_columns.iter().enumerate() {
        html.push_str(&format!(
            r#"<div class="footer__column" data-footer-link-column-index="{}">"#,
            column_index
        ));

        // Column title
        if !column.title.is_empty() {
            let font_family = match column.title_font_family.as_str() {
                "" | "inherit" | "theme" | "theme-default" => "",
                "body" | "page_body" => "var(--theme-font-body, sans-serif)",
                "heading" | "page_heading" => "var(--theme-font-heading, sans-serif)",
                "mono" => "var(--theme-font-mono, monospace)",
                value => value,
            };
            let mut title_style = StyleBuilder::new();
            if !font_family.is_empty() {
                title_style = title_style.prop("font-family", font_family);
            }
            if !column.title_color.is_empty() {
                title_style = title_style.prop("color", &column.title_color);
            }
            if column
                .title_text_decoration
                .iter()
                .any(|item| item == "underline")
            {
                title_style = title_style.prop("text-decoration", "underline");
            }
            if column
                .title_text_decoration
                .iter()
                .any(|item| item == "bold")
            {
                title_style = title_style.prop("font-weight", "700");
            }
            if column
                .title_text_decoration
                .iter()
                .any(|item| item == "italic")
            {
                title_style = title_style.prop("font-style", "italic");
            }
            html.push_str(&format!(
                r#"<h3 class="footer__column-title" data-footer-edit-field="column-title" data-footer-column-index="{}"{}>{}</h3>"#,
                column_index,
                title_style.build_attr(),
                escape_html(&column.title)
            ));
        }

        // Links
        if !column.links.is_empty() {
            html.push_str(r#"<ul class="footer__links">"#);

            for (link_index, link) in column.links.iter().enumerate() {
                if link.label.is_empty() {
                    continue;
                }

                let url = if link.url.is_empty() { "#" } else { &link.url };
                let target = if link.target == "_blank" {
                    r#" target="_blank" rel="noopener noreferrer""#
                } else {
                    ""
                };

                let icon_html = if !link.icon.is_empty() {
                    format!(
                        r#"<span class="footer__link-icon">{}</span>"#,
                        get_icon_svg(&link.icon)
                    )
                } else {
                    String::new()
                };

                html.push_str(&format!(
                    r#"<li class="footer__link-item" data-footer-link-index="{}"><a href="{}" class="footer__link"{}>{}<span class="footer__link-label" data-footer-edit-field="link-label" data-footer-column-index="{}" data-footer-link-index="{}">{}</span></a></li>"#,
                    link_index,
                    escape_attr(url),
                    target,
                    icon_html,
                    column_index,
                    link_index,
                    escape_html(&link.label)
                ));
            }

            html.push_str("</ul>");
        }

        html.push_str("</div>"); // Close footer__column
    }

    html.push_str("</div>"); // Close footer__columns

    html
}

fn build_social_links(footer: &FooterData) -> String {
    if footer.social_links.is_empty() {
        return String::new();
    }

    let mut html = String::new();

    html.push_str(r#"<div class="footer__social" data-footer-element-key="social">"#);

    // Social title
    if !footer.social_title.is_empty() {
        html.push_str(&format!(
            r#"<h4 class="footer__social-title">{}</h4>"#,
            escape_html(&footer.social_title)
        ));
    }

    html.push_str(r#"<div class="footer__social-links">"#);

    for link in &footer.social_links {
        if link.platform.is_empty() || link.url.is_empty() {
            continue;
        }

        let aria_label = format!("Follow us on {}", &link.platform);

        let show_text = footer.social_style == "icon-text" || footer.social_style == "text-only";
        let show_icon = footer.social_style != "text-only";

        let icon_html = if show_icon {
            get_social_icon_svg(&link.platform)
        } else {
            ""
        };

        let text_html = if show_text {
            format!(
                r#"<span class="footer__social-label">{}</span>"#,
                escape_html(&link.platform)
            )
        } else {
            String::new()
        };

        html.push_str(&format!(
            r#"<a href="{}" class="footer__social-link footer__social-link--{}" target="_blank" rel="noopener noreferrer" aria-label="{}">{}{}</a>"#,
            escape_attr(&link.url),
            escape_attr(&link.platform),
            escape_attr(&aria_label),
            icon_html,
            text_html
        ));
    }

    html.push_str("</div>"); // Close footer__social-links
    html.push_str("</div>"); // Close footer__social

    html
}

fn build_newsletter_section(footer: &FooterData) -> String {
    let mut html = String::new();

    let style_class = if footer.newsletter_style.is_empty() {
        "inline"
    } else {
        &footer.newsletter_style
    };

    html.push_str(&format!(r#"<div class="footer__newsletter footer__newsletter--{}" data-footer-element-key="newsletter">"#, style_class));

    // Title
    let title = if footer.newsletter_title.is_empty() {
        "Subscribe to our newsletter"
    } else {
        &footer.newsletter_title
    };
    html.push_str(&format!(
        r#"<h4 class="footer__newsletter-title">{}</h4>"#,
        escape_html(title)
    ));

    // Description
    if !footer.newsletter_description.is_empty() {
        html.push_str(&format!(
            r#"<p class="footer__newsletter-description">{}</p>"#,
            escape_html(&footer.newsletter_description)
        ));
    }

    // Form
    let action = if footer.newsletter_action_url.is_empty() {
        "#"
    } else {
        &footer.newsletter_action_url
    };
    let placeholder = if footer.newsletter_placeholder.is_empty() {
        "Enter your email"
    } else {
        &footer.newsletter_placeholder
    };
    let button_text = if footer.newsletter_button_text.is_empty() {
        "Subscribe"
    } else {
        &footer.newsletter_button_text
    };

    html.push_str(&format!(
        r#"<form class="footer__newsletter-form" action="{}" method="post">
            <div class="footer__newsletter-input-wrapper">
                <input type="email" name="email" class="footer__newsletter-input" placeholder="{}" required aria-label="Email address">
                <button type="submit" class="footer__newsletter-button">{}</button>
            </div>
        </form>"#,
        escape_attr(action),
        escape_attr(placeholder),
        escape_html(button_text)
    ));

    html.push_str("</div>"); // Close footer__newsletter

    html
}

fn build_separator() -> String {
    r#"<div class="footer__divider" data-footer-element-key="separator" role="separator"></div>"#
        .to_string()
}

fn build_bottom_bar(footer: &FooterData) -> String {
    let mut html = String::new();

    html.push_str(r#"<div class="footer__bottom" data-footer-element-key="legal">"#);
    let mut link_parts = Vec::new();
    let flush_links = |output: &mut String, parts: &mut Vec<String>| {
        if !parts.is_empty() {
            output.push_str(&format!(
                r#"<nav class="footer__legal" aria-label="Legal links">{}</nav>"#,
                parts.join(r#"<span class="footer__legal-separator">·</span>"#)
            ));
            parts.clear();
        }
    };

    for key in normalized_legal_order(footer) {
        if key == "copyright" {
            flush_links(&mut html, &mut link_parts);
            if !footer.copyright_text.is_empty() {
                let copyright = footer
                    .copyright_text
                    .replace("{year}", "<span class=\"footer__year\">2025</span>");
                html.push_str(&format!(
                    r#"<p class="footer__copyright" data-footer-legal-element-key="copyright" data-footer-edit-field="copyright">{}</p>"#,
                    copyright
                ));
            }
        } else if let Some(index) = key.strip_prefix("link:").and_then(|value| value.parse::<usize>().ok()) {
            if let Some(link) = footer.legal_links.get(index) {
                if link.label.is_empty() { continue; }
                let url = if link.url.is_empty() { "#" } else { &link.url };
                let target = if link.target == "_blank" {
                    r#" target="_blank" rel="noopener noreferrer""#
                } else {
                    ""
                };
                link_parts.push(format!(
                    r#"<a href="{}" class="footer__legal-link"{} data-footer-legal-element-key="link:{}"><span data-footer-edit-field="legal-link-label" data-footer-legal-link-index="{}">{}</span></a>"#,
                    escape_attr(url), target, index, index, escape_html(&link.label)
                ));
            }
        }
    }
    flush_links(&mut html, &mut link_parts);

    html.push_str("</div>"); // Close footer__bottom

    html
}

fn normalized_legal_order(footer: &FooterData) -> Vec<String> {
    let mut visible = Vec::new();
    if !footer.copyright_text.is_empty() { visible.push("copyright".to_string()); }
    for index in 0..footer.legal_links.len() { visible.push(format!("link:{}", index)); }
    let mut order = Vec::new();
    for key in &footer.legal_element_order {
        if visible.contains(key) && !order.contains(key) { order.push(key.clone()); }
    }
    for key in visible {
        if !order.contains(&key) { order.push(key); }
    }
    order
}

fn build_back_to_top(footer: &FooterData) -> String {
    let style = if footer.back_to_top_style.is_empty() {
        "icon"
    } else {
        &footer.back_to_top_style
    };
    let text = if footer.back_to_top_text.is_empty() {
        "Back to top"
    } else {
        &footer.back_to_top_text
    };

    let show_icon = style == "icon" || style == "both";
    let show_text = style == "text" || style == "both";

    let icon_html = if show_icon {
        r#"<svg class="footer__back-to-top-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 15l-6-6-6 6"/></svg>"#
    } else {
        ""
    };

    let text_html = if show_text {
        format!(
            r#"<span class="footer__back-to-top-text">{}</span>"#,
            escape_html(text)
        )
    } else {
        String::new()
    };

    format!(
        r#"<button type="button" class="footer__back-to-top footer__back-to-top--{}" aria-label="{}">{}{}</button>"#,
        style,
        escape_attr(text),
        icon_html,
        text_html
    )
}

fn build_inline_script() -> String {
    r#"<script type="module">
    // Back to top functionality
    (() => {
        const btn = document.querySelector('.footer__back-to-top');
        if (!btn) return;
        
        // Show/hide based on scroll position
        const toggleVisibility = () => {
            btn.classList.toggle('footer__back-to-top--visible', window.scrollY > 300);
        };
        
        window.addEventListener('scroll', toggleVisibility, { passive: true });
        toggleVisibility();
        
        // Scroll to top on click
        btn.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    })();
    
    // Update year dynamically
    (() => {
        const yearSpan = document.querySelector('.footer__year');
        if (yearSpan) {
            yearSpan.textContent = new Date().getFullYear();
        }
    })();
    </script>"#
        .to_string()
}

fn get_icon_svg(icon: &str) -> &'static str {
    match icon {
        "home" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/><path d="M9 22V12h6v10"/></svg>"#
        }
        "mail" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><path d="M22 6l-10 7L2 6"/></svg>"#
        }
        "phone" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z"/></svg>"#
        }
        "map-pin" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>"#
        }
        "info" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>"#
        }
        "file-text" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/></svg>"#
        }
        "users" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>"#
        }
        "briefcase" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/></svg>"#
        }
        "book" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>"#
        }
        "help-circle" => {
            r#"<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg>"#
        }
        _ => "",
    }
}

fn get_social_icon_svg(platform: &str) -> &'static str {
    match platform {
        "facebook" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>"#
        }
        "twitter" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>"#
        }
        "instagram" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>"#
        }
        "linkedin" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>"#
        }
        "youtube" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>"#
        }
        "github" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>"#
        }
        "tiktok" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>"#
        }
        "discord" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>"#
        }
        "pinterest" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.373 0 0 5.372 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.937 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738a.36.36 0 01.083.345l-.333 1.36c-.053.22-.174.267-.402.161-1.499-.698-2.436-2.889-2.436-4.649 0-3.785 2.75-7.262 7.929-7.262 4.163 0 7.398 2.967 7.398 6.931 0 4.136-2.607 7.464-6.227 7.464-1.216 0-2.359-.631-2.75-1.378l-.748 2.853c-.271 1.043-1.002 2.35-1.492 3.146C9.57 23.812 10.763 24 12 24c6.627 0 12-5.373 12-12 0-6.628-5.373-12-12-12z"/></svg>"#
        }
        "telegram" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/></svg>"#
        }
        "whatsapp" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>"#
        }
        "email" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><path d="M22 6l-10 7L2 6"/></svg>"#
        }
        "rss" => {
            r#"<svg class="footer__social-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M19.199 24C19.199 13.467 10.533 4.8 0 4.8V0c13.165 0 24 10.835 24 24h-4.801zM3.291 17.415a3.3 3.3 0 013.293 3.295A3.303 3.303 0 013.283 24C1.47 24 0 22.526 0 20.71a3.305 3.305 0 013.291-3.295zM15.909 24h-4.665c0-6.169-5.075-11.245-11.244-11.245V8.09c8.727 0 15.909 7.184 15.909 15.91z"/></svg>"#
        }
        _ => "",
    }
}
bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod image_position_tests {
    use super::*;

    #[test]
    fn logo_crop_keeps_link_and_dimensions_and_clamps_saved_values() {
        let html = Component::render(serde_json::json!({
            "logo_type": "image", "logo_image_url": "/logo.svg", "logo_url": "/home",
            "logo_image_alt": "Our logo", "logo_image_size": 64,
            "logo_image_scale": 900, "logo_image_focus_x": -20, "logo_image_focus_y": 75.25,
            "background_type": "image", "background_image": "/bg.jpg",
            "background_focus_x": 0, "background_focus_y": 120
        }).to_string(), "{}".into());
        assert!(html.contains("class=\"footer__logo-image-frame\""));
        assert!(html.contains("--footer-logo-image-scale: 4"));
        assert!(html.contains("--footer-logo-image-position-x: 0%"));
        assert!(html.contains("--footer-logo-image-position-y: 75.25%"));
        assert!(html.contains("--footer-logo-image-height: 64px"));
        assert!(html.contains("href=\"/home\""));
        assert!(html.contains("alt=\"Our logo\""));
        assert!(html.contains("--footer-bg-position: 0% 100%"));
    }

    #[test]
    fn legacy_logo_defaults_to_centered_unscaled_image() {
        let html = Component::render(serde_json::json!({
            "logo_type": "image", "logo_image_url": "/logo.svg"
        }).to_string(), "{}".into());
        assert!(html.contains("--footer-logo-image-scale: 1"));
        assert!(html.contains("--footer-logo-image-position-x: 50%"));
        assert!(html.contains("--footer-logo-image-position-y: 50%"));
    }

    #[test]
    fn three_column_footer_row_renders_justified_layout_classes() {
        let html = Component::render(
            serde_json::json!({
                "logo_text": "Brand",
                "tagline": "About us",
                "link_columns": [{"title": "Navigation", "links": []}],
                "social_enabled": true,
                "social_links": [{"platform": "facebook", "url": "#"}],
                "element_order": ["layout:main"],
                "layout_elements": [{
                    "id": "main",
                    "type": "row",
                    "children": ["brand", "links", "social"],
                    "columns": 3,
                    "justify": "space-between"
                }]
            })
            .to_string(),
            "{}".into(),
        );
        assert!(html.contains("footer-layout-row--columns-3"));
        assert!(html.contains("footer-layout-row--justify-space-between"));
    }
}
