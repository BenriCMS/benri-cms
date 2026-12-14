use super::*;

fn render_json(data: String, _context: String) -> String {
    render(serde_json::from_str(&data).unwrap())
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
