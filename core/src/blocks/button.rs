use cms_plugin_utils::{ClassBuilder, StyleBuilder, escape_attr, escape_html, size_to_css};
use serde::Deserialize;

#[derive(Deserialize, Default)]
#[serde(default)]
struct ButtonData {
    text: String,
    url: String,
    action: String,
    variant: String,
    size: String,
    background_color: String,
    text_color: String,
    border_color: String,
    border_width: Option<u8>,
    border_radius: String,
    icon: String,
    icon_position: String,
    alignment: String,
    new_tab: bool,
    disabled: bool,
    custom_class: String,
}

pub(super) fn render(data: serde_json::Value) -> String {
    let button: ButtonData = serde_json::from_value(data).unwrap_or_default();
    let alignment = match button.alignment.as_str() {
        "center" => "center",
        "right" => "right",
        _ => "left",
    };
    let alignment_class = match alignment {
        "center" => "button--align-center",
        "right" => "button--align-right",
        _ => "button--align-left",
    };
    let wrapper_classes = ClassBuilder::new("button").add(alignment_class).build();
    format!(
        r#"<div class="{}">{}</div>"#,
        escape_attr(&wrapper_classes),
        render_button(&button)
    )
}

fn render_button(button: &ButtonData) -> String {
    let variant = match button.variant.as_str() {
        "outline" | "ghost" | "gradient" => button.variant.as_str(),
        _ => "solid",
    };
    let icon_position = if button.icon_position == "left" {
        "left"
    } else {
        "right"
    };
    let variant_class = match variant {
        "outline" => "button__control--outline",
        "ghost" => "button__control--ghost",
        "gradient" => "button__control--gradient",
        _ => "button__control--solid",
    };
    let icon_position_class = if icon_position == "left" {
        "button__control--icon-left"
    } else {
        "button__control--icon-right"
    };
    let classes = ClassBuilder::new("button__control")
        .add(variant_class)
        .add_if(!button.icon.is_empty(), icon_position_class)
        .add_if(button.disabled, "button__control--disabled")
        .add_if(!button.custom_class.is_empty(), &button.custom_class)
        .build();

    let mut style = StyleBuilder::new();
    if !button.size.is_empty() {
        style = style.var("--button-size", size_to_css(&button.size));
    }
    if !button.background_color.is_empty() {
        style = style.var("--button-background-color", &button.background_color);
    }
    if !button.text_color.is_empty() {
        style = style.var("--button-text-color", &button.text_color);
    }
    if !button.border_color.is_empty() {
        style = style.var("--button-border-color", &button.border_color);
    }
    if let Some(width) = button.border_width {
        style = style.var("--button-border-width", &format!("{}px", width.min(8)));
    }
    let radius = match button.border_radius.as_str() {
        "none" => Some("0"),
        "sm" => Some("4px"),
        "md" => Some("8px"),
        "lg" => Some("12px"),
        "xl" => Some("16px"),
        "full" => Some("9999px"),
        _ => None,
    };
    if let Some(radius) = radius {
        style = style.var("--button-border-radius", radius);
    }
    let style_attr = style.build_attr();
    let mut attributes = Vec::new();
    if !button.url.is_empty() {
        attributes.push(format!(r#"href="{}""#, escape_attr(&button.url)));
        if button.new_tab {
            attributes
                .push(r#"target="_blank" rel="noopener noreferrer" role="button""#.to_string());
        }
    } else if !button.action.is_empty() {
        attributes.push(format!(
            r#"href="javascript:{}" role="button""#,
            escape_attr(&button.action)
        ));
    } else {
        attributes.push(r#"role="button" aria-disabled="true""#.to_string());
    }

    let icon = render_icon(&button.icon);
    let label = if button.text.trim().is_empty() {
        "Button"
    } else {
        button.text.trim()
    };
    let content = if icon_position == "left" {
        format!(
            r#"{}<span class="button__text">{}</span>"#,
            icon,
            escape_html(label)
        )
    } else {
        format!(
            r#"<span class="button__text">{}</span>{}"#,
            escape_html(label),
            icon
        )
    };

    if !button.url.is_empty() || !button.action.is_empty() {
        format!(
            r#"<a class="{}" data-button-element-key="label"{} {}>{}</a>"#,
            escape_attr(&classes),
            style_attr,
            attributes.join(" "),
            content
        )
    } else {
        format!(
            r#"<span class="{}" data-button-element-key="label"{} {}>{}</span>"#,
            escape_attr(&classes),
            style_attr,
            attributes.join(" "),
            content
        )
    }
}

fn render_icon(value: &str) -> String {
    let value = value.trim();
    if value.is_empty() {
        return String::new();
    }

    let (content, data_icon) = if value.starts_with("<svg") && value.ends_with("</svg>") {
        (value.to_string(), String::new())
    } else if value
        .chars()
        .next()
        .map(|character| !character.is_ascii())
        .unwrap_or(false)
    {
        (escape_html(value), String::new())
    } else if let Some(path) = legacy_icon_path(value) {
        (
            format!(
                r#"<svg viewBox="0 0 256 256" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="18">{}</g></svg>"#,
                path
            ),
            format!(r#" data-icon="{}""#, escape_attr(value)),
        )
    } else {
        return String::new();
    };

    format!(
        r#"<span class="button__icon"{} aria-hidden="true">{}</span>"#,
        data_icon, content
    )
}

fn legacy_icon_path(value: &str) -> Option<&'static str> {
    match value {
        "arrow-right" => Some(r#"<path d="M40 128h176M144 56l72 72-72 72" />"#),
        "arrow-left" => Some(r#"<path d="M216 128H40M112 56l-72 72 72 72" />"#),
        "caret-right" => Some(r#"<path d="m96 48 80 80-80 80" />"#),
        "home" | "house" => Some(
            r#"<path d="M40 116 128 40l88 76v92a8 8 0 0 1-8 8h-56v-64h-48v64H48a8 8 0 0 1-8-8Z" />"#,
        ),
        "search" | "magnifying-glass" => {
            Some(r#"<circle cx="112" cy="112" r="72" /><path d="m163 163 53 53" />"#)
        }
        "user" => Some(
            r#"<circle cx="128" cy="88" r="48" /><path d="M40 216c14-43 49-72 88-72s74 29 88 72" />"#,
        ),
        "settings" | "gear-six" => Some(
            r#"<circle cx="128" cy="128" r="32" /><path d="M128 24v32M128 200v32M38 76l28 16M190 164l28 16M38 180l28-16M190 92l28-16M72 40l16 28M168 188l16 28M184 40l-16 28M88 188l-16 28" />"#,
        ),
        "mail" | "envelope" => Some(
            r#"<rect x="32" y="56" width="192" height="144" rx="16" /><path d="m48 72 80 64 80-64" />"#,
        ),
        "phone" => Some(
            r#"<path d="M88 48 56 64c-24 12 4 80 48 124s112 72 124 48l16-32-56-32-24 24c-32-12-60-40-72-72l24-24Z" />"#,
        ),
        "info" => Some(r#"<circle cx="128" cy="128" r="96" /><path d="M128 120v56M128 80h.01" />"#),
        "star" => {
            Some(r#"<path d="m128 24 31 64 70 10-51 50 12 70-62-33-62 33 12-70-51-50 70-10Z" />"#)
        }
        "heart" => Some(
            r#"<path d="M128 216S32 160 32 92a52 52 0 0 1 96-28 52 52 0 0 1 96 28c0 68-96 124-96 124Z" />"#,
        ),
        "cart" | "shopping-cart" => Some(
            r#"<circle cx="92" cy="220" r="12" /><circle cx="188" cy="220" r="12" /><path d="M32 40h28l28 132h104l24-88H72" />"#,
        ),
        "calendar-dots" => Some(
            r#"<rect x="32" y="48" width="192" height="168" rx="16" /><path d="M80 24v48M176 24v48M32 96h192" /><circle cx="92" cy="148" r="10" /><circle cx="128" cy="148" r="10" /><circle cx="164" cy="148" r="10" />"#,
        ),
        "download-simple" => Some(r#"<path d="M128 32v120M80 104l48 48 48-48M48 200h160" />"#),
        "play-circle" => {
            Some(r#"<circle cx="128" cy="128" r="96" /><path d="m112 88 64 40-64 40Z" />"#)
        }
        "check-circle" => {
            Some(r#"<circle cx="128" cy="128" r="96" /><path d="m88 132 28 28 56-64" />"#)
        }
        "plus-circle" => {
            Some(r#"<circle cx="128" cy="128" r="96" /><path d="M128 80v96M80 128h96" />"#)
        }
        "lightning" => Some(r#"<path d="m144 16-96 128h72l-8 96 96-128h-72Z" />"#),
        "globe" => Some(
            r#"<circle cx="128" cy="128" r="96" /><path d="M32 128h192M128 32c32 32 48 64 48 96s-16 64-48 96c-32-32-48-64-48-96s16-64 48-96Z" />"#,
        ),
        "book-open" => Some(
            r#"<path d="M128 72c-24-24-56-32-88-24v144c32-8 64 0 88 24 24-24 56-32 88-24V48c-32-8-64 0-88 24ZM128 72v144" />"#,
        ),
        "chat-circle" => {
            Some(r#"<path d="M128 32a88 88 0 0 0-76 132l-12 52 52-12a88 88 0 1 0 36-172Z" />"#)
        }
        "rocket-launch" => Some(
            r#"<path d="M56 160 24 232l72-32M96 160l-40 40M96 160 64 128c20-52 68-88 144-96-8 76-44 124-96 144ZM152 72a24 24 0 1 0 32 32" />"#,
        ),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn render_json(data: String, _context: String) -> String {
        render(serde_json::from_str(&data).unwrap())
    }

    #[test]
    fn renders_a_single_button() {
        let html = render_json(
            r#"{"text":"Get started","url":"/start","variant":"solid","size":"md","alignment":"center"}"#.to_string(),
            String::new(),
        );
        assert_eq!(html.matches("button__text").count(), 1);
        assert!(html.contains("data-button-element-key=\"label\""));
        assert!(html.contains("button--align-center"));
        assert!(html.contains("href=\"/start\""));
    }

    #[test]
    fn renders_custom_appearance_and_new_tab() {
        let html = render_json(
            r##"{"text":"Visit","url":"/visit","new_tab":true,"variant":"outline","background_color":"#102030","text_color":"#ffffff","border_color":"#ff0000","border_width":4,"border_radius":"full"}"##.to_string(),
            String::new(),
        );
        assert!(html.contains("--button-background-color: #102030"));
        assert!(html.contains("--button-text-color: #ffffff"));
        assert!(html.contains("--button-border-color: #ff0000"));
        assert!(html.contains("--button-border-width: 4px"));
        assert!(html.contains("--button-border-radius: 9999px"));
        assert!(html.contains("target=\"_blank\" rel=\"noopener noreferrer\""));
    }

    #[test]
    fn renders_rich_picker_svg_and_emoji_icons() {
        let svg = render_icon(r#"<svg viewBox="0 0 256 256"><path d="M0 0" /></svg>"#);
        assert!(svg.contains(r#"<span class="button__icon""#));
        assert!(svg.contains(r#"<path d="M0 0" />"#));

        let emoji = render_icon("✨");
        assert!(emoji.contains("✨"));
    }

    #[test]
    fn renders_known_legacy_icon_names_as_svg() {
        let html = render_icon("arrow-right");
        assert!(html.contains("<svg"));
        assert!(html.contains(r#"data-icon="arrow-right""#));
        assert!(!html.contains(">arrow-right<"));
    }

    #[test]
    fn unknown_legacy_icon_name_is_not_printed() {
        assert_eq!(render_icon("not-a-renderable-icon"), "");
    }
}
