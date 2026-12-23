/// Recognize only the conditional color grammar emitted by Core. Each branch
/// must independently be a bounded color; arbitrary CSS functions are rejected.
pub fn is_projected_color(value: &str) -> bool {
    if value.len() > 512 { return false; }
    if let Some(body) = value.strip_prefix("light-dark(").and_then(|v| v.strip_suffix(')')) {
        let mut depth = 0usize;
        let mut separator = None;
        for (index, byte) in body.bytes().enumerate() {
            match byte {
                b'(' => depth += 1,
                b')' => { if depth == 0 { return false; } depth -= 1; }
                b',' if depth == 0 => { if separator.replace(index).is_some() { return false; } }
                _ => {}
            }
        }
        return depth == 0 && separator.is_some_and(|index|
            scalar(body[..index].trim()) && scalar(body[index + 1..].trim()));
    }
    value.strip_prefix("var(--cms-only-dark, revert-layer) var(--cms-only-light, ")
        .and_then(|v| v.strip_suffix(')')).is_some_and(scalar)
}

fn scalar(value: &str) -> bool {
    if value.len() > 160 { return false; }
    if let Some(hex) = value.strip_prefix('#') {
        return matches!(hex.len(), 3 | 4 | 6 | 8) && hex.bytes().all(|c| c.is_ascii_hexdigit());
    }
    if matches!(value, "transparent" | "white" | "black" | "currentColor") { return true; }
    if value.strip_prefix("var(--theme-").and_then(|v| v.strip_suffix(')'))
        .is_some_and(|name| !name.is_empty() && name.bytes().all(|c| c.is_ascii_lowercase() || c == b'-')) {
        return true;
    }
    if matches!(value, "var(--cms-appearance-text)" | "var(--cms-appearance-surface)" |
        "var(--cms-appearance-border)" | "var(--cms-appearance-text-muted)") { return true; }
    if let Some((function, body)) = value.split_once('(') {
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
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_core_projection_branches_only() {
        for value in ["light-dark(#123456, #abcdef)", "light-dark(rgba(1,2,3,0.5), var(--cms-appearance-text))",
            "var(--cms-only-dark, revert-layer) var(--cms-only-light, #abcdef)"] {
            assert!(is_projected_color(value), "{value}");
        }
        for value in ["light-dark(#fff, url(x))", "light-dark(#fff, red);color:red", "light-dark(#fff, var(--x,red))",
            "light-dark(#fff, light-dark(#fff,#000))", "var(--cms-only-dark, revert-layer) var(--cms-only-light, #fff);background:red",
            "light-dark(#fff, #000, #111)", "light-dark(#fff, </style>)", "#abcdef"] {
            assert!(!is_projected_color(value), "{value}");
        }
    }
}
