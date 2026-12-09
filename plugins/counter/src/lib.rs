#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{
    ClassBuilder, StyleBuilder, escape_attr, escape_html, heading_size_to_css, size_to_css,
    spacing_to_css,
};
use serde::Deserialize;
use serde_json::Value;

struct Component;

#[derive(Deserialize, Default)]
#[serde(default)]
struct CounterData {
    items: Vec<CounterItem>,
    columns: String,
    alignment: String,
    gap: String,
    number_size: Value,
    number_font_family: String,
    description_size: Value,
    description_font_family: String,
    number_color: String,
    description_color: String,
    background_color: String,
    padding_top: String,
    padding_bottom: String,
    padding_horizontal: String,
    max_width: String,
    custom_class: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct CounterItem {
    number: String,
    description: String,
    custom_style: bool,
    number_size: Value,
    number_color: String,
    number_font_family: String,
    description_size: Value,
    description_color: String,
    description_font_family: String,
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let counter: CounterData = match serde_json::from_str(&data) {
            Ok(value) => value,
            Err(_) => CounterData::default(),
        };

        let items = if counter.items.is_empty() {
            default_items()
        } else {
            counter.items
        };

        if items
            .iter()
            .all(|item| item.number.trim().is_empty() && item.description.trim().is_empty())
        {
            return String::new();
        }

        let classes = ClassBuilder::new("counter")
            .add_if(counter.columns == "2", "counter--cols-2")
            .add_if(counter.columns == "3", "counter--cols-3")
            .add_if(counter.columns == "4", "counter--cols-4")
            .add_if(counter.columns == "5", "counter--cols-5")
            .add_if(
                counter.columns.is_empty() || counter.columns == "auto",
                "counter--cols-auto",
            )
            .add_if(counter.alignment == "left", "counter--align-left")
            .add_if(
                counter.alignment.is_empty() || counter.alignment == "center",
                "counter--align-center",
            )
            .add_if(counter.alignment == "right", "counter--align-right")
            .add_if(counter.max_width == "narrow", "counter--narrow")
            .add_if(
                counter.max_width.is_empty() || counter.max_width == "default",
                "counter--default",
            )
            .add_if(counter.max_width == "wide", "counter--wide")
            .add_if(counter.max_width == "full", "counter--full")
            .add_if(
                !counter.custom_class.is_empty(),
                &escape_attr(&counter.custom_class),
            )
            .build();

        let section_style = StyleBuilder::new()
            .var(
                "--counter-pt",
                &spacing_to_css(default_token(&counter.padding_top, "2xl")),
            )
            .var(
                "--counter-pb",
                &spacing_to_css(default_token(&counter.padding_bottom, "2xl")),
            )
            .var(
                "--counter-px",
                &spacing_to_css(default_token(&counter.padding_horizontal, "lg")),
            )
            .var(
                "--counter-gap",
                &spacing_to_css(default_token(&counter.gap, "xl")),
            )
            .var(
                "--counter-number-size",
                &text_size_to_css(&counter.number_size, "5xl", true),
            )
            .var_if(
                !counter.number_font_family.is_empty() && counter.number_font_family != "inherit",
                "--counter-number-font",
                &counter.number_font_family,
            )
            .var(
                "--counter-description-size",
                &text_size_to_css(&counter.description_size, "xl", false),
            )
            .var_if(
                !counter.description_font_family.is_empty()
                    && counter.description_font_family != "inherit",
                "--counter-description-font",
                &counter.description_font_family,
            )
            .var_if(
                !counter.number_color.is_empty() && counter.number_color != "#ffbd38",
                "--counter-number-color",
                &counter.number_color,
            )
            .var_if(
                !counter.description_color.is_empty(),
                "--counter-description-color",
                &counter.description_color,
            )
            .prop_if(
                !counter.background_color.is_empty(),
                "background",
                &counter.background_color,
            )
            .build_attr();

        let rendered_items = items
            .iter()
            .filter(|item| !item.number.trim().is_empty() || !item.description.trim().is_empty())
            .enumerate()
            .map(|(index, item)| render_item(index, item))
            .collect::<String>();

        format!(
            r#"<section class="{}"{}><div class="counter__inner">{}</div></section>"#,
            classes, section_style, rendered_items
        )
    }
}

fn render_item(index: usize, item: &CounterItem) -> String {
    let style_attr = item_style_attr(item);
    format!(
        r#"<div class="counter__item" data-counter-item-index="{}"{}><div class="counter__number" data-counter-field="number">{}</div><div class="counter__description" data-counter-field="description">{}</div></div>"#,
        index,
        style_attr,
        escape_html(item.number.trim()),
        escape_html(item.description.trim())
    )
}

fn item_style_attr(item: &CounterItem) -> String {
    if !item.custom_style {
        return String::new();
    }

    StyleBuilder::new()
        .var_if(
            !is_empty_size(&item.number_size),
            "--counter-number-size",
            &text_size_to_css(&item.number_size, "5xl", true),
        )
        .var_if(
            !item.number_color.is_empty() && item.number_color != "#ffbd38",
            "--counter-number-color",
            &item.number_color,
        )
        .var_if(
            !item.number_font_family.is_empty() && item.number_font_family != "inherit",
            "--counter-number-font",
            &item.number_font_family,
        )
        .var_if(
            !is_empty_size(&item.description_size),
            "--counter-description-size",
            &text_size_to_css(&item.description_size, "xl", false),
        )
        .var_if(
            !item.description_color.is_empty(),
            "--counter-description-color",
            &item.description_color,
        )
        .var_if(
            !item.description_font_family.is_empty() && item.description_font_family != "inherit",
            "--counter-description-font",
            &item.description_font_family,
        )
        .build_attr()
}

fn default_items() -> Vec<CounterItem> {
    vec![
        CounterItem {
            number: "118k+".to_string(),
            description: "na Instagramie".to_string(),
            ..CounterItem::default()
        },
        CounterItem {
            number: "46k+".to_string(),
            description: "na Facebooku".to_string(),
            ..CounterItem::default()
        },
        CounterItem {
            number: "31k+".to_string(),
            description: "w newsletterze".to_string(),
            ..CounterItem::default()
        },
    ]
}

fn default_token<'a>(value: &'a str, fallback: &'a str) -> &'a str {
    if value.is_empty() { fallback } else { value }
}

fn is_empty_size(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(text) => text.trim().is_empty(),
        _ => false,
    }
}

fn text_size_to_css(value: &Value, fallback_token: &str, heading: bool) -> String {
    match value {
        Value::Number(number) => number
            .as_f64()
            .map(|size| format_css_px(size))
            .unwrap_or_else(|| token_size_to_css(fallback_token, heading)),
        Value::String(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                token_size_to_css(fallback_token, heading)
            } else if let Ok(size) = trimmed.parse::<f64>() {
                format_css_px(size)
            } else if trimmed.ends_with("px")
                || trimmed.ends_with("rem")
                || trimmed.ends_with("em")
                || trimmed.ends_with('%')
                || trimmed.starts_with("clamp(")
                || trimmed.starts_with("min(")
                || trimmed.starts_with("max(")
            {
                trimmed.to_string()
            } else {
                token_size_to_css(trimmed, heading)
            }
        }
        _ => token_size_to_css(fallback_token, heading),
    }
}

fn token_size_to_css(token: &str, heading: bool) -> String {
    if heading {
        heading_size_to_css(token).to_string()
    } else {
        size_to_css(token).to_string()
    }
}

fn format_css_px(size: f64) -> String {
    if size.fract() == 0.0 {
        format!("{}px", size as i64)
    } else {
        format!("{:.2}px", size)
    }
}

bindings::export!(Component with_types_in bindings);
