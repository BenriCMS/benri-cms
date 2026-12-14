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
