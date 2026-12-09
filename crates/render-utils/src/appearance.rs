//! Adaptive neutral surfaces for visitor appearance preferences.

/// Keep authored light colors unchanged until the visitor chooses dark mode.
/// Only pale neutral surfaces are adapted; brand colors, dark colors, alpha,
/// images and existing CSS variables remain authored values.
pub fn adaptive_background(value: &str) -> String {
    if let Some(color) = neutral_surface(value) {
        return color;
    }
    if value.contains("var(") || !value.to_ascii_lowercase().contains("gradient(") {
        return value.to_string();
    }
    let bytes = value.as_bytes();
    let mut result = String::new();
    let mut copied = 0;
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'#' {
            let start = index;
            index += 1;
            while index < bytes.len() && bytes[index].is_ascii_hexdigit() {
                index += 1;
            }
            if let Some(color) = neutral_surface(&value[start..index]) {
                result.push_str(&value[copied..start]);
                result.push_str(&color);
                copied = index;
            }
        } else {
            index += 1;
        }
    }
    result.push_str(&value[copied..]);
    result
}

fn rgb_color(value: &str) -> Option<[u8; 3]> {
    let normalized = value.trim().to_ascii_lowercase();
    if matches!(normalized.as_str(), "white" | "whitesmoke") {
        return Some(if normalized == "white" {
            [255; 3]
        } else {
            [245; 3]
        });
    }
    if let Some(hex) = normalized.strip_prefix('#') {
        let hex = match hex.len() {
            3 => hex.chars().flat_map(|c| [c, c]).collect::<String>(),
            6 => hex.to_string(),
            8 if hex.ends_with("ff") => hex[..6].to_string(),
            _ => return None,
        };
        if !hex.bytes().all(|c| c.is_ascii_hexdigit()) {
            return None;
        }
        return Some([
            u8::from_str_radix(&hex[0..2], 16).ok()?,
            u8::from_str_radix(&hex[2..4], 16).ok()?,
            u8::from_str_radix(&hex[4..6], 16).ok()?,
        ]);
    }
    let inner = normalized.strip_prefix("rgb(")?.strip_suffix(')')?;
    let parts: Vec<_> = inner.split(',').map(str::trim).collect();
    if parts.len() != 3 {
        return None;
    }
    Some([
        parts[0].parse().ok()?,
        parts[1].parse().ok()?,
        parts[2].parse().ok()?,
    ])
}

fn neutral_surface(value: &str) -> Option<String> {
    let rgb = rgb_color(value)?;
    let min = *rgb.iter().min()?;
    let max = *rgb.iter().max()?;
    if min < 220 || max - min > 24 {
        return None;
    }
    let token = if min >= 250 {
        "--cms-dark-surface-elevated"
    } else {
        "--cms-dark-surface"
    };
    Some(format!("var({token}, {value})"))
}

/// Use for text paired with an adaptive neutral button surface.
pub fn adaptive_surface_text(value: &str) -> String {
    if let Some(rgb) = rgb_color(value) {
        let min = *rgb.iter().min().unwrap();
        let max = *rgb.iter().max().unwrap();
        if max <= 100 && max - min <= 32 {
            return format!("var(--cms-dark-text, {value})");
        }
    }
    value.to_string()
}


#[cfg(test)]
mod adaptive_color_tests {
    use super::*;

    #[test]
    fn neutral_surfaces_keep_exact_light_fallbacks() {
        for color in [
            "#fff",
            "#ffffff",
            "#FAFAFA",
            "rgb(255, 255, 255)",
            "white",
            "#f8fafc",
            "#e2e8f0",
        ] {
            let adapted = adaptive_background(color);
            assert!(
                adapted.starts_with("var(--cms-dark-surface"),
                "{color}: {adapted}"
            );
            assert!(adapted.ends_with(&format!(", {color})")));
        }
        for color in [
            "#146c4c",
            "#0f172a",
            "#ffed00",
            "transparent",
            "#ffffff80",
            "rgba(255,255,255,0.2)",
            "var(--custom, #fff)",
        ] {
            assert_eq!(adaptive_background(color), color);
        }
    }

    #[test]
    fn neutral_gradient_stops_adapt_without_replacing_brand_stops() {
        let gradient = "linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%)";
        let adapted = adaptive_background(gradient);
        assert!(adapted.contains("var(--cms-dark-surface-elevated, #ffffff) 0%"));
        assert!(adapted.contains("var(--cms-dark-surface, #f1f5f9) 100%"));
        let branded = "linear-gradient(135deg, #146c4c 0%, #104d39 100%)";
        assert_eq!(adaptive_background(branded), branded);
        assert_eq!(
            adaptive_background("linear-gradient(var(--brand, #fff), #fff)"),
            "linear-gradient(var(--brand, #fff), #fff)"
        );
        assert_eq!(
            adaptive_surface_text("#172b24"),
            "var(--cms-dark-text, #172b24)"
        );
        assert_eq!(adaptive_surface_text("#ffffff"), "#ffffff");
    }
}
