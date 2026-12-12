pub(super) fn render(data: serde_json::Value) -> String {
    // Keep authored markup intact while helping copied fundraising embeds.
    crate::iframe_accessibility::render_html(
        data.get("html").and_then(|v| v.as_str()).unwrap_or(""),
    )
}
