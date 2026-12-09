#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{ClassBuilder, StyleBuilder, escape_attr, spacing_to_css};
use serde::Deserialize;

struct Component;

#[derive(Deserialize, Default)]
#[serde(default)]
struct StepsData {
    columns: String,
    gap: String,
    number_position: String,
    number_background_color: String,
    number_text_color: String,
    number_font_family: String,
    connector: String,
    connector_color: String,
    padding_top: String,
    padding_bottom: String,
    padding_horizontal: String,
    custom_class: String,
    #[serde(rename = "_cell_html")]
    cell_html: Vec<String>,
}

fn safe_color(value: &str, fallback: &str) -> String {
    let value = value.trim();
    if value.is_empty() || value.contains([';', '{', '}']) {
        fallback.to_string()
    } else {
        value.to_string()
    }
}

fn safe_font(value: &str) -> String {
    let value = value.trim();
    if value.is_empty() || value.contains([';', '{', '}']) {
        "inherit".to_string()
    } else {
        value.to_string()
    }
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let steps: StepsData = serde_json::from_str(&data).unwrap_or_default();
        let columns = match steps.columns.as_str() {
            "2" | "4" => steps.columns.as_str(),
            _ => "3",
        };
        let number_position = match steps.number_position.as_str() {
            "left" | "right" => steps.number_position.as_str(),
            _ => "center",
        };
        let connector = match steps.connector.as_str() {
            "none" | "arrows" => steps.connector.as_str(),
            _ => "line",
        };
        let classes = ClassBuilder::new("steps")
            .add(&format!("steps--cols-{columns}"))
            .add(&format!("steps--number-{number_position}"))
            .add(&format!("steps--connector-{connector}"))
            .add_if(
                !steps.custom_class.is_empty(),
                &escape_attr(&steps.custom_class),
            )
            .build();

        let mut style = StyleBuilder::new()
            .var(
                "--steps-number-bg",
                &safe_color(&steps.number_background_color, "#2563eb"),
            )
            .var(
                "--steps-number-color",
                &safe_color(&steps.number_text_color, "#ffffff"),
            )
            .var("--steps-number-font", &safe_font(&steps.number_font_family))
            .var(
                "--steps-connector-color",
                &safe_color(&steps.connector_color, "#cbd5e1"),
            );
        if !steps.gap.is_empty() {
            style = style.var("--steps-gap", &spacing_to_css(&steps.gap));
        }
        if !steps.padding_top.is_empty() {
            style = style.var("--steps-pt", &spacing_to_css(&steps.padding_top));
        }
        if !steps.padding_bottom.is_empty() {
            style = style.var("--steps-pb", &spacing_to_css(&steps.padding_bottom));
        }
        if !steps.padding_horizontal.is_empty() {
            style = style.var("--steps-px", &spacing_to_css(&steps.padding_horizontal));
        }

        let items = steps
            .cell_html
            .iter()
            .enumerate()
            .map(|(index, html)| {
                format!(
                    r#"<li class="steps__item"><div class="steps__number" aria-label="Step {}"><span aria-hidden="true">{}</span></div><div class="steps__card">{}</div></li>"#,
                    index + 1,
                    index + 1,
                    html
                )
            })
            .collect::<String>();

        format!(
            r#"<section class="{}"{}><ol class="steps__list">{}</ol></section>"#,
            escape_attr(&classes),
            style.build_attr(),
            items
        )
    }
}

bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_numbered_cards_with_custom_number_and_arrow_styles() {
        let html = Component::render(
            serde_json::json!({
                "columns": "4",
                "number_position": "right",
                "number_background_color": "#7f1d1d",
                "number_text_color": "#fef2f2",
                "number_font_family": "Inter, sans-serif",
                "connector": "arrows",
                "connector_color": "#ef4444",
                "_cell_html": ["<article>First</article>", "<article>Second</article>"]
            }).to_string(),
            "{}".into(),
        );

        assert!(html.contains("steps--cols-4"));
        assert!(html.contains("steps--number-right"));
        assert!(html.contains("steps--connector-arrows"));
        assert!(html.contains("--steps-number-bg: #7f1d1d"));
        assert!(html.contains("--steps-number-font: Inter, sans-serif"));
        assert!(html.contains("--steps-connector-color: #ef4444"));
        assert!(html.contains("aria-label=\"Step 1\""));
        assert!(html.contains("<article>Second</article>"));
    }

    #[test]
    fn rejects_style_breakout_characters() {
        let html = Component::render(
            r##"{"number_background_color":"red; display:none","number_font_family":"x} body { color:red","_cell_html":["card"]}"##.into(),
            "{}".into(),
        );
        assert!(html.contains("--steps-number-bg: #2563eb"));
        assert!(html.contains("--steps-number-font: inherit"));
        assert!(!html.contains("display:none"));
    }
}
