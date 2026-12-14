//! Provider-independent iframe defaults for public block output only.
//! The browser decides which frames are offscreen; no script or network work
//! runs here, and the saved document remains byte-for-byte unchanged.
use crate::html_tags::{Tag, start_tags};
use crate::iframe_accessibility::decode_entities_once;

fn zero_dimension(value: &str) -> bool {
    let value = value.trim().trim_end_matches("!important").trim();
    [
        "", "%", "px", "cm", "mm", "q", "in", "pc", "pt", "em", "ex", "cap", "ch", "ic", "lh",
        "rem", "rex", "rcap", "rch", "ric", "rlh", "vw", "vh", "vi", "vb", "vmin", "vmax", "svw",
        "svh", "svi", "svb", "svmin", "svmax", "lvw", "lvh", "lvi", "lvb", "lvmin", "lvmax", "dvw",
        "dvh", "dvi", "dvb", "dvmin", "dvmax", "cqw", "cqh", "cqi", "cqb", "cqmin", "cqmax",
    ]
    .iter()
    .any(|unit| {
        value
            .strip_suffix(unit)
            .is_some_and(|number| number.trim().parse::<f64>() == Ok(0.0))
    })
}

fn directly_hidden(tag: &Tag<'_>) -> bool {
    if tag.attribute("hidden").is_some()
        || tag.attribute("aria-hidden").is_some_and(|attr| {
            decode_entities_once(attr.value)
                .trim()
                .eq_ignore_ascii_case("true")
        })
        || ["width", "height"].iter().any(|name| {
            tag.attribute(name)
                .is_some_and(|attr| zero_dimension(&decode_entities_once(attr.value)))
        })
    {
        return true;
    }
    tag.attribute("style").is_some_and(|attr| {
        let style = decode_entities_once(attr.value).to_ascii_lowercase();
        style
            .split(';')
            .filter_map(|declaration| declaration.split_once(':'))
            .any(|(name, value)| {
                let value = value.trim().trim_end_matches("!important").trim();
                match name.trim() {
                    "display" => value == "none",
                    "visibility" => matches!(value, "hidden" | "collapse"),
                    "width" | "height" | "max-width" | "max-height" => zero_dimension(value),
                    _ => false,
                }
            })
    })
}

pub(crate) fn enhance_html(html: impl Into<String>) -> String {
    let html = html.into();
    if !html
        .as_bytes()
        .windows(7)
        .any(|part| part.eq_ignore_ascii_case(b"<iframe"))
    {
        return html;
    }
    let mut insertions = Vec::new();
    for tag in start_tags(&html) {
        if !tag.name.eq_ignore_ascii_case("iframe")
            || tag.attribute("loading").is_some()
            || tag.attribute("srcdoc").is_some()
            || directly_hidden(&tag)
        {
            continue;
        }
        let Some(src) = tag.attribute("src").map(|attr| attr.value.trim()) else {
            continue;
        };
        // Classify the browser-decoded attribute once, preserving its source bytes.
        let decoded_src = decode_entities_once(src);
        let src = decoded_src.trim();
        // Inline documents and placeholder/communication frames have no remote
        // document to defer. Preserve their existing initialization behavior.
        if src.is_empty()
            || src == "#"
            || ["about:", "data:", "javascript:"]
                .iter()
                .any(|prefix| src.to_ascii_lowercase().starts_with(prefix))
        {
            continue;
        }
        insertions.push(tag.insertion_point(&html));
    }
    if insertions.is_empty() {
        return html;
    }
    // Assemble once; inserting into the original String repeatedly would move
    // the same suffix once per eligible frame.
    const ATTRIBUTE: &str = " loading=\"lazy\"";
    let mut result = String::with_capacity(html.len() + insertions.len() * ATTRIBUTE.len());
    let mut previous = 0;
    for position in insertions {
        result.push_str(&html[previous..position]);
        result.push_str(ATTRIBUTE);
        previous = position;
    }
    result.push_str(&html[previous..]);
    result
}

#[cfg(test)]
#[path = "iframe_loading/tests.rs"]
mod tests;
