//! Optional visitor appearance preference, independent from Builder's own theme.
use serde::Deserialize;
use serde_json::Value;

#[derive(Debug, Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
struct Appearance {
    enabled: bool,
    default_mode: Mode,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Mode {
    #[default]
    System,
    Light,
    Dark,
}

impl Mode {
    fn as_str(&self) -> &'static str {
        match self {
            Self::System => "system",
            Self::Light => "light",
            Self::Dark => "dark",
        }
    }
}

fn configuration(layout: &Value) -> Option<Appearance> {
    let value = layout.get("appearance")?;
    if !value.is_object() {
        return None;
    }
    serde_json::from_value(value.clone()).ok()
}

pub(crate) fn valid_appearance(layout: &Value) -> bool {
    layout.get("appearance").is_none() || configuration(layout).is_some()
}

/// Navigation owns this preference. Old page preferences remain a fallback
/// until an author adds, edits or explicitly removes the navigation element.
pub(crate) fn resolve_navigation(navigation: &Value, layout: &Value) -> Value {
    let settings = navigation
        .get("appearance")
        .or_else(|| layout.get("appearance"));
    settings
        .map(|value| serde_json::json!({"appearance":value}))
        .unwrap_or_else(|| serde_json::json!({}))
}

pub(crate) fn render_head(
    layout: &Value,
    dark_colors: Option<&crate::theme::ThemeColors>,
) -> String {
    let Some(settings) = configuration(layout).filter(|settings| settings.enabled) else {
        return String::new();
    };
    format!(
        "<style>{}{}</style>\n<script data-consent-category=\"necessary\">var cmsAppearanceDefault='{}';\n{}</script>\n",
        crate::html_tags::style_contents(&dark_palette_css(dark_colors)),
        APPEARANCE_CSS,
        settings.default_mode.as_str(),
        APPEARANCE_SCRIPT
    )
}

// Run before CSS is painted, tolerate blocked storage, and continue tracking the
// OS while System is selected. Store only an explicit visitor choice.
const APPEARANCE_SCRIPT: &str = include_str!("site_appearance.js");

fn fallback_dark_colors() -> crate::theme::ThemeColors {
    let mut base: Value = serde_json::from_str(include_str!("../../themes/default/theme.json"))
        .expect("valid default theme");
    let dark: Value = serde_json::from_str(include_str!("../../themes/dark-theme/theme.json"))
        .expect("valid dark theme");
    base["colors"]
        .as_object_mut()
        .unwrap()
        .extend(dark["colors"].as_object().unwrap().clone());
    serde_json::from_value(base["colors"].clone()).expect("valid theme colors")
}

fn dark_palette_css(dark_colors: Option<&crate::theme::ThemeColors>) -> String {
    let colors = dark_colors.cloned().unwrap_or_else(fallback_dark_colors);
    let values = serde_json::to_value(colors).expect("theme colors serialize");
    let mut css = String::from("html[data-cms-appearance=\"dark\"]{");
    for (name, value) in values.as_object().unwrap() {
        if let Some(color) = value.as_str() {
            css.push_str(&format!("--theme-{}:{};", name.replace('_', "-"), color));
        }
    }
    css.push('}');
    css
}

const APPEARANCE_CSS: &str = r#"
html[data-cms-appearance="dark"]{color-scheme:dark;--cms-only-light:initial;--cms-only-dark: ;--cms-dark-surface:var(--theme-surface);--cms-dark-surface-elevated:var(--theme-surface-elevated);--cms-dark-text:var(--theme-text);--cms-dark-border:var(--theme-border);--cms-primary-foreground:var(--theme-background)}
"#;

/// Root palette aliases avoid cycles when plugins override theme tokens locally.
pub(crate) const LIGHT_COLOR_CSS: &str = "<style>html{color-scheme:light;--cms-only-light: ;--cms-only-dark:initial;--cms-appearance-text:var(--theme-text);--cms-appearance-surface:var(--theme-surface);--cms-appearance-border:var(--theme-border);--cms-appearance-text-muted:var(--theme-text-muted)}</style>\n";

/// Render-only color projection shared by native and WASM components. The
/// metadata remains in saved JSON; plugins receive only their ordinary fields.
pub(crate) fn apply_dark_colors(value: &mut Value) {
    apply_dark_colors_in(value, "", None, None);
}

pub(crate) fn apply_component_dark_colors(value: &mut Value, schema: &Value, ui: &Value) {
    apply_dark_colors_in(value, "", Some(schema), Some(ui));
}

fn color_field(field: &str, schema: Option<&Value>, ui: Option<&Value>) -> bool {
    // Match the shared form's color controls, never renderer-owned/private data.
    if field.starts_with('_') || schema.is_some_and(|s| s.get("enum").is_some()
        || s.get("type").and_then(Value::as_str).is_some_and(|t| t != "string")) {
        return false;
    }
    ui.and_then(|u| u.get("type")).and_then(Value::as_str) == Some("color")
        || (field.to_ascii_lowercase().contains("color") && !field.contains("gradient"))
}

fn apply_dark_colors_in(value: &mut Value, parent: &str, schema: Option<&Value>, ui: Option<&Value>) {
    match value {
        Value::Array(items) => items.iter_mut().for_each(|item| apply_dark_colors_in(
            item, parent, schema.map(|s| s.get("items").unwrap_or(&Value::Null)), ui.and_then(|u| u.get("itemFields")),
        )),
        Value::Object(object) => {
            let overrides = object.remove("_dark_colors");
            for (key, child) in object.iter_mut() {
                let child_schema = schema.map(|s| s.get("properties").and_then(|p| p.get(key))
                    .or_else(|| s.get("additionalProperties").filter(|p| p.is_object())).unwrap_or(&Value::Null));
                let child_ui = ui.and_then(|u| u.get("fields").unwrap_or(u).get(key));
                apply_dark_colors_in(child, key, child_schema, child_ui);
            }
            if let Some(overrides) = overrides.and_then(|v| v.as_object().cloned()) {
                for (field, dark) in overrides {
                    let field_schema = schema.and_then(|s| s.get("properties").and_then(|p| p.get(&field))
                        .or_else(|| s.get("additionalProperties").filter(|p| p.is_object())));
                    let field_ui = ui.and_then(|u| u.get("fields").unwrap_or(u).get(&field));
                    if (schema.is_some() && field_schema.is_none()
                        && field_ui.and_then(|u| u.get("type")).and_then(Value::as_str) != Some("color"))
                        || !color_field(&field, field_schema, field_ui)
                        || object.get(&field).is_some_and(|value| !value.is_string()) {
                        continue;
                    }
                    let inherited = if field == "color" && !(parent.contains("button") || parent.contains("cta") || object.contains_key("text_color")) {
                        "var(--cms-appearance-text)"
                    } else { theme_color(&field) };
                    let light = object.get(&field).and_then(Value::as_str).filter(|v| !v.is_empty() && *v != "auto");
                    if light.is_some_and(|v| !safe_color(v)) { continue; }
                    let Some(choice) = dark.as_str() else { continue };
                    let dark = match choice {
                        "light" => match light { Some(light) => light, None => continue },
                        "theme-text" => "var(--cms-appearance-text)",
                        "theme" => inherited,
                        color if safe_color(color) => color,
                        _ => continue,
                    };
                    let rendered = match light {
                        Some(light) => format!("light-dark({light}, {dark})"),
                        None => format!("var(--cms-only-dark, revert-layer) var(--cms-only-light, {dark})"),
                    };
                    object.insert(field, Value::String(rendered));
                }
            }
        }
        _ => {}
    }
}

// Accept picker hex, theme tokens, basic names and bounded numeric color functions.
// Arbitrary CSS must never enter a generated function or style boundary.
fn safe_color(color: &str) -> bool {
    if let Some(hex) = color.strip_prefix('#') {
        return matches!(hex.len(), 3 | 4 | 6 | 8) && hex.bytes().all(|c| c.is_ascii_hexdigit());
    }
    if matches!(color, "transparent" | "white" | "black" | "currentColor") { return true; }
    if let Some((function, body)) = color.split_once('(') {
        if matches!(function, "rgb" | "rgba" | "hsl" | "hsla") {
            let Some(body) = body.strip_suffix(')') else { return false };
            if body.len() > 128 || body.matches('/').count() > 1 { return false; }
            let parts: Vec<_> = body.split(|c: char| c == ',' || c == '/' || c.is_ascii_whitespace())
                .filter(|part| !part.is_empty()).collect();
            return matches!(parts.len(), 3 | 4) && parts.iter().all(|part| {
                let number = part.strip_suffix('%').or_else(|| part.strip_suffix("deg")).unwrap_or(part);
                !number.is_empty() && number.bytes().all(|c| c.is_ascii_digit() || matches!(c, b'.' | b'+' | b'-'))
                    && number.parse::<f64>().is_ok_and(|value| value.is_finite())
            });
        }
    }
    color.strip_prefix("var(--theme-").and_then(|v| v.strip_suffix(')'))
        .is_some_and(|name| !name.is_empty() && name.bytes().all(|c| c.is_ascii_lowercase() || c == b'-'))
}

fn theme_color(field: &str) -> &'static str {
    if field.contains("border") { "var(--cms-appearance-border)" }
    else if field.to_ascii_lowercase().contains("background") || field.ends_with("_bg") || field == "color"
        || matches!(field, "cta_color" | "secondary_cta_color" | "secondary_color")
        || (field.contains("button") && field.ends_with("_color") && !field.contains("text") && !field.contains("icon")) {
        "var(--cms-appearance-surface)"
    } else if field.contains("muted") { "var(--cms-appearance-text-muted)" }
    else { "var(--cms-appearance-text)" }
}

#[cfg(test)]
#[path = "site_appearance/tests.rs"]
mod tests;
