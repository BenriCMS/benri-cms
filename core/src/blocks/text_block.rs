use cms_plugin_utils::{ClassBuilder, StyleBuilder, spacing_to_css};
use serde::Deserialize;

#[derive(Deserialize, Default)]
#[serde(default)]
struct TextBlockData {
    content: String,
    text_decoration: Vec<String>,
    color: String,
    background_color: String,
    align: String,
    line_height: f64,
    spacing_top: String,
    spacing_bottom: String,
    spacing_sides: String,
}

pub(super) fn render(data: serde_json::Value) -> String {
    let text: TextBlockData = match serde_json::from_value(data) {
        Ok(value) => value,
        Err(_) => TextBlockData::default(),
    };

    if text.content.trim().is_empty() {
        return String::new();
    }

    let classes = ClassBuilder::new("text-block")
        .add_if(text.align == "center", "text-block--center")
        .add_if(text.align == "right", "text-block--right")
        .add_if(
            text.align.is_empty() || text.align == "left",
            "text-block--left",
        )
        .build();

    let section_style_attr = section_style_attr(
        &text.spacing_top,
        &text.spacing_bottom,
        &text.spacing_sides,
        &text.background_color,
    );
    let content_style_attr = text_style_attr(&text.text_decoration, &text.color, text.line_height);

    format!(
        r#"<section class="{}"{}><div class="text-block-content" data-text-block-editable="content"{}>{}</div></section>"#,
        classes, section_style_attr, content_style_attr, text.content
    )
}

fn section_style_attr(
    spacing_top: &str,
    spacing_bottom: &str,
    spacing_sides: &str,
    background_color: &str,
) -> String {
    StyleBuilder::new()
        .var(
            "--text-block-pt",
            &spacing_to_css(if spacing_top.is_empty() {
                "lg"
            } else {
                spacing_top
            }),
        )
        .var(
            "--text-block-pb",
            &spacing_to_css(if spacing_bottom.is_empty() {
                "lg"
            } else {
                spacing_bottom
            }),
        )
        .var(
            "--text-block-px",
            &spacing_to_css(if spacing_sides.is_empty() {
                "none"
            } else {
                spacing_sides
            }),
        )
        .prop_if(
            !background_color.is_empty(),
            "background-color",
            background_color,
        )
        .build_attr()
}

fn text_style_attr(text_decoration: &[String], color: &str, line_height: f64) -> String {
    let line_height = if line_height > 0.0 {
        line_height.clamp(1.0, 2.0)
    } else {
        1.5
    };
    let mut style =
        StyleBuilder::new().var("--text-block-line-height", &format!("{}", line_height));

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

#[cfg(test)]
mod tests {
    use super::*;

    fn render_json(data: String, _context: String) -> String {
        render(serde_json::from_str(&data).unwrap())
    }

    #[test]
    fn translucent_background_preserves_text_alignment_and_formatting() {
        let content = "<p><strong>Readable</strong> <a href='/about'>link</a></p>";
        for align in ["left", "center", "right"] {
            let html = render(
                serde_json::json!({"content":content,"align":align,"background_color":"#12345680"}),
            );
            assert!(html.contains("background-color: #12345680"));
            assert!(html.contains(&format!("text-block--{align}")));
            assert!(html.contains(content));
            assert!(!html.contains("opacity:"));
        }
    }

    #[test]
    fn text_line_height_defaults_to_a_tighter_value() {
        let html = render_json(r#"{"content":"<p>Text</p>"}"#.into(), "{}".into());
        assert!(html.contains("--text-block-line-height: 1.5"));
    }

    #[test]
    fn text_line_height_is_configurable_and_clamped() {
        let html = render_json(
            r#"{"content":"<p>Text</p>","line_height":1.2}"#.into(),
            "{}".into(),
        );
        assert!(html.contains("--text-block-line-height: 1.2"));

        let html = render_json(
            r#"{"content":"<p>Text</p>","line_height":4}"#.into(),
            "{}".into(),
        );
        assert!(html.contains("--text-block-line-height: 2"));
    }
}
