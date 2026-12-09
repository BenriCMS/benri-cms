pub(super) fn render(data: serde_json::Value) -> String {
    // Return raw HTML content (no escaping needed)
    data.get("html")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}
