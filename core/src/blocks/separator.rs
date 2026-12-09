use cms_plugin_utils::{ClassBuilder, StyleBuilder, escape_attr, escape_html};
use serde::Deserialize;

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct SeparatorData {
    // Type
    #[serde(rename = "type")]
    separator_type: String, // "spacer", "divider"

    // Heights
    height: String, // "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl"
    height_mobile: String,
    height_tablet: String,
    height_desktop: String,

    // Divider options
    divider_style: String,     // "solid", "dashed", "dotted", "double"
    divider_thickness: String, // "thin", "medium", "thick", "extra-thick"
    divider_color: String,
    divider_width: String, // "25%", "50%", "75%", "100%", "auto"

    // Center content
    divider_center_content: String,
    divider_center_content_size: String, // "xs", "sm", "md", "lg", "xl"

    // Effects
    divider_effect: String,       // "none", "fade", "gradient", "wave"
    divider_effect_left: String,  // "none", "fade", "taper", "zigzag"
    divider_effect_right: String, // "none", "fade", "taper", "zigzag"

    // Layout
    max_width: String,
    padding_horizontal: String, // "none", "sm", "md", "lg", "xl"

    // Extra
    custom_class: String,
}

pub(super) fn render(data: serde_json::Value) -> String {
    let separator: SeparatorData = match serde_json::from_value(data) {
        Ok(s) => s,
        Err(_) => SeparatorData::default(),
    };

    // ── Classes ──────────────────────────────────────────────────────
    // Only structural/state classes — not one-value-to-one-class mappings.
    let type_class = if separator.separator_type == "divider" {
        "separator--type-divider"
    } else {
        "separator--type-spacer"
    };
    let classes = ClassBuilder::new("separator")
        // Type
        .add(type_class)
        // Height classes (structural — responsive variants)
        .add_if(
            !separator.height.is_empty(),
            &format!("separator--height-{}", separator.height),
        )
        .add_if(
            !separator.height_mobile.is_empty(),
            &format!("separator--height-mobile-{}", separator.height_mobile),
        )
        .add_if(
            !separator.height_tablet.is_empty(),
            &format!("separator--height-tablet-{}", separator.height_tablet),
        )
        .add_if(
            !separator.height_desktop.is_empty(),
            &format!("separator--height-desktop-{}", separator.height_desktop),
        )
        // Padding classes (structural — responsive variants)
        .add_if(
            !separator.padding_horizontal.is_empty() && separator.padding_horizontal != "none",
            &format!("separator--padding-{}", separator.padding_horizontal),
        )
        // Custom class
        .add_if(
            !separator.custom_class.is_empty(),
            &escape_attr(&separator.custom_class),
        )
        .build();

    // ── Styles (CSS custom properties) ───────────────────────────────
    // Value-based properties are set as CSS vars. The theme CSS reads them
    // via var(--separator-*, fallback). Adding a new value requires ZERO
    // changes to CSS — only Rust.
    let mut style = StyleBuilder::new();

    // Max width
    if !separator.max_width.is_empty() && separator.max_width != "100%" {
        style = style.var("--separator-max-width", &separator.max_width);
    }

    if separator.separator_type == "divider" {
        if !separator.divider_color.is_empty() {
            style = style.var("--separator-line-color", &separator.divider_color);
        }

        let divider_thickness = match separator.divider_thickness.as_str() {
            "thin" => "var(--separator-line-thin)",
            "thick" => "var(--separator-line-thick)",
            "extra-thick" => "var(--separator-line-extra-thick)",
            _ => "var(--separator-line-medium)",
        };
        let divider_style = match separator.divider_style.as_str() {
            "dashed" => "dashed",
            "dotted" => "dotted",
            "double" => "double",
            _ => "solid",
        };
        style = style
            .var("--separator-divider-thickness", divider_thickness)
            .var("--separator-divider-style", divider_style);
    }

    let style_attr = style.build_attr();

    // Content based on type
    let content = if separator.separator_type == "divider" {
        // ── Divider line classes ─────────────────────────────────────
        let style_class = match separator.divider_style.as_str() {
            "dashed" => "separator__line--dashed",
            "dotted" => "separator__line--dotted",
            "double" => "separator__line--double",
            _ => "separator__line--solid",
        };
        let thickness_class = match separator.divider_thickness.as_str() {
            "thin" => "separator__line--thin",
            "thick" => "separator__line--thick",
            "extra-thick" => "separator__line--extra-thick",
            _ => "separator__line--medium",
        };
        let divider_classes = ClassBuilder::new("separator__line")
            // Style (structural — affects border-style)
            .add(style_class)
            // Thickness (structural — affects border-width)
            .add(thickness_class)
            // Width class (structural — for predefined widths like 25%, 50%, 75%)
            .add_if(
                !separator.divider_width.is_empty()
                    && separator.divider_width != "100%"
                    && separator.divider_width != "auto",
                &format!(
                    "separator__line--width-{}",
                    separator.divider_width.replace("%", "").replace(" ", "-")
                ),
            )
            // Effects (structural — need pseudo-elements or multi-property rules)
            .add_if(
                !separator.divider_effect.is_empty() && separator.divider_effect != "none",
                &format!("separator__line--effect-{}", separator.divider_effect),
            )
            .add_if(
                !separator.divider_effect_left.is_empty()
                    && separator.divider_effect_left != "none",
                &format!("separator__line--left-{}", separator.divider_effect_left),
            )
            .add_if(
                !separator.divider_effect_right.is_empty()
                    && separator.divider_effect_right != "none",
                &format!("separator__line--right-{}", separator.divider_effect_right),
            )
            .build();

        // ── Divider line styles (CSS custom properties) ──────────────
        let mut line_style = StyleBuilder::new();

        // Divider color
        if !separator.divider_color.is_empty() {
            line_style = line_style.var("--separator-line-color", &separator.divider_color);
        }

        // Divider width (as value, not class)
        if !separator.divider_width.is_empty()
            && separator.divider_width != "100%"
            && separator.divider_width != "auto"
        {
            line_style = line_style.var("--separator-line-width", &separator.divider_width);
        }

        let line_style_attr = line_style.build_attr();

        // ── Center content ────────────────────────────────────────────
        let center_content = if !separator.divider_center_content.is_empty() {
            // Center content size class (structural)
            let center_size_class = match separator.divider_center_content_size.as_str() {
                "xs" => "separator__center--xs",
                "sm" => "separator__center--sm",
                "lg" => "separator__center--lg",
                "xl" => "separator__center--xl",
                _ => "separator__center--md",
            };
            format!(
                r#"<div class="separator__center {}">{}</div>"#,
                center_size_class,
                escape_html(&separator.divider_center_content)
            )
        } else {
            String::new()
        };

        format!(
            r#"<div class="{}"{}></div>{}"#,
            divider_classes, line_style_attr, center_content
        )
    } else {
        // Spacer - empty content
        String::new()
    };

    format!(
        r#"<div class="{}"{}>{}</div>"#,
        classes, style_attr, content
    )
}
