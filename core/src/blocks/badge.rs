use cms_plugin_utils::{ClassBuilder, StyleBuilder, escape_attr, escape_html};
use serde::Deserialize;

#[derive(Deserialize, Default)]
#[serde(default)]
struct BadgeData {
    text: String,
    variant: String,
    size: String,
    icon: String,
    icon_position: String,
    icon_left: String,
    icon_right: String,
    alignment: String,
    background_color: String,
    text_color: String,
    border_color: String,
    border_width: Option<u8>,
    border_radius: String,
    font_family: String,
    text_decoration: Vec<String>,
    custom_class: String,
}

pub(super) fn render(data: serde_json::Value) -> String {
    let badge: BadgeData = serde_json::from_value(data).unwrap_or_default();
    render_badge(&badge)
}

fn render_badge(badge: &BadgeData) -> String {
    let variant = match badge.variant.as_str() {
        "default" | "ghost" | "outline" | "success" | "warning" | "info" | "danger" => {
            badge.variant.as_str()
        }
        _ => "pill",
    };
    let size = match badge.size.as_str() {
        "xs" | "md" | "lg" => badge.size.as_str(),
        _ => "sm",
    };
    let alignment = match badge.alignment.as_str() {
        "center" | "right" => badge.alignment.as_str(),
        _ => "left",
    };
    let classes = ClassBuilder::new("badge")
        .add(&format!("badge--align-{alignment}"))
        .build();
    let control_classes = ClassBuilder::new("badge__control")
        .add(&format!("badge__control--{variant}"))
        .add(&format!("badge__control--{size}"))
        .add_if(!badge.custom_class.is_empty(), &badge.custom_class)
        .build();

    let mut style = StyleBuilder::new();
    if !badge.background_color.is_empty() {
        style = style.var("--badge-background", &badge.background_color);
    }
    if !badge.text_color.is_empty() {
        style = style.var("--badge-color", &badge.text_color);
    }
    if !badge.border_color.is_empty() {
        style = style.var("--badge-border-color", &badge.border_color);
    }
    if let Some(width) = badge.border_width {
        style = style.var("--badge-border-width", &format!("{}px", width.min(8)));
    }
    if let Some(radius) = radius_css(&badge.border_radius) {
        style = style.var("--badge-radius", radius);
    }
    if let Some(font) = font_css(&badge.font_family) {
        style = style.var("--badge-font", font);
    }
    if badge
        .text_decoration
        .iter()
        .any(|value| value == "underline")
    {
        style = style.var("--badge-decoration", "underline");
    }
    if badge.text_decoration.iter().any(|value| value == "bold") {
        style = style.var("--badge-weight", "700");
    }
    if badge.text_decoration.iter().any(|value| value == "italic") {
        style = style.var("--badge-style", "italic");
    }

    let (left, right) = icon_values(badge);
    format!(
        r#"<div class="{}"><span class="{}" data-badge-element-key="label"{}>{}<span class="badge__text">{}</span>{}</span></div>"#,
        escape_attr(&classes),
        escape_attr(&control_classes),
        style.build_attr(),
        render_icon(left, "left"),
        escape_html(if badge.text.trim().is_empty() {
            "Badge"
        } else {
            badge.text.trim()
        }),
        render_icon(right, "right")
    )
}

fn icon_values(badge: &BadgeData) -> (&str, &str) {
    match badge.icon_position.as_str() {
        "both" => (
            if badge.icon_left.is_empty() {
                &badge.icon
            } else {
                &badge.icon_left
            },
            if badge.icon_right.is_empty() {
                &badge.icon
            } else {
                &badge.icon_right
            },
        ),
        "right" => ("", &badge.icon),
        _ => (&badge.icon, ""),
    }
}

fn render_icon(value: &str, position: &str) -> String {
    let value = value.trim();
    if value.is_empty() {
        return String::new();
    }
    let content = if value.starts_with("<svg") && value.ends_with("</svg>") {
        value.to_string()
    } else {
        escape_html(value)
    };
    format!(
        r#"<span class="badge__icon badge__icon--{}" aria-hidden="true">{}</span>"#,
        escape_attr(position),
        content
    )
}

fn radius_css(value: &str) -> Option<&'static str> {
    match value {
        "none" => Some("0"),
        "sm" => Some("4px"),
        "md" => Some("8px"),
        "lg" => Some("12px"),
        "xl" => Some("16px"),
        "full" => Some("9999px"),
        _ => None,
    }
}

fn font_css(value: &str) -> Option<&str> {
    match value {
        "heading" => Some("var(--theme-font-heading)"),
        "body" => Some("var(--theme-font-body)"),
        "mono" => Some("var(--theme-font-mono)"),
        "serif" => Some("Georgia, 'Times New Roman', serif"),
        "sans" => Some("system-ui, sans-serif"),
        "inherit" | "" => None,
        custom => Some(custom),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_danger_badge_with_independent_icons() {
        let badge: BadgeData = serde_json::from_str(r#"{"text":"Stop","variant":"danger","icon_position":"both","icon_left":"<svg><path/></svg>","icon_right":"⚠"}"#).unwrap();
        let html = render_badge(&badge);
        assert!(html.contains("badge__control--danger"));
        assert!(html.contains("badge__icon--left"));
        assert!(html.contains("badge__icon--right"));
        assert!(html.contains("<svg><path/></svg>"));
    }
}
