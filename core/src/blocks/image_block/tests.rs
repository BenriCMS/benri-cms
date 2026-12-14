use super::*;

fn render_json(data: String, _context: String) -> String {
    render(serde_json::from_str(&data).unwrap())
}

#[test]
fn image_transform_is_rendered_for_published_crop() {
    let html = render_json(
        r#"{"url":"/image.png","image_scale":175,"image_focus_x":0,"image_focus_y":75.25,"image_pan_x":-20}"#.to_string(),
        "{}".to_string(),
    );
    assert!(html.contains("--img-scale: 1.75"));
    assert!(html.contains("--img-position-x: 0%"));
    assert!(html.contains("--img-position-y: 75.25%"));
    assert!(!html.contains("--img-pan"));
}

#[test]
fn empty_image_renders_placeholder_with_size_and_alignment() {
    let html = render_json(
        r#"{"size":60,"align":"center"}"#.to_string(),
        "{}".to_string(),
    );

    assert!(html.contains("image-block--placeholder"));
    assert!(html.contains("image-block--center"));
    assert!(html.contains("--img-size: 60%"));
    assert!(html.contains("image-block__placeholder"));
    assert!(!html.contains("<img"));
}

#[test]
fn image_renders_source_alt_and_exact_dimensions() {
    let html = render_json(
        r#"{"url":"https://example.com/photo.jpg","alt":"A photo","width":640,"height":480,"border_radius":39}"#
            .to_string(),
        "{}".to_string(),
    );

    assert!(html.contains(r#"src="https://example.com/photo.jpg""#));
    assert!(html.contains(r#"alt="A photo""#));
    assert!(html.contains(r#"width="640""#));
    assert!(html.contains(r#"height="480""#));
    assert!(html.contains(r#"style="border-radius:39px""#));
    assert!(html.contains("--img-width: 640px"));
    assert!(html.contains("--img-height: 480px"));
}
