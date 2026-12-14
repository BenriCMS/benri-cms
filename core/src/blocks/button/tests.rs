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
