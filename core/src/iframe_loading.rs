//! Provider-independent iframe defaults for public block output only.
//! The browser decides which frames are offscreen; no script or network work
//! runs here, and the saved document remains byte-for-byte unchanged.
use crate::html_tags::{Tag, start_tags};

fn zero_dimension(value: &str) -> bool {
    let value = value.trim().trim_end_matches("!important").trim();
    ["", "px", "%", "em", "rem", "vh", "vw"].iter().any(|unit| {
        value
            .strip_suffix(unit)
            .is_some_and(|number| number.trim().parse::<f64>() == Ok(0.0))
    })
}

fn directly_hidden(tag: &Tag<'_>) -> bool {
    if tag.attribute("hidden").is_some()
        || tag
            .attribute("aria-hidden")
            .is_some_and(|attr| attr.value.trim().eq_ignore_ascii_case("true"))
        || ["width", "height"].iter().any(|name| {
            tag.attribute(name)
                .is_some_and(|attr| zero_dimension(attr.value))
        })
    {
        return true;
    }
    tag.attribute("style").is_some_and(|attr| {
        let style = attr.value.to_ascii_lowercase();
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
    let mut html = html.into();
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
    for position in insertions.into_iter().rev() {
        html.insert_str(position, " loading=\"lazy\"");
    }
    html
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defers_multiple_providers_and_relative_embeds_without_rewriting_attributes() {
        let html = "<iframe src='https://fundraiser.example/cat' title='Help &amp; care' sandbox='allow-scripts'></iframe><IFRAME SRC='//video.example/embed/a'></IFRAME><iframe src='/local-widget'></iframe>";
        let result = enhance_html(html);
        assert_eq!(result.matches("loading=\"lazy\"").count(), 3);
        assert!(result.contains("src='https://fundraiser.example/cat' title='Help &amp; care' sandbox='allow-scripts' loading=\"lazy\""));
        assert_eq!(enhance_html(&result), result);
    }

    #[test]
    fn preserves_every_explicit_loading_value_and_self_closing_syntax() {
        for value in ["eager", "lazy", "", "auto"] {
            let html = format!("<iframe src='/widget' LOADING='{value}'></iframe>");
            assert_eq!(enhance_html(&html), html);
        }
        assert_eq!(
            enhance_html("<iframe src='/widget'/>"),
            "<iframe src='/widget' loading=\"lazy\"/>"
        );
    }

    #[test]
    fn ignores_script_strings_comments_and_iframe_fallback_markup() {
        let html = "<!-- <iframe src='/comment'> --><script>let frame='<iframe src=\"/script\">';</script><textarea><iframe src='/text'></textarea><iframe src='/real'>fallback <iframe src='/fake'></iframe>";
        let result = enhance_html(html);
        assert_eq!(result.matches("loading=\"lazy\"").count(), 1);
        assert!(result.contains("<iframe src='/real' loading=\"lazy\">"));
        assert!(result.contains("<iframe src='/fake'>"));
        assert!(result.contains("<iframe src=\"/script\">"));
    }

    #[test]
    fn preserves_directly_hidden_inline_and_placeholder_frames() {
        for attributes in [
            "hidden",
            "aria-hidden='true'",
            "width='0'",
            "height='0px'",
            "style='display: NONE !important'",
            "style='visibility: hidden'",
            "style='width: 0px'",
            "style='height: 0%'",
            "srcdoc='<p>Inline</p>'",
        ] {
            let html = format!("<iframe src='/widget' {attributes}></iframe>");
            assert_eq!(enhance_html(&html), html, "{attributes}");
        }
        for src in [
            "",
            "#",
            "about:blank",
            "data:text/html,test",
            "javascript:void(0)",
        ] {
            let html = format!("<iframe src='{src}'></iframe>");
            assert_eq!(enhance_html(&html), html);
        }
        assert_eq!(enhance_html("<iframe></iframe>"), "<iframe></iframe>");
        assert_eq!(
            enhance_html("<iframe srcdoc='<p>Inline</p>'></iframe>"),
            "<iframe srcdoc='<p>Inline</p>'></iframe>"
        );
        assert!(
            enhance_html("<iframe width='100%' height='400' src='/widget'></iframe>")
                .contains("loading=\"lazy\"")
        );
    }
}
