#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{
    adaptive_background, adaptive_surface_text, ClassBuilder, StyleBuilder, escape_attr, escape_html, heading_size_to_css, size_to_css,
    spacing_to_css, weight_to_css,
};
use serde::{Deserialize, Deserializer};

struct Component;

#[derive(Clone, Default, Deserialize)]
#[serde(default)]
struct NavigationAppearance {
    enabled: bool,
    default_mode: String,
}

#[derive(Clone, Copy)]
struct IconPixelSize(f64);

impl Default for IconPixelSize {
    fn default() -> Self {
        Self(20.0)
    }
}

impl<'de> Deserialize<'de> for IconPixelSize {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        use serde::de::{self, Visitor};

        struct IconPixelSizeVisitor;

        impl<'de> Visitor<'de> for IconPixelSizeVisitor {
            type Value = IconPixelSize;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str("an icon size in pixels or a legacy size name")
            }

            fn visit_f64<E>(self, value: f64) -> Result<Self::Value, E>
            where
                E: de::Error,
            {
                Ok(IconPixelSize(value.clamp(8.0, 64.0)))
            }

            fn visit_i64<E>(self, value: i64) -> Result<Self::Value, E>
            where
                E: de::Error,
            {
                self.visit_f64(value as f64)
            }

            fn visit_u64<E>(self, value: u64) -> Result<Self::Value, E>
            where
                E: de::Error,
            {
                self.visit_f64(value as f64)
            }

            fn visit_str<E>(self, value: &str) -> Result<Self::Value, E>
            where
                E: de::Error,
            {
                let pixels = match value {
                    "sm" => 16.0,
                    "lg" => 24.0,
                    "md" | "" => 20.0,
                    other => other.parse::<f64>().unwrap_or(20.0),
                };
                Ok(IconPixelSize(pixels.clamp(8.0, 64.0)))
            }
        }

        deserializer.deserialize_any(IconPixelSizeVisitor)
    }
}

#[derive(Default, Clone)]
struct MenuItem {
    label: String,
    url: String,
    target: String,
    icon: String,
    icon_position: String,
    icon_left: String,
    icon_right: String,
    highlight: bool,
    submenu: Vec<SubMenuItem>,
}

// Custom deserializer for MenuItem - accepts both string and object
impl<'de> Deserialize<'de> for MenuItem {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        use serde::de::{self, MapAccess, Visitor};

        struct MenuItemVisitor;

        impl<'de> Visitor<'de> for MenuItemVisitor {
            type Value = MenuItem;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str("a string or an object")
            }

            // Accept string like "Nav 1" -> MenuItem { label: "Nav 1", ... }
            fn visit_str<E>(self, value: &str) -> Result<MenuItem, E>
            where
                E: de::Error,
            {
                Ok(MenuItem {
                    label: value.to_string(),
                    url: "#".to_string(),
                    ..Default::default()
                })
            }

            // Accept object like { "label": "Nav 1", "url": "/home" }
            fn visit_map<M>(self, mut map: M) -> Result<MenuItem, M::Error>
            where
                M: MapAccess<'de>,
            {
                let mut item = MenuItem::default();

                while let Some(key) = map.next_key::<String>()? {
                    match key.as_str() {
                        "label" => item.label = map.next_value()?,
                        "url" => item.url = map.next_value()?,
                        "target" => item.target = map.next_value()?,
                        "icon" => item.icon = map.next_value()?,
                        "icon_position" => item.icon_position = map.next_value()?,
                        "icon_left" => item.icon_left = map.next_value()?,
                        "icon_right" => item.icon_right = map.next_value()?,
                        "highlight" => item.highlight = map.next_value()?,
                        "submenu" => item.submenu = map.next_value()?,
                        _ => {
                            let _ = map.next_value::<serde::de::IgnoredAny>()?;
                        }
                    }
                }

                Ok(item)
            }
        }

        deserializer.deserialize_any(MenuItemVisitor)
    }
}

#[derive(Default, Clone)]
struct SubMenuItem {
    label: String,
    url: String,
    description: String,
    icon: String,
}

// Custom deserializer for SubMenuItem - accepts both string and object
impl<'de> Deserialize<'de> for SubMenuItem {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        use serde::de::{self, MapAccess, Visitor};

        struct SubMenuItemVisitor;

        impl<'de> Visitor<'de> for SubMenuItemVisitor {
            type Value = SubMenuItem;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                formatter.write_str("a string or an object")
            }

            fn visit_str<E>(self, value: &str) -> Result<SubMenuItem, E>
            where
                E: de::Error,
            {
                Ok(SubMenuItem {
                    label: value.to_string(),
                    url: "#".to_string(),
                    ..Default::default()
                })
            }

            fn visit_map<M>(self, mut map: M) -> Result<SubMenuItem, M::Error>
            where
                M: MapAccess<'de>,
            {
                let mut item = SubMenuItem::default();

                while let Some(key) = map.next_key::<String>()? {
                    match key.as_str() {
                        "label" => item.label = map.next_value()?,
                        "url" => item.url = map.next_value()?,
                        "description" => item.description = map.next_value()?,
                        "icon" => item.icon = map.next_value()?,
                        _ => {
                            let _ = map.next_value::<serde::de::IgnoredAny>()?;
                        }
                    }
                }

                Ok(item)
            }
        }

        deserializer.deserialize_any(SubMenuItemVisitor)
    }
}

#[derive(Default, Clone)]
struct SocialLink {
    platform: String,
    url: String,
}

// Custom deserializer for SocialLink - accepts both string and object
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

            // Accept string like "twitter" or "https://twitter.com/user"
            fn visit_str<E>(self, value: &str) -> Result<SocialLink, E>
            where
                E: de::Error,
            {
                // If it looks like a URL, put it in url field
                if value.starts_with("http") {
                    Ok(SocialLink {
                        platform: String::new(),
                        url: value.to_string(),
                    })
                } else {
                    // Otherwise it's a platform name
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

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct AdditionalCta {
    cta_text: String,
    cta_url: String,
    cta_type: String,
    cta_aria_label: String,
    cta_icon: String,
    cta_icon_position: String,
    cta_icon_left: String,
    cta_icon_right: String,
    cta_icon_size: IconPixelSize,
    cta_icon_padding_x: Option<f64>,
    cta_icon_padding_y: Option<f64>,
    cta_icon_style: String,
    cta_icon_color: String,
    cta_icon_hover_color: String,
    cta_icon_background_color: String,
    cta_icon_border_color: String,
    cta_style: String,
    cta_size: String,
    cta_color: String,
    cta_text_color: String,
    cta_border_radius: String,
    cta_border_color: String,
    cta_border_width: Option<f64>,
    cta_shadow: Option<f64>,
    cta_elevation: Option<f64>,
    cta_font_family: String,
    cta_text_decoration: Vec<String>,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct NavbarDivider {
    color: String,
    thickness: Option<f64>,
    height: String,
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "snake_case")]
struct NavBarData {
    // Logo
    logo_type: String,
    logo_image_url: String,
    logo_image_alt: String,
    logo_image_scale: Option<f64>,
    logo_image_focus_x: Option<f64>,
    logo_image_focus_y: Option<f64>,
    logo_image_size: u32,
    logo_image_width: String,
    logo_image_height: String,
    logo_text: String,
    logo_text_size: String,
    logo_text_weight: String,
    logo_text_color: String,
    logo_url: String,

    // Menu
    menu_items: Vec<MenuItem>,
    element_order: Vec<String>,
    appearance: Option<NavigationAppearance>,
    appearance_language: String,
    additional_ctas: Vec<AdditionalCta>,
    dividers: Vec<NavbarDivider>,
    menu_align: String,
    item_placement: String,
    menu_item_spacing: String,
    menu_item_style: String,
    menu_item_hover_effect: String,
    menu_item_size: String,
    menu_item_weight: String,
    menu_item_color: String,
    menu_item_hover_color: String,
    menu_item_active_color: String,

    // Primary CTA
    cta_enabled: bool,
    cta_text: String,
    cta_url: String,
    cta_type: String,
    cta_aria_label: String,
    cta_icon: String,
    cta_icon_position: String,
    cta_icon_left: String,
    cta_icon_right: String,
    cta_icon_size: IconPixelSize,
    cta_icon_padding_x: Option<f64>,
    cta_icon_padding_y: Option<f64>,
    cta_icon_style: String,
    cta_icon_color: String,
    cta_icon_hover_color: String,
    cta_icon_background_color: String,
    cta_icon_border_color: String,
    cta_style: String,
    cta_size: String,
    cta_color: String,
    cta_text_color: String,
    cta_border_radius: String,
    cta_border_color: String,
    cta_border_width: Option<f64>,
    cta_shadow: Option<f64>,
    cta_elevation: Option<f64>,
    cta_font_family: String,
    cta_text_decoration: Vec<String>,

    // Secondary CTA
    secondary_cta_enabled: bool,
    secondary_cta_text: String,
    secondary_cta_url: String,
    secondary_cta_type: String,
    secondary_cta_aria_label: String,
    secondary_cta_icon: String,
    secondary_cta_icon_position: String,
    secondary_cta_icon_left: String,
    secondary_cta_icon_right: String,
    secondary_cta_icon_size: IconPixelSize,
    secondary_cta_icon_padding_x: Option<f64>,
    secondary_cta_icon_padding_y: Option<f64>,
    secondary_cta_icon_style: String,
    secondary_cta_icon_color: String,
    secondary_cta_icon_hover_color: String,
    secondary_cta_icon_background_color: String,
    secondary_cta_icon_border_color: String,
    secondary_cta_style: String,
    secondary_cta_size: String,
    secondary_cta_color: String,
    secondary_cta_text_color: String,
    secondary_cta_border_color: String,
    secondary_cta_border_width: Option<f64>,
    secondary_cta_shadow: Option<f64>,
    secondary_cta_elevation: Option<f64>,
    secondary_cta_font_family: String,
    secondary_cta_text_decoration: Vec<String>,

    // Layout
    layout_type: String,
    position: String,
    position_offset: String,
    container_width: String,
    height: String,

    // Background
    background_type: String,
    background_color: String,
    background_gradient: String,
    background_blur_amount: String,
    background_opacity: f64,

    // Border
    border_enabled: bool,
    border_position: String,
    border_color: String,
    border_width: String,
    border_style: String,

    // Shadow
    shadow_enabled: bool,
    shadow_size: String,
    shadow_color: String,

    // Spacing
    padding_horizontal: String,
    padding_vertical: String,

    // Mobile
    mobile_breakpoint: String,
    mobile_menu_style: String,
    mobile_menu_position: String,
    mobile_menu_animation: String,
    mobile_menu_background: String,

    // Search
    search_enabled: bool,
    search_placeholder: String,
    search_style: String,

    // Social
    social_enabled: bool,
    social_position: String,
    social_links: Vec<SocialLink>,
    social_icon_size: String,
    social_icon_color: String,
    social_icon_hover_color: String,

    // Dropdown
    dropdown_style: String,
    dropdown_animation: String,
    dropdown_background: String,
    dropdown_border_radius: String,
    dropdown_shadow: String,

    // Announcement
    announcement_enabled: bool,
    announcement_text: String,
    announcement_url: String,
    announcement_background: String,
    announcement_text_color: String,
    announcement_dismissible: bool,

    // Scroll
    scroll_behavior: String,
    scroll_background_color: String,
    scroll_shadow_enabled: bool,

    // Advanced
    aria_label: String,
    custom_class: String,
    custom_id: String,
    custom_hover_css: String,
}

fn is_custom_color(value: &str, defaults: &[&str]) -> bool {
    let trimmed = value.trim();
    !trimmed.is_empty()
        && !defaults
            .iter()
            .any(|default| trimmed.eq_ignore_ascii_case(default))
}

fn sanitize_style_block_css(css: &str) -> String {
    css.replace("</style", "<\\/style")
}

fn expand_navbar_link_css(css: &str) -> String {
    css.lines()
        .map(|line| {
            let Some(open_brace_index) = line.find('{') else {
                return line.to_string();
            };
            let (selector_text, declaration_start) = line.split_at(open_brace_index);
            let leading_space_len = selector_text.len() - selector_text.trim_start().len();
            let leading_space = &selector_text[..leading_space_len];
            let selector = selector_text.trim();

            if selector.starts_with('@') || selector.is_empty() {
                return line.to_string();
            }

            let mut expanded_selectors = Vec::new();
            let mut changed = false;
            for selector_part in selector.split(',') {
                let trimmed_selector = selector_part.trim();
                if trimmed_selector == "a"
                    || trimmed_selector.starts_with("a:")
                    || trimmed_selector.starts_with("a::")
                {
                    let suffix = &trimmed_selector[1..];
                    expanded_selectors.push(format!(".navbar.navbar .navbar__menu-link{}", suffix));
                    expanded_selectors
                        .push(format!(".navbar.navbar .navbar__submenu-link{}", suffix));
                    changed = true;
                } else {
                    expanded_selectors.push(trimmed_selector.to_string());
                }
            }

            if changed {
                format!(
                    "{}{}{}",
                    leading_space,
                    expanded_selectors.join(", "),
                    declaration_start
                )
            } else {
                line.to_string()
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        // Try to parse as-is first, then try with flexible field names
        let nav: NavBarData = match serde_json::from_str(&data) {
            Ok(n) => n,
            Err(e) => {
                // Log error as HTML comment for debugging
                let mut error_html = String::new();
                error_html.push_str(&format!(
                    "<!-- NavBar JSON parse error: {} -->\n",
                    escape_html(&e.to_string())
                ));
                error_html.push_str(&format!(
                    "<!-- Input data preview: {} -->\n",
                    escape_html(&data.chars().take(500).collect::<String>())
                ));

                // Return error message visible in HTML
                let error_classes = ClassBuilder::new("navbar").add("navbar--error").build();
                return format!(
                    r#"{}
                    <nav class="{}">
                        <div class="navbar__container">
                            <div class="navbar__error-message" style="color: red; padding: 1rem;">
                                NavBar plugin error: Failed to parse configuration. Check browser console.
                            </div>
                        </div>
                    </nav>"#,
                    error_html,
                    escape_attr(&error_classes)
                );
            }
        };

        let mut html = String::with_capacity(8192);

        // Build announcement bar if enabled
        if nav.announcement_enabled && !nav.announcement_text.is_empty() {
            html.push_str(&build_announcement_bar(&nav));
        }

        // ── Classes ──────────────────────────────────────────────────────
        // Only structural/state classes — not one-value-to-one-class mappings.
        let layout_type = if nav.layout_type.is_empty() {
            "standard"
        } else {
            &nav.layout_type
        };
        let position = match nav.position.as_str() {
            "" => "static",
            "sticky" => "fixed",
            value => value,
        };
        let container_width = if nav.container_width.is_empty() {
            "wide"
        } else {
            &nav.container_width
        };
        let item_placement = match nav.item_placement.as_str() {
            "" | "centered" => "center",
            "space_between" => "right",
            "left" | "center" | "right" => nav.item_placement.as_str(),
            _ => "center",
        };
        let height = if nav.height.is_empty() {
            "normal"
        } else {
            &nav.height
        };
        let background_type = if nav.background_type.is_empty() {
            "solid"
        } else {
            &nav.background_type
        };
        let mobile_breakpoint = if nav.mobile_breakpoint.is_empty() {
            "md"
        } else {
            &nav.mobile_breakpoint
        };
        let mobile_menu_style = if nav.mobile_menu_style.is_empty() {
            "hamburger"
        } else {
            &nav.mobile_menu_style
        };
        let mobile_menu_position = if nav.mobile_menu_position.is_empty() {
            "right"
        } else {
            &nav.mobile_menu_position
        };
        let mobile_menu_animation = if nav.mobile_menu_animation.is_empty() {
            "slide"
        } else {
            &nav.mobile_menu_animation
        };
        let scroll_behavior = if nav.scroll_behavior.is_empty() {
            "none"
        } else {
            &nav.scroll_behavior
        };
        let border_pos = match nav.border_position.as_str() {
            "" | "none" => "bottom",
            "both" | "all" => "whole",
            value => value,
        };
        let border_width = if nav.border_width.is_empty() {
            "thin"
        } else {
            &nav.border_width
        };
        let shadow_size = if nav.shadow_size.is_empty() {
            "sm"
        } else {
            &nav.shadow_size
        };
        let dropdown_style = if nav.dropdown_style.is_empty() {
            "simple"
        } else {
            &nav.dropdown_style
        };
        let dropdown_animation = if nav.dropdown_animation.is_empty() {
            "fade"
        } else {
            &nav.dropdown_animation
        };
        let dropdown_border_radius = if nav.dropdown_border_radius.is_empty() {
            "md"
        } else {
            &nav.dropdown_border_radius
        };
        let dropdown_shadow = if nav.dropdown_shadow.is_empty() {
            "md"
        } else {
            &nav.dropdown_shadow
        };
        let menu_item_hover_effect = if nav.menu_item_hover_effect.is_empty() {
            "highlight"
        } else {
            &nav.menu_item_hover_effect
        };
        let has_custom_hover_css = !nav.custom_hover_css.trim().is_empty();

        let classes = ClassBuilder::new("navbar")
            // Layout type (structural — affects layout)
            .add_if(layout_type == "standard", "navbar--layout-standard")
            .add_if(layout_type == "centered", "navbar--layout-centered")
            .add_if(layout_type == "split", "navbar--layout-split")
            .add_if(layout_type == "minimal", "navbar--layout-minimal")
            // Position (structural — affects layout)
            .add_if(position == "static", "navbar--position-static")
            .add_if(position == "fixed", "navbar--position-fixed")
            // Container width (structural — affects layout)
            .add_if(container_width == "narrow", "navbar--container-narrow")
            .add_if(container_width == "medium", "navbar--container-medium")
            .add_if(container_width == "wide", "navbar--container-wide")
            .add_if(container_width == "full", "navbar--container-full")
            // Menu placement
            .add_if(item_placement == "left", "navbar--menu-placement-left")
            .add_if(item_placement == "center", "navbar--menu-placement-center")
            .add_if(item_placement == "right", "navbar--menu-placement-right")
            // Height (structural — affects layout)
            .add_if(height == "normal", "navbar--height-normal")
            .add_if(height == "compact", "navbar--height-compact")
            .add_if(height == "tall", "navbar--height-tall")
            // Background type (structural — affects rendering)
            .add_if(background_type == "solid", "navbar--bg-solid")
            .add_if(background_type == "gradient", "navbar--bg-gradient")
            .add_if(background_type == "blur", "navbar--bg-blur")
            .add_if(background_type == "transparent", "navbar--bg-transparent")
            // Mobile breakpoint (structural — affects layout)
            .add_if(mobile_breakpoint == "sm", "navbar--mobile-sm")
            .add_if(mobile_breakpoint == "md", "navbar--mobile-md")
            .add_if(mobile_breakpoint == "lg", "navbar--mobile-lg")
            // Mobile menu style (structural — affects rendering)
            .add_if(
                mobile_menu_style == "hamburger",
                "navbar--mobile-menu-hamburger",
            )
            .add_if(mobile_menu_style == "dots", "navbar--mobile-menu-dots")
            .add_if(mobile_menu_style == "text", "navbar--mobile-menu-text")
            // Mobile menu position (structural — affects layout)
            .add_if(
                mobile_menu_position == "left",
                "navbar--mobile-position-left",
            )
            .add_if(
                mobile_menu_position == "right",
                "navbar--mobile-position-right",
            )
            .add_if(
                mobile_menu_position == "fullscreen",
                "navbar--mobile-position-fullscreen",
            )
            // Mobile menu animation (structural — affects behavior)
            .add_if(
                mobile_menu_animation == "slide",
                "navbar--mobile-anim-slide",
            )
            .add_if(mobile_menu_animation == "fade", "navbar--mobile-anim-fade")
            .add_if(mobile_menu_animation == "push", "navbar--mobile-anim-push")
            // Scroll behavior (structural — affects behavior)
            .add_if(scroll_behavior == "none", "navbar--scroll-none")
            .add_if(scroll_behavior == "shrink", "navbar--scroll-shrink")
            .add_if(
                scroll_behavior == "hide-on-scroll-down",
                "navbar--scroll-hide",
            )
            .add_if(
                scroll_behavior == "change-background",
                "navbar--scroll-change-bg",
            )
            // Border (state)
            .add_if(nav.border_enabled, "navbar--has-border")
            .add_if(
                nav.border_enabled && border_pos == "top",
                "navbar--border-top",
            )
            .add_if(
                nav.border_enabled && border_pos == "bottom",
                "navbar--border-bottom",
            )
            .add_if(
                nav.border_enabled && border_pos == "whole",
                "navbar--border-whole",
            )
            .add_if(
                nav.border_enabled && border_pos == "sides",
                "navbar--border-sides",
            )
            .add_if(
                nav.border_enabled && border_width == "thin",
                "navbar--border-width-thin",
            )
            .add_if(
                nav.border_enabled && (border_width == "medium" || border_width == "normal"),
                "navbar--border-width-normal",
            )
            .add_if(
                nav.border_enabled && border_width == "thick",
                "navbar--border-width-thick",
            )
            // Shadow (state)
            .add_if(nav.shadow_enabled, "navbar--has-shadow")
            .add_if(
                nav.shadow_enabled && shadow_size == "sm",
                "navbar--shadow-sm",
            )
            .add_if(
                nav.shadow_enabled && shadow_size == "md",
                "navbar--shadow-md",
            )
            .add_if(
                nav.shadow_enabled && shadow_size == "lg",
                "navbar--shadow-lg",
            )
            .add_if(
                nav.shadow_enabled && shadow_size == "xl",
                "navbar--shadow-xl",
            )
            // Dropdown styling (structural — affects rendering)
            .add_if(dropdown_style == "simple", "navbar--dropdown-simple")
            .add_if(dropdown_style == "card", "navbar--dropdown-card")
            .add_if(dropdown_style == "mega", "navbar--dropdown-mega")
            .add_if(dropdown_animation == "fade", "navbar--dropdown-anim-fade")
            .add_if(dropdown_animation == "slide", "navbar--dropdown-anim-slide")
            .add_if(dropdown_animation == "scale", "navbar--dropdown-anim-scale")
            .add_if(
                dropdown_border_radius == "none",
                "navbar--dropdown-radius-none",
            )
            .add_if(dropdown_border_radius == "sm", "navbar--dropdown-radius-sm")
            .add_if(dropdown_border_radius == "md", "navbar--dropdown-radius-md")
            .add_if(dropdown_border_radius == "lg", "navbar--dropdown-radius-lg")
            .add_if(dropdown_shadow == "none", "navbar--dropdown-shadow-none")
            .add_if(dropdown_shadow == "sm", "navbar--dropdown-shadow-sm")
            .add_if(dropdown_shadow == "md", "navbar--dropdown-shadow-md")
            .add_if(dropdown_shadow == "lg", "navbar--dropdown-shadow-lg")
            // Menu hover behavior
            .add_if(has_custom_hover_css, "navbar--custom-hover")
            .add_if(
                !has_custom_hover_css && menu_item_hover_effect == "highlight",
                "navbar--hover-highlight",
            )
            .add_if(
                !has_custom_hover_css && menu_item_hover_effect == "color",
                "navbar--hover-color",
            )
            .add_if(
                !has_custom_hover_css && menu_item_hover_effect == "underline",
                "navbar--hover-underline",
            )
            .add_if(
                !has_custom_hover_css && menu_item_hover_effect == "lift",
                "navbar--hover-lift",
            )
            .add_if(
                !has_custom_hover_css && menu_item_hover_effect == "background",
                "navbar--hover-background",
            )
            .add_if(
                !has_custom_hover_css && menu_item_hover_effect == "none",
                "navbar--hover-none",
            )
            // Custom class
            .add_if(
                !nav.custom_class.is_empty(),
                &escape_attr(&nav.custom_class),
            )
            .build();

        // ── Styles (CSS custom properties) ───────────────────────────────
        // Value-based properties are set as CSS vars. The theme CSS reads them
        // via var(--navbar-*, fallback). Adding a new value requires ZERO changes
        // to CSS — only Rust.
        let mut style = StyleBuilder::new();

        // Background
        match nav.background_type.as_str() {
            "solid" | "" if is_custom_color(&nav.background_color, &["#ffffff"]) => {
                style = style.var("--navbar-bg-color", &nav.background_color);
            }
            "gradient" if !nav.background_gradient.is_empty() => {
                style = style.raw(&format!(
                    "background: {}",
                    escape_attr(&nav.background_gradient)
                ));
            }
            "blur" => {
                if is_custom_color(&nav.background_color, &["#ffffff"]) {
                    style = style.var("--navbar-bg-color", &nav.background_color);
                }
                let blur = match nav.background_blur_amount.as_str() {
                    "sm" => "4px",
                    "lg" => "16px",
                    _ => "8px",
                };
                style = style.var("--navbar-blur", blur);
            }
            _ => {}
        }

        // Background opacity (works for all background types)
        if nav.background_opacity > 0.0 && nav.background_opacity < 1.0 {
            style = style.var("--navbar-bg-opacity", &nav.background_opacity.to_string());
        }

        // Position offset
        if !nav.position_offset.is_empty() && nav.position != "static" {
            style = style.var("--navbar-top-offset", &spacing_to_css(&nav.position_offset));
        }

        // Border color
        if nav.border_enabled && is_custom_color(&nav.border_color, &["#e2e8f0"]) {
            style = style.var("--navbar-border-color", &nav.border_color);
        }

        // Border style
        if nav.border_enabled && !nav.border_style.is_empty() {
            style = style.var("--navbar-border-style", &nav.border_style);
        }

        // Shadow color
        if nav.shadow_enabled && !nav.shadow_color.is_empty() {
            style = style.var("--navbar-shadow-color", &nav.shadow_color);
        }

        // Padding
        if !nav.padding_horizontal.is_empty() {
            style = style.var(
                "--navbar-padding-x",
                &spacing_to_css(&nav.padding_horizontal),
            );
        }
        if !nav.padding_vertical.is_empty() {
            style = style.var("--navbar-padding-y", &spacing_to_css(&nav.padding_vertical));
        }

        // Scroll background
        if is_custom_color(&nav.scroll_background_color, &["#ffffff"]) {
            style = style.var("--navbar-scroll-bg", &nav.scroll_background_color);
        }

        // Mobile menu background
        if is_custom_color(&nav.mobile_menu_background, &["#ffffff"]) {
            style = style.var("--navbar-mobile-bg", &nav.mobile_menu_background);
        }

        // Dropdown background
        if is_custom_color(&nav.dropdown_background, &["#ffffff"]) {
            style = style.var("--navbar-dropdown-bg", &nav.dropdown_background);
        }

        // Share menu colors with the mobile menu, which is outside the nav element.
        style = menu_color_style(&nav, style);

        // Menu item size
        if !nav.menu_item_size.is_empty() && nav.menu_item_size != "auto" {
            style = style.var("--navbar-item-size", size_to_css(&nav.menu_item_size));
        }

        // Menu item weight
        if !nav.menu_item_weight.is_empty() && nav.menu_item_weight != "auto" {
            style = style.var("--navbar-item-weight", weight_to_css(&nav.menu_item_weight));
        }

        // Menu item spacing
        if !nav.menu_item_spacing.is_empty() {
            style = style.var(
                "--navbar-item-spacing",
                &spacing_to_css(&nav.menu_item_spacing),
            );
        }

        // Social icon colors
        if is_custom_color(&nav.social_icon_color, &["#64748b"]) {
            style = style.var("--navbar-social-color", &nav.social_icon_color);
        }
        if is_custom_color(&nav.social_icon_hover_color, &["#0f172a"]) {
            style = style.var("--navbar-social-hover-color", &nav.social_icon_hover_color);
        }

        // Social icon size
        if !nav.social_icon_size.is_empty() && nav.social_icon_size != "auto" {
            style = style.var(
                "--navbar-social-icon-size",
                size_to_css(&nav.social_icon_size),
            );
        }

        // Logo text color
        if is_custom_color(&nav.logo_text_color, &["#0f172a"]) {
            style = style.var("--navbar-logo-color", &nav.logo_text_color);
        }

        // CTA colors
        if is_custom_color(&nav.cta_color, &["#2563eb"]) {
            style = style.var("--navbar-cta-bg", &nav.cta_color);
        }
        if is_custom_color(&nav.cta_text_color, &["#ffffff"]) {
            style = style.var("--navbar-cta-color", &nav.cta_text_color);
        }

        // CTA size
        if !nav.cta_size.is_empty() && nav.cta_size != "auto" {
            style = style.var("--navbar-cta-size", size_to_css(&nav.cta_size));
        }

        // CTA border radius
        if !nav.cta_border_radius.is_empty() && nav.cta_border_radius != "auto" {
            let radius_value = match nav.cta_border_radius.as_str() {
                "none" => "0",
                "sm" => "4px",
                "md" => "8px",
                "lg" => "12px",
                "xl" => "16px",
                "full" => "9999px",
                _ => &nav.cta_border_radius,
            };
            style = style.var("--navbar-cta-radius", radius_value);
        }

        let style_attr = style.build_attr();

        // ID attribute
        let id_attr = if !nav.custom_id.is_empty() {
            format!(r#" id="{}""#, escape_attr(&nav.custom_id))
        } else {
            String::new()
        };

        // Aria label
        let aria = if nav.aria_label.is_empty() {
            "Main navigation"
        } else {
            &nav.aria_label
        };

        // Data attributes for JS behavior
        let mut data_attrs = Vec::new();
        if nav.scroll_shadow_enabled {
            data_attrs.push("data-scroll-shadow=\"true\"".to_string());
        }
        let data_attr_str = if data_attrs.is_empty() {
            String::new()
        } else {
            format!(" {}", data_attrs.join(" "))
        };

        // Open nav element
        html.push_str(&format!(
            r#"<nav class="{}" aria-label="{}"{}{}{}>"#,
            escape_attr(&classes),
            escape_attr(aria),
            id_attr,
            style_attr,
            data_attr_str
        ));

        // Inner container
        html.push_str(r#"<div class="navbar__container">"#);

        html.push_str(&build_ordered_navbar_elements(&nav));

        // Build mobile toggle
        html.push_str(&build_mobile_toggle(&nav));

        // Close inner container
        html.push_str("</div>");

        // Close nav element
        html.push_str("</nav>");

        // Build mobile menu OUTSIDE nav element to avoid stacking context issues
        html.push_str(&build_mobile_menu(&nav));

        if !nav.custom_hover_css.trim().is_empty() {
            let custom_hover_css = expand_navbar_link_css(&nav.custom_hover_css);
            html.push_str(&format!(
                r#"<style type="text/css">{}
.navbar.navbar .navbar__menu-link,
.navbar.navbar .navbar__submenu-link {{
  display: inline-flex;
  align-items: center;
}}
.navbar.navbar .navbar__submenu-link {{
  width: 100%;
  box-sizing: border-box;
}}
.navbar.navbar .navbar__menu-icon,
.navbar.navbar .navbar__submenu-icon {{
  flex: 0 0 auto;
}}</style>"#,
                sanitize_style_block_css(&custom_hover_css)
            ));
        }

        // Add inline JavaScript for interactivity
        html.push_str(&build_inline_script(&nav));

        html
    }
}

fn build_inline_script(nav: &NavBarData) -> String {
    let mut script_parts = Vec::new();

    // Announcement bar dismiss functionality
    if nav.announcement_enabled && nav.announcement_dismissible {
        script_parts.push(
            r#"
    // Announcement dismiss
    (() => {
        const announcement = document.querySelector('.navbar-announcement');
        if (!announcement) return;
        
        // Check if already dismissed
        try {
            if (sessionStorage.getItem('navbar-announcement-dismissed') === 'true') {
                announcement.style.display = 'none';
                return;
            }
        } catch {}
        
        // Setup dismiss button
        const dismissBtn = announcement.querySelector('.navbar-announcement__dismiss');
        if (dismissBtn) {
            dismissBtn.addEventListener('click', () => {
                announcement.style.display = 'none';
                try { sessionStorage.setItem('navbar-announcement-dismissed', 'true'); } catch {}
            });
        }
    })();
        "#
            .to_string(),
        );
    }

    // Current-page state is independent of the manually highlighted menu item.
    script_parts.push(include_str!("current-page.js").to_string());

    // Mobile menu toggle
    script_parts.push(
        r#"
    (() => {
        const toggle = document.querySelector('.navbar__mobile-toggle');
        const menu = document.querySelector('.navbar__mobile-menu');
        if (!toggle || !menu) return;
        
        const closeMenu = () => {
            toggle.setAttribute('aria-expanded', 'false');
            menu.setAttribute('aria-hidden', 'true');
            menu.classList.remove('navbar__mobile-menu--open');
            toggle.classList.remove('navbar__mobile-toggle--active');
            document.body.classList.remove('navbar-mobile-open');
        };
        
        toggle.addEventListener('click', () => {
            const expanded = toggle.getAttribute('aria-expanded') === 'true';
            toggle.setAttribute('aria-expanded', String(!expanded));
            menu.setAttribute('aria-hidden', String(expanded));
            menu.classList.toggle('navbar__mobile-menu--open', !expanded);
            toggle.classList.toggle('navbar__mobile-toggle--active', !expanded);
            document.body.classList.toggle('navbar-mobile-open', !expanded);
        });
        
        // Release the scroll lock before a native link follows its fragment.
        // Click also covers keyboard activation; submenu buttons stay open.
        menu.addEventListener('click', (event) => {
            if (event.target instanceof Element && event.target.closest('a[href]')) {
                closeMenu();
            }
        });

        // Close menu when clicking on overlay (body::before)
        document.addEventListener('click', (e) => {
            if (document.body.classList.contains('navbar-mobile-open')) {
                // Check if click is outside the menu
                if (!menu.contains(e.target) && !toggle.contains(e.target)) {
                    closeMenu();
                }
            }
        });
        
        // Close menu on escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && document.body.classList.contains('navbar-mobile-open')) {
                closeMenu();
            }
        });
    })();
    "#
        .to_string(),
    );

    // Mobile submenu toggle
    script_parts.push(
        r#"
    (() => {
        const submenuToggles = document.querySelectorAll('.navbar__mobile-submenu-toggle');
        submenuToggles.forEach(btn => {
            btn.addEventListener('click', () => {
                const expanded = btn.getAttribute('aria-expanded') === 'true';
                btn.setAttribute('aria-expanded', String(!expanded));
                const submenu = btn.nextElementSibling;
                if (submenu) submenu.classList.toggle('navbar__mobile-submenu--open', !expanded);
            });
        });
    })();
    "#
        .to_string(),
    );

    // Search toggle (if enabled with expandable style)
    if nav.search_enabled
        && (nav.search_style.is_empty()
            || nav.search_style == "icon-only"
            || nav.search_style == "expandable")
    {
        script_parts.push(
            r#"
    // Search toggle
    (() => {
        const searchToggle = document.querySelector('.navbar__search-toggle');
        const searchDropdown = document.querySelector('.navbar__search-dropdown');
        if (!searchToggle || !searchDropdown) return;
        
        searchToggle.addEventListener('click', () => {
            const expanded = searchToggle.getAttribute('aria-expanded') === 'true';
            searchToggle.setAttribute('aria-expanded', String(!expanded));
            searchDropdown.classList.toggle('navbar__search-dropdown--open', !expanded);
            if (!expanded) {
                const input = searchDropdown.querySelector('.navbar__search-input');
                if (input) input.focus();
            }
        });
        
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.navbar__search')) {
                searchToggle.setAttribute('aria-expanded', 'false');
                searchDropdown.classList.remove('navbar__search-dropdown--open');
            }
        });
    })();
        "#
            .to_string(),
        );
    }

    // Desktop dropdown menus (hover + click support)
    script_parts.push(r#"
    // Desktop dropdown menus
    (() => {
        const menuItems = document.querySelectorAll('.navbar__menu-item--has-submenu');
        menuItems.forEach(item => {
            const link = item.querySelector('.navbar__menu-link');
            const submenu = item.querySelector('.navbar__submenu');
            if (!link || !submenu) return;
            
            item.addEventListener('mouseenter', () => submenu.classList.add('navbar__submenu--open'));
            item.addEventListener('mouseleave', () => submenu.classList.remove('navbar__submenu--open'));
            link.addEventListener('click', (e) => {
                if (window.innerWidth <= 1024) {
                    e.preventDefault();
                    submenu.classList.toggle('navbar__submenu--open');
                }
            });
        });
    })();
    "#.to_string());

    // Scroll behavior
    if !nav.scroll_behavior.is_empty() && nav.scroll_behavior != "none" {
        let scroll_script = match nav.scroll_behavior.as_str() {
            "shrink" => {
                r#"
    // Scroll shrink behavior
    (() => {
        const navbar = document.querySelector('.navbar');
        if (!navbar) return;
        let scrolled = false;
        window.addEventListener('scroll', () => {
            if (window.scrollY > 50 && !scrolled) {
                scrolled = true;
                navbar.classList.add('navbar--scrolled', 'navbar--shrink');
            } else if (window.scrollY <= 50 && scrolled) {
                scrolled = false;
                navbar.classList.remove('navbar--scrolled', 'navbar--shrink');
            }
        });
    })();
            "#
            }
            "hide-on-scroll-down" => {
                r#"
    // Hide on scroll down behavior
    (() => {
        const navbar = document.querySelector('.navbar');
        if (!navbar) return;
        let lastScroll = 0;
        window.addEventListener('scroll', () => {
            const currentScroll = window.scrollY;
            if (currentScroll > lastScroll && currentScroll > 100) {
                navbar.classList.add('navbar--hidden');
            } else {
                navbar.classList.remove('navbar--hidden');
            }
            lastScroll = currentScroll;
        });
    })();
            "#
            }
            "change-background" => {
                r#"
    // Change background on scroll
    (() => {
        const navbar = document.querySelector('.navbar');
        if (!navbar) return;
        let scrolled = false;
        window.addEventListener('scroll', () => {
            if (window.scrollY > 50 && !scrolled) {
                scrolled = true;
                navbar.classList.add('navbar--scrolled');
            } else if (window.scrollY <= 50 && scrolled) {
                scrolled = false;
                navbar.classList.remove('navbar--scrolled');
            }
        });
    })();
            "#
            }
            _ => "",
        };
        if !scroll_script.is_empty() {
            script_parts.push(scroll_script.to_string());
        }
    }

    // Scroll shadow
    if nav.scroll_shadow_enabled {
        script_parts.push(
            r#"
    // Scroll shadow
    (() => {
        const navbar = document.querySelector('.navbar[data-scroll-shadow]');
        if (!navbar) return;
        window.addEventListener('scroll', () => {
            navbar.classList.toggle('navbar--shadow-active', window.scrollY > 10);
        });
    })();
        "#
            .to_string(),
        );
    }

    if script_parts.is_empty() {
        return String::new();
    }

    // Add minimal critical CSS for interactive states
    // Breakpoint values based on mobile_breakpoint setting
    let (mobile_max, desktop_min) = match nav.mobile_breakpoint.as_str() {
        "sm" => ("575px", "576px"),
        "lg" => ("991px", "992px"),
        _ => ("767px", "768px"), // md default
    };

    let critical_css = format!(
        r#"<style type="text/css">
    .navbar {{ position: relative; container-type: inline-size; max-width: 100%; box-sizing: border-box; }}
    .navbar__logo-image-frame {{ position: relative; display: inline-flex; max-width: 100%; overflow: hidden; flex: 0 1 auto; }}
    .navbar__logo-image {{ display: block; height: var(--navbar-logo-image-height, 2.5rem); width: auto; max-width: min(var(--navbar-logo-image-width, 100%), 100%); object-fit: contain; flex: 0 0 auto; transform: scale(var(--navbar-logo-image-scale, 1)); transform-origin: var(--navbar-logo-image-position-x, 50%) var(--navbar-logo-image-position-y, 50%); object-position: var(--navbar-logo-image-position-x, 50%) var(--navbar-logo-image-position-y, 50%); }}
    .navbar__container {{ display: grid; align-items: center; min-width: 0; box-sizing: border-box; }}
    .navbar__brand {{ display: flex; align-items: center; justify-self: start; min-width: 0; gap: 0.5rem; }}
    .navbar__menu {{ display: flex; justify-self: center; flex-wrap: wrap; min-width: 0; max-width: 100%; width: 100%; list-style: none; margin: 0; padding: 0; gap: 1rem; }}
    .navbar__menu--single {{ flex: 0 0 auto; margin: 0; }}
    .navbar__menu--align-left {{ justify-content: flex-start; }}
    .navbar__menu--align-center {{ justify-content: center; }}
    .navbar__menu--align-right {{ justify-content: flex-end; }}
    .navbar__container {{ grid-template-columns: auto minmax(0, 1fr) auto; }}
    .navbar__brand {{ grid-column: 1; grid-row: 1; }}
    .navbar__menu {{ grid-column: 2; }}
    .navbar__actions {{ grid-column: 3; }}
    .navbar--menu-placement-left .navbar__menu {{ justify-content: flex-start; }}
    .navbar--menu-placement-center .navbar__menu {{ justify-content: center; }}
    .navbar--menu-placement-right .navbar__menu {{ justify-content: flex-end; }}
    .navbar__actions {{ display: flex; flex-wrap: wrap; justify-self: end; justify-content: flex-end; min-width: 0; }}
    .navbar__menu-item {{ position: relative; }}
    .navbar__submenu {{ display: none; position: absolute; top: 100%; left: 0; min-width: 200px; z-index: 1000; background: var(--navbar-dropdown-bg, var(--theme-background, #fff)); box-shadow: 0 4px 12px rgba(0,0,0,0.1); list-style: none; padding: 0.5rem 0; margin: 0; }}
    .navbar__submenu--open,
    .navbar__menu-item--has-submenu:hover > .navbar__submenu,
    .navbar__menu-item--has-submenu:focus-within > .navbar__submenu {{ display: block; }}
    .navbar__mobile-menu {{ display: none; position: fixed !important; top: 0; right: 0; bottom: 0; width: 300px; max-width: 80vw; z-index: 99999 !important; isolation: isolate; background: var(--navbar-mobile-bg, var(--theme-background, #fff)); transform: translateX(100%); transition: transform 0.3s ease; overflow-y: auto; }}
    .navbar__mobile-menu--open {{ display: block; transform: translateX(0); }}
    .navbar__mobile-menu--position-left {{ left: 0; right: auto; transform: translateX(-100%); }}
    .navbar__mobile-menu--position-left.navbar__mobile-menu--open {{ transform: translateX(0); }}
    .navbar__mobile-menu--position-fullscreen {{ width: 100%; max-width: 100%; }}
    .navbar__mobile-nav {{ list-style: none; padding: 1rem; margin: 0; }}
    .navbar__mobile-submenu {{ display: none; list-style: none; padding-left: 1rem; margin: 0; }}
    .navbar__mobile-submenu--open {{ display: block; }}
    .navbar__search-dropdown {{ display: none; position: absolute; top: 100%; right: 0; z-index: 1000; background: var(--theme-background, #fff); padding: 0.5rem; box-shadow: 0 4px 12px rgba(0,0,0,0.1); }}
    .navbar__search-dropdown--open {{ display: block; }}
    .navbar--hidden {{ transform: translateY(-100%); transition: transform 0.3s ease; }}
    .navbar--shrink {{ padding-top: 0.25rem !important; padding-bottom: 0.25rem !important; transition: padding 0.3s ease; }}
    .navbar-announcement {{ display: block; text-align: center; padding: 0.5rem 1rem; background: var(--announcement-bg, var(--theme-primary, #333)); color: var(--announcement-color, #fff); }}
    .navbar-announcement__container {{ display: flex; align-items: center; justify-content: center; gap: 1rem; }}
    .navbar-announcement__dismiss {{ background: none; border: none; cursor: pointer; color: inherit; padding: 0.25rem; }}
    .navbar__mobile-toggle {{ display: none; grid-column: 3; grid-row: 1; justify-self: end; margin-left: auto; flex: 0 0 auto; background: none; border: none; cursor: pointer; padding: 0.5rem; }}
    .navbar__mobile-toggle-icon {{ display: flex; flex-direction: column; gap: 4px; }}
    .navbar__mobile-toggle-icon span {{ display: block; width: 24px; height: 2px; background: currentColor; transition: transform 0.3s ease; }}
    .navbar__mobile-toggle--active .navbar__mobile-toggle-icon span:nth-child(1) {{ transform: translateY(6px) rotate(45deg); }}
    .navbar__mobile-toggle--active .navbar__mobile-toggle-icon span:nth-child(2) {{ opacity: 0; }}
    .navbar__mobile-toggle--active .navbar__mobile-toggle-icon span:nth-child(3) {{ transform: translateY(-6px) rotate(-45deg); }}
    .navbar__appearance {{ display:inline-flex; align-items:center; gap:.4rem; margin-inline:.5rem; }}
    .cms-appearance__toggle {{ display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; width:72px; min-height:44px; margin:0; padding:4px; border:0; border-radius:999px; background:transparent; color:var(--theme-text-muted,#64748b); cursor:pointer; -webkit-tap-highlight-color:transparent; }}
    .cms-appearance__track {{ position:relative; display:block; width:64px; height:32px; border:1px solid var(--theme-border,#cbd5e1); border-radius:999px; background:var(--theme-surface,#f1f5f9); box-sizing:border-box; transition:background .2s,border-color .2s; }}
    .cms-appearance__thumb {{ position:absolute; top:2px; left:2px; width:26px; height:26px; border-radius:50%; background:var(--theme-surface-elevated,#fff); box-shadow:0 1px 4px #00000024; transition:transform .2s ease,background .2s; }}
    .cms-appearance__sun,.cms-appearance__moon {{ position:absolute; top:7px; transition:color .2s; }}
    .cms-appearance__sun {{ left:7px; }}
    .cms-appearance__moon {{ right:7px; }}
    .cms-appearance__toggle[aria-checked="true"] .cms-appearance__thumb {{ transform:translateX(32px); }}
    .cms-appearance__toggle[aria-checked="false"] .cms-appearance__sun,.cms-appearance__toggle[aria-checked="true"] .cms-appearance__moon {{ color:var(--theme-primary,#146c4c); }}
    .cms-appearance__toggle:hover .cms-appearance__track {{ border-color:var(--theme-primary,#146c4c); }}
    .cms-appearance__toggle:focus-visible {{ outline:2px solid var(--theme-primary,#146c4c); outline-offset:2px; }}
    @media(prefers-reduced-motion:reduce) {{ .cms-appearance__toggle * {{ transition:none; }} }}
    .navbar__container:has(.navbar__appearance) {{ grid-template-columns:auto minmax(0,1fr) auto auto; }}
    .navbar__container:has(.navbar__appearance)>.navbar__mobile-toggle {{ grid-column:4; }}
    @media (max-width: {mobile_max}) {{ .navbar .navbar__actions:has(>.navbar__appearance) {{ display:flex; }} .navbar .navbar__actions:has(>.navbar__appearance)>:not(.navbar__appearance) {{ display:none; }} }}
    @container (max-width: {mobile_max}) {{ .navbar .navbar__actions:has(>.navbar__appearance) {{ display:flex; }} .navbar .navbar__actions:has(>.navbar__appearance)>:not(.navbar__appearance) {{ display:none; }} }}
    body.navbar-mobile-open {{ overflow: hidden; }}
    body.navbar-mobile-open::before {{ content: ''; position: fixed !important; inset: 0; background: rgba(0, 0, 0, 0.5); z-index: 99998 !important; pointer-events: auto; animation: fadeIn 0.3s ease; }}
    @keyframes fadeIn {{ from {{ opacity: 0; }} to {{ opacity: 1; }} }}
    @media (min-width: {desktop_min}) {{ .navbar__mobile-toggle {{ display: none; }} .navbar__mobile-menu {{ display: none !important; }} body.navbar-mobile-open::before {{ display: none; }} }}
    @media (max-width: {mobile_max}) {{ .navbar__menu {{ display: none; }} .navbar__actions {{ display: none; }} .navbar__mobile-toggle {{ display: flex; }} .navbar--layout-split .navbar__logo {{ position: static; left: auto; transform: none; }} }}
    @container (max-width: {mobile_max}) {{ .navbar__menu {{ display: none; }} .navbar__actions {{ display: none; }} .navbar__mobile-toggle {{ display: flex; }} .navbar--layout-split .navbar__logo {{ position: static; left: auto; transform: none; }} }}
    </style>"#,
        desktop_min = desktop_min,
        mobile_max = mobile_max
    );

    format!(
        r#"{}<script type="module">{}</script>"#,
        critical_css,
        script_parts.join("\n")
    )
}

fn build_announcement_bar(nav: &NavBarData) -> String {
    let classes = ClassBuilder::new("navbar-announcement")
        .add_if(
            nav.announcement_dismissible,
            "navbar-announcement--dismissible",
        )
        .build();

    let mut style = StyleBuilder::new();
    if is_custom_color(&nav.announcement_background, &["#f59e0b"]) {
        style = style.var("--announcement-bg", &nav.announcement_background);
    }
    if is_custom_color(&nav.announcement_text_color, &["#ffffff"]) {
        style = style.var("--announcement-color", &nav.announcement_text_color);
    }

    let style_attr = style.build_attr();

    let content = if !nav.announcement_url.is_empty() {
        format!(
            r#"<a href="{}" class="navbar-announcement__link">{}</a>"#,
            escape_attr(&nav.announcement_url),
            escape_html(&nav.announcement_text)
        )
    } else {
        format!(
            r#"<span class="navbar-announcement__text">{}</span>"#,
            escape_html(&nav.announcement_text)
        )
    };

    let dismiss_btn = if nav.announcement_dismissible {
        r#"<button class="navbar-announcement__dismiss" aria-label="Dismiss announcement" type="button">
            <svg class="navbar-announcement__dismiss-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M18 6L6 18M6 6l12 12"/>
            </svg>
        </button>"#.to_string()
    } else {
        String::new()
    };

    format!(
        r#"<div class="{}"{}><div class="navbar-announcement__container">{}{}</div></div>"#,
        escape_attr(&classes),
        style_attr,
        content,
        dismiss_btn
    )
}

#[allow(dead_code)]
fn build_logo(nav: &NavBarData) -> String {
    let has_image = !nav.logo_image_url.trim().is_empty();
    let has_text = !nav.logo_text.trim().is_empty();
    let logo_type = if nav.logo_type == "none" {
        "none"
    } else if has_image && has_text {
        "both"
    } else if has_image {
        "image"
    } else if has_text {
        "text"
    } else {
        "none"
    };

    if logo_type == "none" {
        return String::new();
    }

    let logo_url = if nav.logo_url.is_empty() {
        "/"
    } else {
        &nav.logo_url
    };
    let logo_text_size = if nav.logo_text_size.is_empty() {
        "xl"
    } else {
        &nav.logo_text_size
    };
    let logo_text_weight = if nav.logo_text_weight.is_empty() {
        "bold"
    } else {
        &nav.logo_text_weight
    };

    // ── Classes ──────────────────────────────────────────────────────
    let logo_classes = ClassBuilder::new("navbar__logo")
        .add_if(logo_type == "image", "navbar__logo--type-image")
        .add_if(logo_type == "text", "navbar__logo--type-text")
        .add_if(logo_type == "both", "navbar__logo--type-both")
        .add_if(logo_type == "none", "navbar__logo--type-none")
        .build();

    // ── Styles (CSS custom properties) ───────────────────────────────
    let mut logo_style = StyleBuilder::new()
        .var("--navbar-logo-image-scale", &format!("{}", nav.logo_image_scale.unwrap_or(100.0).clamp(100.0, 400.0) / 100.0))
        .var("--navbar-logo-image-position-x", &format!("{}%", nav.logo_image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)))
        .var("--navbar-logo-image-position-y", &format!("{}%", nav.logo_image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)));

    // Logo text size
    if !logo_text_size.is_empty() && logo_text_size != "auto" {
        logo_style = logo_style.var(
            "--navbar-logo-text-size",
            heading_size_to_css(logo_text_size),
        );
    }

    // Logo text weight
    if !logo_text_weight.is_empty() && logo_text_weight != "auto" {
        logo_style = logo_style.var("--navbar-logo-text-weight", weight_to_css(logo_text_weight));
    }

    // Logo image dimensions
    if nav.logo_image_size > 0 {
        logo_style = logo_style.var(
            "--navbar-logo-image-height",
            &format!("{}px", nav.logo_image_size),
        );
    } else if !nav.logo_image_height.is_empty() {
        let height_value = match nav.logo_image_height.as_str() {
            "narrow" => "32px",
            "medium" => "40px",
            "wide" => "64px",
            "full" => "auto",
            value => value, // Allow custom CSS values
        };
        logo_style = logo_style.var("--navbar-logo-image-height", height_value);
    }
    if !nav.logo_image_width.is_empty() {
        let width_value = match nav.logo_image_width.as_str() {
            "narrow" => "80px",
            "medium" => "120px",
            "wide" => "160px",
            "full" => "100%",
            value => value, // Allow custom CSS values
        };
        logo_style = logo_style.var("--navbar-logo-image-width", width_value);
    }

    let logo_style_attr = logo_style.build_attr();

    let mut logo_content = String::new();

    // Image
    if logo_type == "image" || logo_type == "both" {
        if !nav.logo_image_url.is_empty() {
            let alt = if nav.logo_image_alt.is_empty() {
                "Logo"
            } else {
                &nav.logo_image_alt
            };
            logo_content.push_str(&format!(
                r#"<span class="navbar__logo-image-frame"><img src="{}" alt="{}" class="navbar__logo-image" loading="eager" fetchpriority="high"></span>"#,
                escape_attr(&nav.logo_image_url),
                escape_attr(alt)
            ));
        }
    }

    // Text
    if logo_type == "text" || logo_type == "both" {
        if !nav.logo_text.is_empty() {
            logo_content.push_str(&format!(
                r#"<span class="navbar__logo-text">{}</span>"#,
                escape_html(&nav.logo_text)
            ));
        }
    }

    format!(
        r#"<a href="{}" class="{}"{}>{}</a>"#,
        escape_attr(logo_url),
        escape_attr(&logo_classes),
        logo_style_attr,
        logo_content
    )
}

fn build_ordered_navbar_elements(nav: &NavBarData) -> String {
    let order = normalized_element_order(nav);
    let mut html = String::new();
    let mut brand_parts = Vec::new();
    let mut menu_keys = Vec::new();
    let mut action_keys = Vec::new();
    let mut reached_actions = false;

    for key in &order {
        if key == "logo:image" {
            brand_parts.push(build_logo_part(nav, "image"));
        } else if key == "logo:brand" {
            brand_parts.push(build_logo_part(nav, "brand"));
        } else if key.starts_with("menu:") {
            menu_keys.push(key.as_str());
        } else if key == "appearance" || key == "cta:primary"
            || key == "cta:secondary"
            || key.starts_with("cta:additional:")
        {
            reached_actions = true;
            action_keys.push(key.as_str());
        } else if key.starts_with("divider:") {
            if reached_actions {
                action_keys.push(key.as_str());
            } else {
                menu_keys.push(key.as_str());
            }
        }
    }

    if nav.social_enabled && nav.social_position == "left" {
        brand_parts.insert(0, build_social_links(nav));
    }

    if !brand_parts.is_empty() {
        html.push_str(&format!(
            r#"<div class="navbar__brand">{}</div>"#,
            brand_parts.join("")
        ));
    }

    html.push_str(&build_navigation_group(nav, &menu_keys));

    let mut actions = Vec::new();
    if nav.search_enabled {
        actions.push(build_search(nav));
    }
    if nav.social_enabled && nav.social_position != "left" && nav.social_position != "right" {
        actions.push(build_social_links(nav));
    }
    if nav.social_enabled && nav.social_position == "right" {
        actions.push(build_social_links(nav));
    }
    for key in action_keys {
        if key == "appearance" {
            actions.push(build_appearance(nav));
        } else if key == "cta:secondary" {
            actions.push(with_navbar_element_key(&build_secondary_cta(nav), key));
        } else if key == "cta:primary" {
            actions.push(with_navbar_element_key(&build_primary_cta(nav), key));
        } else if let Some(index) = key
            .strip_prefix("cta:additional:")
            .and_then(|value| value.parse::<usize>().ok())
        {
            if let Some(cta) = nav.additional_ctas.get(index) {
                actions.push(with_navbar_element_key(&build_additional_cta(cta), key));
            }
        } else if let Some(index) = key
            .strip_prefix("divider:")
            .and_then(|value| value.parse::<usize>().ok())
        {
            if let Some(divider) = nav.dividers.get(index) {
                actions.push(build_divider(divider, key, false));
            }
        }
    }
    if !actions.is_empty() {
        html.push_str(&format!(
            r#"<div class="navbar__actions">{}</div>"#,
            actions.join("")
        ));
    }

    html
}

fn build_appearance(nav: &NavBarData) -> String {
    let dark = nav.appearance.as_ref().is_some_and(|settings| settings.default_mode == "dark");
    let label = if nav.appearance_language.split('-').next() == Some("pl") { "Tryb ciemny" } else { "Dark mode" };
    format!(r#"<span class="navbar__appearance cms-appearance" data-navbar-element-key="appearance"><button type="button" class="cms-appearance__toggle" data-cms-appearance role="switch" aria-label="{label}" aria-checked="{dark}" title="{label}"><span class="cms-appearance__track" aria-hidden="true"><span class="cms-appearance__thumb"></span><svg class="cms-appearance__sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg><svg class="cms-appearance__moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.9 13A9 9 0 0 1 11 3.1a9 9 0 1 0 9.9 9.9Z"/></svg></span></button></span>"#)
}

fn normalized_element_order(nav: &NavBarData) -> Vec<String> {
    let visible = default_element_order(nav);
    let mut order = Vec::new();

    for key in &nav.element_order {
        if visible.iter().any(|visible_key| visible_key == key)
            && !order.iter().any(|ordered_key| ordered_key == key)
        {
            order.push(key.clone());
        }
    }

    for key in visible {
        if !order.iter().any(|ordered_key| ordered_key == &key) {
            order.push(key);
        }
    }

    order
}

fn default_element_order(nav: &NavBarData) -> Vec<String> {
    let mut order = Vec::new();
    if !nav.logo_image_url.trim().is_empty() {
        order.push("logo:image".to_string());
    }
    if !nav.logo_text.trim().is_empty() {
        order.push("logo:brand".to_string());
    }
    for (index, item) in nav.menu_items.iter().enumerate() {
        if !item.label.trim().is_empty() {
            order.push(format!("menu:{}", index));
        }
    }
    if nav.appearance.as_ref().is_some_and(|appearance| appearance.enabled) {
        order.push("appearance".to_string());
    }
    if nav.cta_enabled {
        order.push("cta:primary".to_string());
    }
    if nav.secondary_cta_enabled {
        order.push("cta:secondary".to_string());
    }
    for index in 0..nav.additional_ctas.len() {
        order.push(format!("cta:additional:{}", index));
    }
    for index in 0..nav.dividers.len() {
        order.push(format!("divider:{}", index));
    }
    order
}

fn build_logo_part(nav: &NavBarData, part: &str) -> String {
    let has_image = !nav.logo_image_url.trim().is_empty();
    let has_text = !nav.logo_text.trim().is_empty();

    if (part == "image" && !has_image) || (part == "brand" && !has_text) {
        return String::new();
    }

    let logo_url = if nav.logo_url.is_empty() {
        "/"
    } else {
        &nav.logo_url
    };
    let logo_text_size = if nav.logo_text_size.is_empty() {
        "xl"
    } else {
        &nav.logo_text_size
    };
    let logo_text_weight = if nav.logo_text_weight.is_empty() {
        "bold"
    } else {
        &nav.logo_text_weight
    };
    let element_key = if part == "image" {
        "logo:image"
    } else {
        "logo:brand"
    };
    let logo_classes = ClassBuilder::new("navbar__logo")
        .add("navbar__logo--ordered")
        .add_if(part == "image", "navbar__logo--type-image")
        .add_if(part == "brand", "navbar__logo--type-text")
        .build();

    let mut logo_style = StyleBuilder::new()
        .var("--navbar-logo-image-scale", &format!("{}", nav.logo_image_scale.unwrap_or(100.0).clamp(100.0, 400.0) / 100.0))
        .var("--navbar-logo-image-position-x", &format!("{}%", nav.logo_image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)))
        .var("--navbar-logo-image-position-y", &format!("{}%", nav.logo_image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)));
    if !logo_text_size.is_empty() && logo_text_size != "auto" {
        logo_style = logo_style.var(
            "--navbar-logo-text-size",
            heading_size_to_css(logo_text_size),
        );
    }
    if !logo_text_weight.is_empty() && logo_text_weight != "auto" {
        logo_style = logo_style.var("--navbar-logo-text-weight", weight_to_css(logo_text_weight));
    }
    if nav.logo_image_size > 0 {
        logo_style = logo_style.var(
            "--navbar-logo-image-height",
            &format!("{}px", nav.logo_image_size),
        );
    } else if !nav.logo_image_height.is_empty() {
        let height_value = match nav.logo_image_height.as_str() {
            "narrow" => "32px",
            "medium" => "40px",
            "wide" => "64px",
            "full" => "auto",
            value => value,
        };
        logo_style = logo_style.var("--navbar-logo-image-height", height_value);
    }
    if !nav.logo_image_width.is_empty() {
        let width_value = match nav.logo_image_width.as_str() {
            "narrow" => "80px",
            "medium" => "120px",
            "wide" => "160px",
            "full" => "100%",
            value => value,
        };
        logo_style = logo_style.var("--navbar-logo-image-width", width_value);
    }

    let content = if part == "image" {
        let alt = if nav.logo_image_alt.is_empty() {
            "Logo"
        } else {
            &nav.logo_image_alt
        };
        format!(
            r#"<span class="navbar__logo-image-frame"><img src="{}" alt="{}" class="navbar__logo-image" loading="eager" fetchpriority="high"></span>"#,
            escape_attr(&nav.logo_image_url),
            escape_attr(alt)
        )
    } else {
        format!(
            r#"<span class="navbar__logo-text">{}</span>"#,
            escape_html(&nav.logo_text)
        )
    };

    format!(
        r#"<a href="{}" class="{}" data-navbar-element-key="{}"{}>{}</a>"#,
        escape_attr(logo_url),
        escape_attr(&logo_classes),
        element_key,
        logo_style.build_attr(),
        content
    )
}

// These are website navigation lists, not application menus. Keep native link
// keyboard behavior; role=list preserves list semantics with list-style:none.
#[allow(dead_code)]
fn build_navigation(nav: &NavBarData) -> String {
    if nav.menu_items.is_empty() {
        return String::new();
    }

    let menu_align = if nav.menu_align.is_empty() {
        "center"
    } else {
        &nav.menu_align
    };
    let menu_item_style = if nav.menu_item_style.is_empty() {
        "plain"
    } else {
        &nav.menu_item_style
    };

    // ── Classes ──────────────────────────────────────────────────────
    let menu_classes = ClassBuilder::new("navbar__menu")
        // Menu alignment (structural — affects layout)
        .add_if(menu_align == "left", "navbar__menu--align-left")
        .add_if(menu_align == "center", "navbar__menu--align-center")
        .add_if(menu_align == "right", "navbar__menu--align-right")
        // Menu item style (structural — affects rendering)
        .add_if(menu_item_style == "plain", "navbar__menu--style-plain")
        .add_if(
            menu_item_style == "underline",
            "navbar__menu--style-underline",
        )
        .add_if(menu_item_style == "pill", "navbar__menu--style-pill")
        .add_if(
            menu_item_style == "bordered",
            "navbar__menu--style-bordered",
        )
        .add_if(menu_item_style == "glass", "navbar__menu--style-glass")
        .add_if(menu_item_style == "solid", "navbar__menu--style-solid")
        .build();

    // Menu item size, weight, and spacing are handled via CSS custom properties

    let mut items_html = String::new();

    for (index, item) in nav.menu_items.iter().enumerate() {
        if !item.label.is_empty() {
            items_html.push_str(&build_menu_item_html(item, nav, Some(index)));
        }
    }

    format!(
        r#"<ul class="{}" role="list">{}</ul>"#,
        escape_attr(&menu_classes),
        items_html
    )
}

fn build_navigation_group(nav: &NavBarData, keys: &[&str]) -> String {
    if keys.is_empty() {
        return String::new();
    }

    let menu_align = if nav.menu_align.is_empty() {
        "center"
    } else {
        &nav.menu_align
    };
    let menu_item_style = if nav.menu_item_style.is_empty() {
        "plain"
    } else {
        &nav.menu_item_style
    };
    let has_custom_hover_css = !nav.custom_hover_css.trim().is_empty();
    let menu_classes = ClassBuilder::new("navbar__menu")
        .add_if(menu_align == "left", "navbar__menu--align-left")
        .add_if(menu_align == "center", "navbar__menu--align-center")
        .add_if(menu_align == "right", "navbar__menu--align-right")
        .add_if(
            !has_custom_hover_css && menu_item_style == "plain",
            "navbar__menu--style-plain",
        )
        .add_if(
            !has_custom_hover_css && menu_item_style == "underline",
            "navbar__menu--style-underline",
        )
        .add_if(
            !has_custom_hover_css && menu_item_style == "pill",
            "navbar__menu--style-pill",
        )
        .add_if(
            !has_custom_hover_css && menu_item_style == "bordered",
            "navbar__menu--style-bordered",
        )
        .add_if(
            !has_custom_hover_css && menu_item_style == "glass",
            "navbar__menu--style-glass",
        )
        .add_if(
            !has_custom_hover_css && menu_item_style == "solid",
            "navbar__menu--style-solid",
        )
        .build();

    let mut items_html = String::new();
    for key in keys {
        if let Some(index) = key
            .strip_prefix("menu:")
            .and_then(|value| value.parse::<usize>().ok())
        {
            let Some(item) = nav.menu_items.get(index) else {
                continue;
            };
            if !item.label.trim().is_empty() {
                items_html.push_str(&build_menu_item_html(item, nav, Some(index)));
            }
        } else if let Some(index) = key
            .strip_prefix("divider:")
            .and_then(|value| value.parse::<usize>().ok())
        {
            if let Some(divider) = nav.dividers.get(index) {
                items_html.push_str(&build_divider(divider, key, true));
            }
        }
    }

    if items_html.is_empty() {
        return String::new();
    }

    format!(
        r#"<ul class="{}" role="list">{}</ul>"#,
        escape_attr(&menu_classes),
        items_html
    )
}

fn build_menu_item_html(item: &MenuItem, nav: &NavBarData, index: Option<usize>) -> String {
    let has_submenu = !item.submenu.is_empty();
    let target = if item.target == "_blank" {
        r#" target="_blank" rel="noopener noreferrer""#
    } else {
        ""
    };
    let url = if item.url.is_empty() { "#" } else { &item.url };
    let icon_left_html = build_positioned_icon_html(
        "navbar__menu-icon",
        &item.icon,
        &item.icon_position,
        &item.icon_left,
        &item.icon_right,
        "left",
    );
    let icon_right_html = build_positioned_icon_html(
        "navbar__menu-icon",
        &item.icon,
        &item.icon_position,
        &item.icon_left,
        &item.icon_right,
        "right",
    );
    let link_html = format!(
        r#"<a href="{}" class="navbar__menu-link"{}>{}<span class="navbar__menu-label">{}</span>{}</a>"#,
        escape_attr(url),
        target,
        icon_left_html,
        escape_html(&item.label),
        if has_submenu {
            format!(
                r#"{}<svg class="navbar__menu-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>"#,
                icon_right_html
            )
        } else {
            icon_right_html
        }
    );
    let submenu_html = if has_submenu {
        build_submenu(&item.submenu, nav)
    } else {
        String::new()
    };
    let data_key = index
        .map(|item_index| format!(r#" data-navbar-element-key="menu:{}""#, item_index))
        .unwrap_or_default();
    let item_classes_str = ClassBuilder::new("navbar__menu-item")
        .add_if(item.highlight, "navbar__menu-item--highlight")
        .add_if(has_submenu, "navbar__menu-item--has-submenu")
        .build();

    format!(
        r#"<li class="{}"{}>{}{}</li>"#,
        escape_attr(&item_classes_str),
        data_key,
        link_html,
        submenu_html
    )
}

fn build_submenu(items: &[SubMenuItem], nav: &NavBarData) -> String {
    let dropdown_style = if nav.dropdown_style.is_empty() {
        "simple"
    } else {
        &nav.dropdown_style
    };

    // ── Classes ──────────────────────────────────────────────────────
    let submenu_classes = ClassBuilder::new("navbar__submenu")
        .add_if(dropdown_style == "simple", "navbar__submenu--style-simple")
        .add_if(dropdown_style == "card", "navbar__submenu--style-card")
        .add_if(dropdown_style == "mega", "navbar__submenu--style-mega")
        .build();

    let mut items_html = String::new();

    for subitem in items {
        if subitem.label.is_empty() {
            continue;
        }

        let url = if subitem.url.is_empty() {
            "#"
        } else {
            &subitem.url
        };

        let icon_html = if !subitem.icon.is_empty() {
            format!(
                r#"<span class="navbar__submenu-icon" data-icon="{}">{}</span>"#,
                escape_attr(&subitem.icon),
                get_icon_svg(&subitem.icon)
            )
        } else {
            String::new()
        };

        let description_html = if !subitem.description.is_empty() {
            format!(
                r#"<span class="navbar__submenu-description">{}</span>"#,
                escape_html(&subitem.description)
            )
        } else {
            String::new()
        };

        items_html.push_str(&format!(
            r#"<li class="navbar__submenu-item"><a href="{}" class="navbar__submenu-link">{}<span class="navbar__submenu-content"><span class="navbar__submenu-label">{}</span>{}</span></a></li>"#,
            escape_attr(url),
            icon_html,
            escape_html(&subitem.label),
            description_html
        ));
    }

    format!(
        r#"<ul class="{}" role="list">{}</ul>"#,
        escape_attr(&submenu_classes),
        items_html
    )
}

#[allow(dead_code)]
fn build_actions(nav: &NavBarData) -> String {
    let mut actions = Vec::new();

    // Search
    if nav.search_enabled {
        actions.push(build_search(nav));
    }

    // Social links (if position is not "left", it goes in actions)
    if nav.social_enabled && nav.social_position != "left" && nav.social_position != "right" {
        actions.push(build_social_links(nav));
    }

    // Secondary CTA
    if nav.secondary_cta_enabled
        && has_cta_content(
            &nav.secondary_cta_type,
            &nav.secondary_cta_text,
            &nav.secondary_cta_icon,
            &nav.secondary_cta_icon_left,
            &nav.secondary_cta_icon_right,
        )
    {
        actions.push(build_cta_button(
            &nav.secondary_cta_text,
            &nav.secondary_cta_url,
            &nav.secondary_cta_icon,
            &nav.secondary_cta_icon_position,
            &nav.secondary_cta_icon_left,
            &nav.secondary_cta_icon_right,
            &nav.secondary_cta_type,
            &nav.secondary_cta_aria_label,
            &nav.secondary_cta_icon_size,
            nav.secondary_cta_icon_padding_x,
            nav.secondary_cta_icon_padding_y,
            &nav.secondary_cta_icon_style,
            &nav.secondary_cta_icon_color,
            &nav.secondary_cta_icon_hover_color,
            &nav.secondary_cta_icon_background_color,
            &nav.secondary_cta_icon_border_color,
            &nav.secondary_cta_style,
            &nav.secondary_cta_size,
            true,
            "md",
            &nav.secondary_cta_color,
            &nav.secondary_cta_text_color,
            &nav.secondary_cta_border_color,
            nav.secondary_cta_border_width,
            nav.secondary_cta_shadow,
            nav.secondary_cta_elevation,
            &nav.secondary_cta_font_family,
            &nav.secondary_cta_text_decoration,
        ));
    }

    // Primary CTA
    if nav.cta_enabled
        && has_cta_content(
            &nav.cta_type,
            &nav.cta_text,
            &nav.cta_icon,
            &nav.cta_icon_left,
            &nav.cta_icon_right,
        )
    {
        actions.push(build_cta_button(
            &nav.cta_text,
            &nav.cta_url,
            &nav.cta_icon,
            &nav.cta_icon_position,
            &nav.cta_icon_left,
            &nav.cta_icon_right,
            &nav.cta_type,
            &nav.cta_aria_label,
            &nav.cta_icon_size,
            nav.cta_icon_padding_x,
            nav.cta_icon_padding_y,
            &nav.cta_icon_style,
            &nav.cta_icon_color,
            &nav.cta_icon_hover_color,
            &nav.cta_icon_background_color,
            &nav.cta_icon_border_color,
            &nav.cta_style,
            &nav.cta_size,
            false,
            &nav.cta_border_radius,
            &nav.cta_color,
            &nav.cta_text_color,
            &nav.cta_border_color,
            nav.cta_border_width,
            nav.cta_shadow,
            nav.cta_elevation,
            &nav.cta_font_family,
            &nav.cta_text_decoration,
        ));
    }

    if actions.is_empty() {
        return String::new();
    }

    format!(r#"<div class="navbar__actions">{}</div>"#, actions.join(""))
}

fn build_primary_cta(nav: &NavBarData) -> String {
    if !nav.cta_enabled
        || !has_cta_content(
            &nav.cta_type,
            &nav.cta_text,
            &nav.cta_icon,
            &nav.cta_icon_left,
            &nav.cta_icon_right,
        )
    {
        return String::new();
    }

    build_cta_button(
        &nav.cta_text,
        &nav.cta_url,
        &nav.cta_icon,
        &nav.cta_icon_position,
        &nav.cta_icon_left,
        &nav.cta_icon_right,
        &nav.cta_type,
        &nav.cta_aria_label,
        &nav.cta_icon_size,
        nav.cta_icon_padding_x,
        nav.cta_icon_padding_y,
        &nav.cta_icon_style,
        &nav.cta_icon_color,
        &nav.cta_icon_hover_color,
        &nav.cta_icon_background_color,
        &nav.cta_icon_border_color,
        &nav.cta_style,
        &nav.cta_size,
        false,
        &nav.cta_border_radius,
        &nav.cta_color,
        &nav.cta_text_color,
        &nav.cta_border_color,
        nav.cta_border_width,
        nav.cta_shadow,
        nav.cta_elevation,
        &nav.cta_font_family,
        &nav.cta_text_decoration,
    )
}

fn build_secondary_cta(nav: &NavBarData) -> String {
    if !nav.secondary_cta_enabled
        || !has_cta_content(
            &nav.secondary_cta_type,
            &nav.secondary_cta_text,
            &nav.secondary_cta_icon,
            &nav.secondary_cta_icon_left,
            &nav.secondary_cta_icon_right,
        )
    {
        return String::new();
    }

    build_cta_button(
        &nav.secondary_cta_text,
        &nav.secondary_cta_url,
        &nav.secondary_cta_icon,
        &nav.secondary_cta_icon_position,
        &nav.secondary_cta_icon_left,
        &nav.secondary_cta_icon_right,
        &nav.secondary_cta_type,
        &nav.secondary_cta_aria_label,
        &nav.secondary_cta_icon_size,
        nav.secondary_cta_icon_padding_x,
        nav.secondary_cta_icon_padding_y,
        &nav.secondary_cta_icon_style,
        &nav.secondary_cta_icon_color,
        &nav.secondary_cta_icon_hover_color,
        &nav.secondary_cta_icon_background_color,
        &nav.secondary_cta_icon_border_color,
        &nav.secondary_cta_style,
        &nav.secondary_cta_size,
        true,
        "md",
        &nav.secondary_cta_color,
        &nav.secondary_cta_text_color,
        &nav.secondary_cta_border_color,
        nav.secondary_cta_border_width,
        nav.secondary_cta_shadow,
        nav.secondary_cta_elevation,
        &nav.secondary_cta_font_family,
        &nav.secondary_cta_text_decoration,
    )
}

fn with_navbar_element_key(html: &str, key: &str) -> String {
    if html.is_empty() {
        return String::new();
    }
    html.replacen(
        "<a ",
        &format!(r#"<a data-navbar-element-key="{}" "#, escape_attr(key)),
        1,
    )
}

fn build_additional_cta(cta: &AdditionalCta) -> String {
    if !has_cta_content(
        &cta.cta_type,
        &cta.cta_text,
        &cta.cta_icon,
        &cta.cta_icon_left,
        &cta.cta_icon_right,
    ) {
        return String::new();
    }

    build_cta_button(
        &cta.cta_text,
        &cta.cta_url,
        &cta.cta_icon,
        &cta.cta_icon_position,
        &cta.cta_icon_left,
        &cta.cta_icon_right,
        &cta.cta_type,
        &cta.cta_aria_label,
        &cta.cta_icon_size,
        cta.cta_icon_padding_x,
        cta.cta_icon_padding_y,
        &cta.cta_icon_style,
        &cta.cta_icon_color,
        &cta.cta_icon_hover_color,
        &cta.cta_icon_background_color,
        &cta.cta_icon_border_color,
        &cta.cta_style,
        &cta.cta_size,
        false,
        &cta.cta_border_radius,
        &cta.cta_color,
        &cta.cta_text_color,
        &cta.cta_border_color,
        cta.cta_border_width,
        cta.cta_shadow,
        cta.cta_elevation,
        &cta.cta_font_family,
        &cta.cta_text_decoration,
    )
}

fn build_divider(divider: &NavbarDivider, key: &str, in_menu: bool) -> String {
    let height = match divider.height.as_str() {
        "sm" | "lg" | "full" => divider.height.as_str(),
        _ => "md",
    };
    let mut style = StyleBuilder::new();
    if !divider.color.trim().is_empty() {
        style = style.var("--navbar-divider-color", &divider.color);
    }
    if let Some(thickness) = divider.thickness {
        style = style.var("--navbar-divider-thickness", &format!("{}px", thickness));
    }
    let divider_html = format!(
        r#"<span class="navbar__divider navbar__divider--height-{}" data-navbar-element-key="{}"{} aria-hidden="true"></span>"#,
        escape_attr(height),
        escape_attr(key),
        style.build_attr()
    );

    if in_menu {
        format!(r#"<li class="navbar__divider-item" role="none">{}</li>"#, divider_html)
    } else {
        divider_html
    }
}

fn build_search(nav: &NavBarData) -> String {
    let search_style = if nav.search_style.is_empty() {
        "icon-only"
    } else {
        &nav.search_style
    };
    let placeholder = if nav.search_placeholder.is_empty() {
        "Search..."
    } else {
        &nav.search_placeholder
    };

    // ── Classes ──────────────────────────────────────────────────────
    let classes = ClassBuilder::new("navbar__search")
        .add_if(
            search_style == "icon-only",
            "navbar__search--style-icon-only",
        )
        .add_if(
            search_style == "expandable",
            "navbar__search--style-expandable",
        )
        .add_if(
            search_style == "always-visible",
            "navbar__search--style-always-visible",
        )
        .build();

    match search_style {
        "always-visible" => {
            format!(
                r#"<div class="{}">
                    <input type="search" class="navbar__search-input" placeholder="{}" aria-label="Search">
                    <button type="button" class="navbar__search-btn" aria-label="Submit search">
                        {}
                    </button>
                </div>"#,
                escape_attr(&classes),
                escape_attr(placeholder),
                get_icon_svg("search")
            )
        }
        _ => {
            format!(
                r#"<div class="{}">
                    <button type="button" class="navbar__search-toggle" aria-label="Open search" aria-expanded="false">
                        {}
                    </button>
                    <div class="navbar__search-dropdown">
                        <input type="search" class="navbar__search-input" placeholder="{}" aria-label="Search">
                    </div>
                </div>"#,
                escape_attr(&classes),
                get_icon_svg("search"),
                escape_attr(placeholder)
            )
        }
    }
}

fn build_social_links(nav: &NavBarData) -> String {
    if !nav.social_enabled || nav.social_links.is_empty() {
        return String::new();
    }

    // Social icon size is handled via CSS custom property in container style
    // ── Classes ──────────────────────────────────────────────────────
    let classes = ClassBuilder::new("navbar__social").build();

    let mut links_html = String::new();

    for link in &nav.social_links {
        if link.platform.is_empty() || link.url.is_empty() {
            continue;
        }

        links_html.push_str(&format!(
            r#"<a href="{}" class="navbar__social-link navbar__social-link--{}" target="_blank" rel="noopener noreferrer" aria-label="{}">{}</a>"#,
            escape_attr(&link.url),
            escape_attr(&link.platform),
            escape_attr(&link.platform),
            get_social_icon_svg(&link.platform)
        ));
    }

    format!(
        r#"<div class="{}">{}</div>"#,
        escape_attr(&classes),
        links_html
    )
}

fn has_cta_content(
    button_type: &str,
    text: &str,
    icon: &str,
    icon_left: &str,
    icon_right: &str,
) -> bool {
    if button_type == "icon" {
        return !icon.trim().is_empty()
            || !icon_left.trim().is_empty()
            || !icon_right.trim().is_empty();
    }

    !text.trim().is_empty()
}

fn build_cta_button(
    text: &str,
    url: &str,
    icon: &str,
    icon_position: &str,
    icon_left: &str,
    icon_right: &str,
    button_type: &str,
    aria_label: &str,
    icon_size: &IconPixelSize,
    icon_padding_x: Option<f64>,
    icon_padding_y: Option<f64>,
    icon_style: &str,
    icon_color: &str,
    icon_hover_color: &str,
    icon_background_color: &str,
    icon_border_color: &str,
    style: &str,
    size: &str,
    secondary: bool,
    border_radius: &str,
    bg_color: &str,
    text_color: &str,
    border_color: &str,
    border_width: Option<f64>,
    shadow: Option<f64>,
    elevation: Option<f64>,
    font_family: &str,
    text_decoration: &[String],
) -> String {
    let style_val = if style.is_empty() { "solid" } else { style };
    let type_val = match button_type {
        "icon" | "inline" => button_type,
        _ => "button",
    };
    let icon_style_val = match icon_style {
        "circle" | "rounded" | "square" => icon_style,
        _ => "plain",
    };

    // ── Classes ──────────────────────────────────────────────────────
    let classes = ClassBuilder::new("navbar__cta")
        .add_if(secondary, "navbar__cta--secondary")
        .add_if(!secondary, "navbar__cta--primary")
        .add_if(style_val == "solid", "navbar__cta--style-solid")
        .add_if(style_val == "outline", "navbar__cta--style-outline")
        .add_if(style_val == "ghost", "navbar__cta--style-ghost")
        .add_if(style_val == "gradient", "navbar__cta--style-gradient")
        .add_if(type_val == "button", "navbar__cta--type-button")
        .add_if(type_val == "icon", "navbar__cta--type-icon")
        .add_if(type_val == "inline", "navbar__cta--type-inline")
        .add_if(
            type_val == "icon" && icon_style_val == "plain",
            "navbar__cta--icon-style-plain",
        )
        .add_if(
            type_val == "icon" && icon_style_val == "circle",
            "navbar__cta--icon-style-circle",
        )
        .add_if(
            type_val == "icon" && icon_style_val == "rounded",
            "navbar__cta--icon-style-rounded",
        )
        .add_if(
            type_val == "icon" && icon_style_val == "square",
            "navbar__cta--icon-style-square",
        )
        .build();

    // ── Styles (CSS custom properties) ───────────────────────────────
    let mut button_style = StyleBuilder::new();

    if type_val == "icon" {
        button_style = button_style.var(
            "--navbar-cta-icon-glyph-size",
            &format!("{}px", icon_size.0),
        );
        if let Some(value) = icon_padding_x {
            button_style = button_style.var(
                "--navbar-cta-icon-padding-x",
                &format!("{}px", value.clamp(0.0, 32.0)),
            );
        }
        if let Some(value) = icon_padding_y {
            button_style = button_style.var(
                "--navbar-cta-icon-padding-y",
                &format!("{}px", value.clamp(0.0, 32.0)),
            );
        }
    }

    // CTA size — only set if user picked one (otherwise default kicks in)
    if !size.is_empty() && size != "auto" {
        button_style = button_style.var("--navbar-cta-size", size_to_css(size));
    }

    // CTA border radius
    if !border_radius.is_empty() && border_radius != "auto" {
        let radius_value = match border_radius {
            "none" => "0",
            "sm" => "4px",
            "md" => "8px",
            "lg" => "12px",
            "xl" => "16px",
            "full" => "9999px",
            _ => border_radius,
        };
        button_style = button_style.var("--navbar-cta-radius", radius_value);
    }

    let bg_defaults: &[&str] = if secondary {
        &["transparent"]
    } else {
        &["#2563eb"]
    };
    let text_defaults: &[&str] = if secondary {
        &["#0f172a"]
    } else {
        &["#ffffff"]
    };
    let border_defaults: &[&str] = if secondary {
        &["#d1d5db"]
    } else {
        &["transparent"]
    };

    if is_custom_color(bg_color, bg_defaults) {
        button_style = button_style.var("--navbar-cta-bg", &adaptive_background(bg_color));
    }

    let background_adapts = adaptive_background(bg_color) != bg_color;
    if is_custom_color(text_color, text_defaults)
        || (background_adapts && !text_color.is_empty())
    {
        let color = if background_adapts {
            adaptive_surface_text(text_color)
        } else {
            text_color.to_string()
        };
        button_style = button_style.var("--navbar-cta-color", &color);
    }

    if is_custom_color(border_color, border_defaults) {
        button_style = button_style.var("--navbar-cta-border-color", border_color);
    }

    if let Some(value) = border_width {
        button_style = button_style.var("--navbar-cta-border-width", &format!("{}px", value));
    }

    if let Some(value) = shadow {
        button_style = button_style.var("--navbar-cta-shadow", &format!("{}px", value));
    }

    if let Some(value) = elevation {
        button_style = button_style.var("--navbar-cta-elevation", &format!("{}px", value));
    }

    let font_value = match font_family {
        "body" => "var(--theme-font-body)",
        "heading" => "var(--theme-font-heading)",
        "mono" => "var(--theme-font-mono)",
        "serif" => "Georgia, 'Times New Roman', serif",
        "sans" => "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        "inherit" | "" => "",
        value => value,
    };
    if !font_value.is_empty() {
        button_style = button_style.var("--navbar-cta-font-family", font_value);
    }

    let has_text_decoration = |value: &str| text_decoration.iter().any(|item| item == value);
    if has_text_decoration("underline") {
        button_style = button_style.var("--navbar-cta-text-decoration", "underline");
    }
    if has_text_decoration("bold") {
        button_style = button_style.var("--navbar-cta-font-weight", "700");
    }
    if has_text_decoration("italic") {
        button_style = button_style.var("--navbar-cta-font-style", "italic");
    }
    if type_val == "icon" && !icon_color.is_empty() {
        button_style = button_style.var("--navbar-cta-icon-color", icon_color);
    }
    if type_val == "icon" && !icon_hover_color.is_empty() {
        button_style =
            button_style.var("--navbar-cta-icon-hover-color", icon_hover_color);
    }
    if type_val == "icon" && !icon_background_color.is_empty() {
        button_style =
            button_style.var("--navbar-cta-icon-background", icon_background_color);
    }
    if type_val == "icon" && !icon_border_color.is_empty() {
        button_style = button_style.var("--navbar-cta-icon-border", icon_border_color);
    }

    let style_attr = button_style.build_attr();

    let href = if url.is_empty() { "#" } else { url };
    let single_icon = if !icon.trim().is_empty() {
        icon
    } else if !icon_left.trim().is_empty() {
        icon_left
    } else {
        icon_right
    };
    let rendered_icon = if type_val == "icon" {
        single_icon
    } else {
        icon
    };
    let rendered_icon_position = if type_val == "icon" {
        "left"
    } else {
        icon_position
    };
    let rendered_icon_left = if type_val == "icon" { "" } else { icon_left };
    let rendered_icon_right = if type_val == "icon" { "" } else { icon_right };
    let icon_left_html = build_positioned_icon_html(
        "navbar__cta-icon",
        rendered_icon,
        rendered_icon_position,
        rendered_icon_left,
        rendered_icon_right,
        "left",
    );
    let icon_right_html = build_positioned_icon_html(
        "navbar__cta-icon",
        rendered_icon,
        rendered_icon_position,
        rendered_icon_left,
        rendered_icon_right,
        "right",
    );

    let icon_only = type_val == "icon";
    let label_html = if icon_only {
        String::new()
    } else {
        format!(
            r#"<span class="navbar__cta-label">{}</span>"#,
            escape_html(text)
        )
    };
    let aria_label_attr = if icon_only {
        let accessible_label = if aria_label.trim().is_empty() {
            "Icon action"
        } else {
            aria_label.trim()
        };
        format!(r#" aria-label="{}""#, escape_attr(accessible_label))
    } else {
        String::new()
    };

    format!(
        r#"<a href="{}" class="{}"{}{}>{}{}{}</a>"#,
        escape_attr(href),
        escape_attr(&classes),
        style_attr,
        aria_label_attr,
        icon_left_html,
        label_html,
        icon_right_html
    )
}

fn build_mobile_toggle(nav: &NavBarData) -> String {
    let style = if nav.mobile_menu_style.is_empty() {
        "hamburger"
    } else {
        &nav.mobile_menu_style
    };

    let icon = match style {
        "dots" => {
            r#"<span class="navbar__mobile-toggle-icon navbar__mobile-toggle-icon--dots">
            <span></span><span></span><span></span>
        </span>"#
        }
        "text" => r#"<span class="navbar__mobile-toggle-text">Menu</span>"#,
        _ => {
            r#"<span class="navbar__mobile-toggle-icon navbar__mobile-toggle-icon--hamburger">
            <span></span><span></span><span></span>
        </span>"#
        }
    };

    format!(
        r#"<button type="button" class="navbar__mobile-toggle" aria-label="Toggle navigation menu" aria-expanded="false" aria-controls="navbar-mobile-menu">{}</button>"#,
        icon
    )
}

fn menu_color_style(nav: &NavBarData, mut style: StyleBuilder) -> StyleBuilder {
    for (name, value, legacy_default) in [
        ("--navbar-item-color", &nav.menu_item_color, "#374151"),
        ("--navbar-item-hover-color", &nav.menu_item_hover_color, "#0f172a"),
        ("--navbar-item-active-color", &nav.menu_item_active_color, "#2563eb"),
    ] {
        if is_custom_color(value, &[legacy_default]) {
            style = style.var(name, value);
        }
    }
    style
}

fn build_mobile_menu(nav: &NavBarData) -> String {
    let mobile_menu_position = if nav.mobile_menu_position.is_empty() {
        "right"
    } else {
        &nav.mobile_menu_position
    };
    let mobile_menu_animation = if nav.mobile_menu_animation.is_empty() {
        "slide"
    } else {
        &nav.mobile_menu_animation
    };

    // ── Classes ──────────────────────────────────────────────────────
    let classes = ClassBuilder::new("navbar__mobile-menu")
        .add_if(
            mobile_menu_position == "left",
            "navbar__mobile-menu--position-left",
        )
        .add_if(
            mobile_menu_position == "right",
            "navbar__mobile-menu--position-right",
        )
        .add_if(
            mobile_menu_position == "fullscreen",
            "navbar__mobile-menu--position-fullscreen",
        )
        .add_if(
            mobile_menu_animation == "slide",
            "navbar__mobile-menu--anim-slide",
        )
        .add_if(
            mobile_menu_animation == "fade",
            "navbar__mobile-menu--anim-fade",
        )
        .add_if(
            mobile_menu_animation == "push",
            "navbar__mobile-menu--anim-push",
        )
        .build();

    // Build mobile menu items
    let mut items_html = String::new();

    for item in &nav.menu_items {
        if item.label.is_empty() {
            continue;
        }

        let has_submenu = !item.submenu.is_empty();

        // ── Classes ──────────────────────────────────────────────────────
        let item_classes = ClassBuilder::new("navbar__mobile-item")
            .add_if(item.highlight, "navbar__mobile-item--highlight")
            .add_if(has_submenu, "navbar__mobile-item--has-submenu")
            .build();

        let url = if item.url.is_empty() { "#" } else { &item.url };

        let submenu_html = if has_submenu {
            let mut sub_items = String::new();
            for subitem in &item.submenu {
                let sub_url = if subitem.url.is_empty() {
                    "#"
                } else {
                    &subitem.url
                };
                sub_items.push_str(&format!(
                    r#"<li class="navbar__mobile-subitem"><a href="{}" class="navbar__mobile-sublink">{}</a></li>"#,
                    escape_attr(sub_url),
                    escape_html(&subitem.label)
                ));
            }
            format!(
                r#"<button type="button" class="navbar__mobile-submenu-toggle" aria-expanded="false">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                </button>
                <ul class="navbar__mobile-submenu">{}</ul>"#,
                sub_items
            )
        } else {
            String::new()
        };

        items_html.push_str(&format!(
            r#"<li class="{}"><a href="{}" class="navbar__mobile-link">{}</a>{}</li>"#,
            escape_attr(&item_classes),
            escape_attr(url),
            escape_html(&item.label),
            submenu_html
        ));
    }

    // Mobile CTAs
    let mut mobile_ctas = String::new();
    if nav.secondary_cta_enabled {
        mobile_ctas.push_str(&build_secondary_cta(nav).replacen(
            r#"class="navbar__cta"#,
            r#"class="navbar__cta navbar__mobile-cta navbar__mobile-cta--secondary"#,
            1,
        ));
    }
    if nav.cta_enabled {
        mobile_ctas.push_str(&build_primary_cta(nav).replacen(
            r#"class="navbar__cta"#,
            r#"class="navbar__cta navbar__mobile-cta navbar__mobile-cta--primary"#,
            1,
        ));
    }
    for (index, cta) in nav.additional_ctas.iter().enumerate() {
        let key = format!("cta:additional:{}", index);
        let mobile_cta = build_additional_cta(cta).replacen(
            r#"class="navbar__cta"#,
            r#"class="navbar__cta navbar__mobile-cta navbar__mobile-cta--primary"#,
            1,
        );
        mobile_ctas.push_str(&with_navbar_element_key(&mobile_cta, &key));
    }

    let ctas_section = if mobile_ctas.is_empty() {
        String::new()
    } else {
        format!(r#"<div class="navbar__mobile-ctas">{}</div>"#, mobile_ctas)
    };

    // Mobile social links
    let social_section = if nav.social_enabled && !nav.social_links.is_empty() {
        build_social_links(nav).replace("navbar__social", "navbar__mobile-social")
    } else {
        String::new()
    };

    format!(
        r#"<div class="{}" id="navbar-mobile-menu" aria-hidden="true"{}>
            <div class="navbar__mobile-menu-inner">
                <ul class="navbar__mobile-nav">{}</ul>
                {}
                {}
            </div>
        </div>"#,
        escape_attr(&classes),
        menu_color_style(nav, StyleBuilder::new()).build_attr(),
        items_html,
        ctas_section,
        social_section
    )
}

fn should_render_icon(position: &str, side: &str) -> bool {
    let normalized = if position.is_empty() {
        "left"
    } else {
        position
    };
    normalized == side || normalized == "both"
}

fn build_positioned_icon_html(
    class_name: &str,
    icon: &str,
    position: &str,
    icon_left: &str,
    icon_right: &str,
    side: &str,
) -> String {
    if !should_render_icon(position, side) {
        return String::new();
    }

    let side_icon = if position == "both" {
        if side == "left" {
            icon_left
        } else {
            icon_right
        }
    } else {
        icon
    };

    if side_icon.is_empty() {
        return String::new();
    }

    let trimmed_icon = side_icon.trim();
    let legacy_svg = get_icon_svg(trimmed_icon);
    let icon_html = if trimmed_icon.starts_with("<svg") {
        trimmed_icon.to_string()
    } else if !legacy_svg.is_empty() {
        legacy_svg.to_string()
    } else if trimmed_icon
        .chars()
        .next()
        .map(|character| !character.is_ascii())
        .unwrap_or(false)
    {
        escape_html(trimmed_icon)
    } else {
        return String::new();
    };

    let data_icon_attr = if trimmed_icon.starts_with("<svg") {
        String::new()
    } else {
        format!(r#" data-icon="{}""#, escape_attr(trimmed_icon))
    };

    format!(
        r#"<span class="{} {}--{}"{}>{}</span>"#,
        escape_attr(class_name),
        escape_attr(class_name),
        escape_attr(side),
        data_icon_attr,
        icon_html
    )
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

#[cfg(test)]
mod tests {
    #[test]
    fn appearance_is_a_real_ordered_navigation_element() {
        let nav: super::NavBarData = serde_json::from_value(serde_json::json!({
            "appearance":{"enabled":true,"default_mode":"dark"},
            "appearance_language":"pl",
            "cta_enabled":true,"cta_text":"Try","cta_url":"/try",
            "element_order":["appearance","cta:primary"]
        })).unwrap();
        let html = super::build_ordered_navbar_elements(&nav);
        assert_eq!(html.matches("data-navbar-element-key=\"appearance\"").count(), 1);
        assert!(html.contains("role=\"switch\" aria-label=\"Tryb ciemny\""));
        assert!(html.contains("aria-checked=\"true\""));
        assert!(!html.contains("<select data-cms-appearance"));
        assert!(html.find("data-cms-appearance").unwrap() < html.find("cta:primary").unwrap());
        let disabled: super::NavBarData = serde_json::from_value(serde_json::json!({"appearance":{"enabled":false}})).unwrap();
        assert!(!super::build_ordered_navbar_elements(&disabled).contains("data-cms-appearance"));
    }
    use super::*;

    #[test]
    fn menu_colors_are_shared_with_the_detached_mobile_menu() {
        let data = serde_json::json!({
            "menu_item_color": "#123456",
            "menu_item_hover_color": "#abcdef",
            "menu_item_active_color": "#fedcba",
            "menu_items": [{"label": "Home", "url": "/"}]
        });
        let html = Component::render(data.to_string(), "{}".into());
        let desktop = html.split("</nav>").next().unwrap();
        let mobile = html.split("id=\"navbar-mobile-menu\"").nth(1).unwrap();
        let mobile = mobile.split('>').next().unwrap();
        for (name, value) in [
            ("--navbar-item-color", "#123456"),
            ("--navbar-item-hover-color", "#abcdef"),
            ("--navbar-item-active-color", "#fedcba"),
        ] {
            let declaration = format!("{}: {}", name, value);
            assert!(desktop.contains(&declaration), "{desktop}");
            assert!(mobile.contains(&declaration), "{mobile}");
        }
        assert!(!build_mobile_menu(&NavBarData::default()).contains("--navbar-item-color"));
    }

    #[test]
    fn cta_icon_renders_rich_svg_from_the_icon_picker() {
        let icon = r#"<svg viewBox="0 0 256 256"><path d="M0 0"/></svg>"#;

        let html = build_positioned_icon_html(
            "navbar__cta-icon",
            icon,
            "right",
            "",
            "",
            "right",
        );

        assert!(html.contains(icon));
        assert!(html.contains("navbar__cta-icon--right"));
        assert!(!html.contains("data-icon="));
    }

    #[test]
    fn cta_icon_keeps_legacy_named_icons_working() {
        let html = build_positioned_icon_html(
            "navbar__cta-icon",
            "arrow-right",
            "right",
            "",
            "",
            "right",
        );

        assert!(html.contains("<svg"));
        assert!(html.contains(r#"data-icon="arrow-right""#));
    }

    #[test]
    fn icon_cta_uses_a_non_visual_accessible_label() {
        let nav = NavBarData {
            cta_enabled: true,
            cta_text: "Hidden legacy text".to_string(),
            cta_type: "icon".to_string(),
            cta_aria_label: "Open search".to_string(),
            cta_icon_position: "both".to_string(),
            cta_icon_left: "magnifying-glass".to_string(),
            cta_icon_right: "arrow-right".to_string(),
            cta_icon_size: IconPixelSize(32.0),
            cta_icon_padding_x: Some(14.0),
            cta_icon_padding_y: Some(6.0),
            cta_icon_style: "circle".to_string(),
            cta_icon_background_color: "#112233".to_string(),
            cta_icon_border_color: "#445566".to_string(),
            ..Default::default()
        };

        let html = build_primary_cta(&nav);

        assert!(html.contains("navbar__cta--type-icon"));
        assert!(html.contains("--navbar-cta-icon-glyph-size"));
        assert!(html.contains("32px"));
        assert!(!html.contains("--navbar-cta-icon-control-size"));
        assert!(html.contains("--navbar-cta-icon-padding-x"));
        assert!(html.contains("14px"));
        assert!(html.contains("--navbar-cta-icon-padding-y"));
        assert!(html.contains("6px"));
        assert!(html.contains("navbar__cta--icon-style-circle"));
        assert!(html.contains("--navbar-cta-icon-background"));
        assert!(html.contains("#112233"));
        assert!(html.contains("--navbar-cta-icon-border"));
        assert!(html.contains("#445566"));
        assert!(html.contains(r#"aria-label="Open search""#));
        assert!(!html.contains("navbar__cta-label"));
        assert!(!html.contains("Hidden legacy text"));
        assert_eq!(html.matches(r#"<span class="navbar__cta-icon"#).count(), 1);
    }

    #[test]
    fn transparent_cta_preserves_theme_text_fallback() {
        for style in ["outline", "ghost"] {
            let mut nav: NavBarData = serde_json::from_value(serde_json::json!({
                "cta_enabled": true,
                "cta_text": "Try",
                "cta_style": style,
                "cta_color": "transparent",
                "cta_text_color": "#ffffff"
            })).unwrap();
            assert!(!build_primary_cta(&nav).contains("--navbar-cta-color:"));
            nav.cta_text_color = "#123456".to_string();
            assert!(build_primary_cta(&nav).contains("--navbar-cta-color: #123456"));
        }
    }

    #[test]
    fn adaptive_cta_background_keeps_readable_default_text() {
        let nav: NavBarData = serde_json::from_value(serde_json::json!({
            "cta_enabled": true, "cta_text": "Try", "cta_color": "#ffffff",
            "cta_text_color": "#172b24"
        })).unwrap();
        let html = build_primary_cta(&nav);
        assert!(html.contains("--navbar-cta-color: var(--cms-dark-text, #172b24)"));
    }

    #[test]
    fn inline_cta_keeps_its_visible_label() {
        let nav = NavBarData {
            cta_enabled: true,
            cta_text: "Learn more".to_string(),
            cta_type: "inline".to_string(),
            ..Default::default()
        };

        let html = build_primary_cta(&nav);

        assert!(html.contains("navbar__cta--type-inline"));
        assert!(html.contains(r#"<span class="navbar__cta-label">Learn more</span>"#));
    }

    #[test]
    fn legacy_cta_defaults_to_the_button_type() {
        let nav = NavBarData {
            cta_enabled: true,
            cta_text: "Get started".to_string(),
            ..Default::default()
        };

        assert!(build_primary_cta(&nav).contains("navbar__cta--type-button"));
    }

    #[test]
    fn additional_ctas_and_dividers_follow_the_saved_element_order() {
        let nav = NavBarData {
            menu_items: vec![MenuItem {
                label: "Docs".to_string(),
                ..Default::default()
            }],
            additional_ctas: vec![
                AdditionalCta {
                    cta_text: "First action".to_string(),
                    ..Default::default()
                },
                AdditionalCta {
                    cta_text: "Second action".to_string(),
                    ..Default::default()
                },
            ],
            dividers: vec![NavbarDivider {
                color: "#123456".to_string(),
                thickness: Some(2.0),
                height: "lg".to_string(),
            }],
            element_order: vec![
                "menu:0".to_string(),
                "divider:0".to_string(),
                "cta:additional:0".to_string(),
                "cta:additional:1".to_string(),
            ],
            ..Default::default()
        };

        let html = build_ordered_navbar_elements(&nav);
        let menu_position = html.find("menu:0").unwrap();
        let divider_position = html.find("divider:0").unwrap();
        let first_cta_position = html.find("cta:additional:0").unwrap();
        let second_cta_position = html.find("cta:additional:1").unwrap();

        assert!(menu_position < divider_position);
        assert!(divider_position < first_cta_position);
        assert!(first_cta_position < second_cta_position);
        assert!(html.contains("navbar__divider--height-lg"));
        assert!(html.contains("--navbar-divider-color"));
        assert!(html.contains("#123456"));
    }

    #[test]
    fn icon_size_accepts_pixels_and_legacy_named_values() {
        let pixel_data: NavBarData =
            serde_json::from_str(r#"{"cta_icon_size": 37}"#).unwrap();
        let legacy_data: NavBarData =
            serde_json::from_str(r#"{"cta_icon_size": "lg"}"#).unwrap();

        assert_eq!(pixel_data.cta_icon_size.0, 37.0);
        assert_eq!(legacy_data.cta_icon_size.0, 24.0);
    }

    #[test]
    fn mobile_toggle_is_pinned_to_the_right_grid_edge() {
        let css_and_script = build_inline_script(&NavBarData::default());

        assert!(css_and_script.contains(
            ".navbar__brand { grid-column: 1; grid-row: 1; }"
        ));
        assert!(css_and_script.contains(
            ".navbar__mobile-toggle { display: none; grid-column: 3; grid-row: 1; justify-self: end; margin-left: auto;"
        ));
    }
}

fn get_social_icon_svg(platform: &str) -> &'static str {
    match platform {
        "facebook" => {
            r#"<svg viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>"#
        }
        "twitter" => {
            r#"<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>"#
        }
        "instagram" => {
            r#"<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/></svg>"#
        }
        "linkedin" => {
            r#"<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>"#
        }
        "youtube" => {
            r#"<svg viewBox="0 0 24 24" fill="currentColor"><path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>"#
        }
        "github" => {
            r#"<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>"#
        }
        "tiktok" => {
            r#"<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/></svg>"#
        }
        "discord" => {
            r#"<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>"#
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
        assert!(!html.contains("\"\">"), "navigation attributes must not end with a stray quote");
        assert!(html.contains("class=\"navbar__logo-image-frame\""));
        assert!(html.contains("--navbar-logo-image-scale: 4"));
        assert!(html.contains("--navbar-logo-image-position-x: 0%"));
        assert!(html.contains("--navbar-logo-image-position-y: 75.25%"));
        assert!(html.contains("--navbar-logo-image-height: 64px"));
        assert!(html.contains("href=\"/home\""));
        assert!(html.contains("alt=\"Our logo\""));

    }

    #[test]
    fn navigation_opening_tag_preserves_default_and_custom_landmark_attributes() {
        let default_html = Component::render("{}".into(), "{}".into());
        let default_tag = default_html
            .split_once("<nav ")
            .unwrap()
            .1
            .split_once('>')
            .unwrap()
            .0;
        assert!(default_tag.contains(r#"aria-label="Main navigation""#));
        assert_eq!(default_tag.matches('"').count() % 2, 0);

        let custom_html = Component::render(
            serde_json::json!({
                "custom_id": "site-navigation",
                "aria_label": "About \"giving\"",
                "scroll_shadow_enabled": true,
                "background_type": "solid",
                "background_color": "#123456"
            })
            .to_string(),
            "{}".into(),
        );
        let custom_tag = custom_html
            .split_once("<nav ")
            .unwrap()
            .1
            .split_once('>')
            .unwrap()
            .0;
        assert!(custom_tag.contains(r#"aria-label="About &quot;giving&quot;""#));
        assert!(custom_tag.contains(r#"id="site-navigation""#));
        assert!(custom_tag.contains(r#"data-scroll-shadow="true""#));
        assert!(custom_tag.contains("style=\"--navbar-bg-color: #123456"));
        assert_eq!(custom_tag.matches('"').count() % 2, 0);
    }

    #[test]
    fn navigation_logo_is_eager_and_high_priority_in_both_render_paths() {
        let nav: NavBarData = serde_json::from_value(serde_json::json!({
            "logo_type": "image", "logo_image_url": "/uploads/logo.png",
            "logo_image_alt": "Foundation logo", "logo_url": "/home"
        })).unwrap();
        for html in [build_logo(&nav), build_logo_part(&nav, "image")] {
            assert!(html.contains("loading=\"eager\" fetchpriority=\"high\""));
            assert!(html.contains("src=\"/uploads/logo.png\""));
            assert!(html.contains("alt=\"Foundation logo\""));
            assert!(html.contains("href=\"/home\""));
        }
    }

    #[test]
    fn website_navigation_uses_list_semantics_and_keeps_nested_links() {
        let nav: NavBarData = serde_json::from_value(serde_json::json!({
            "menu_items": [
                {"label": "About us", "url": "/about", "submenu": [
                    {"label": "Our team", "url": "/team"}
                ]},
                {"label": "Donate", "url": "/donate"}
            ],
            "element_order": ["menu:0", "menu:1"]
        })).unwrap();
        for html in [build_navigation(&nav), build_ordered_navbar_elements(&nav)] {
            assert!(!html.contains("role=\"menubar\""));
            assert!(!html.contains("role=\"menu\""));
            assert_eq!(html.matches("role=\"list\"").count(), 2);
            assert_eq!(html.matches("<li ").count(), 3);
            for url in ["/about", "/team", "/donate"] {
                assert!(html.contains(&format!("href=\"{}\"", url)));
            }
            assert!(html.contains("data-navbar-element-key=\"menu:0\""));
            assert!(html.contains("navbar__submenu"));
        }
    }

    #[test]
    fn legacy_logo_defaults_to_centered_unscaled_image() {
        let html = Component::render(serde_json::json!({
            "logo_type": "image", "logo_image_url": "/logo.svg"
        }).to_string(), "{}".into());
        assert!(html.contains("--navbar-logo-image-scale: 1"));
        assert!(html.contains("--navbar-logo-image-position-x: 50%"));
        assert!(html.contains("--navbar-logo-image-position-y: 50%"));
    }
}
