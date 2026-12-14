use super::*;
use serde_json::json;

#[test]
fn finds_nested_rich_text_absolute_urls_and_drafts_without_prefix_matches() {
    for value in [
        json!({"blocks": [{"images": ["/uploads/photo.png"]}]}),
        json!({"html": "<img src=\"https://site.test/uploads/photo.png?v=2\">"}),
        json!({"draft": {"image": "/uploads/photo.png#crop"}}),
        json!("background-image:url('/uploads/photo.png')"),
    ] {
        assert!(contains_reference(&value, "/uploads/photo.png"), "{value}");
    }
    for value in [
        json!("/uploads/photo.png.webp"),
        json!("/uploads/photo.png-2"),
        json!("/uploads/photo.png/other"),
        json!(null),
    ] {
        assert!(!contains_reference(&value, "/uploads/photo.png"));
    }
}

#[test]
fn reports_each_location_once_and_preserves_location_details() {
    let usage = MediaUsage {
        kind: "page",
        id: "home".into(),
        title: "Home (/)".into(),
    };
    let sources = vec![MediaSource {
        usage: usage.clone(),
        content: json!(["/uploads/a.jpg", "/uploads/a.jpg"]),
    }];
    assert_eq!(usage_for(&sources, "a.jpg"), vec![usage]);
    assert!(usage_for(&sources, "unused.jpg").is_empty());
}

#[test]
fn filenames_cannot_escape_upload_directory() {
    for invalid in [
        "", ".", "..", "../a.png", "a/b.png", "a\\b.png", "%2e%2e", "a\0.png",
    ] {
        assert!(!valid_image_filename(invalid), "{invalid}");
    }
    assert!(valid_image_filename("a-b_2.png"));
}
