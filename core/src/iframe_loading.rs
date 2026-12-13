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
    fn preserves_many_opted_out_frames_and_enhances_many_eligible_frames_in_order() {
        let mut html = String::new();
        let mut expected = String::new();
        for index in 0..4096 {
            let frame = format!(
                "<iframe src='/widget/{index}' title='Żółć' loading='eager'>fallback</IFRAME>"
            );
            html.push_str(&frame);
        }
        assert_eq!(enhance_html(&html), html);
        html.clear();
        for index in 0..4096 {
            html.push_str(&format!("<iframe src='/widget/{index}'>fallback</IFRAME>"));
            expected.push_str(&format!(
                "<iframe src='/widget/{index}' loading=\"lazy\">fallback</IFRAME>"
            ));
        }
        assert_eq!(enhance_html(&html), expected);
        assert_eq!(enhance_html(&expected), expected);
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
    fn recognizes_zero_css_lengths_without_changing_authored_style() {
        for unit in [
            "pt", "cm", "mm", "q", "in", "pc", "ex", "ch", "cap", "ic", "lh", "rex", "rch", "rcap",
            "ric", "rlh", "vmin", "vmax", "vi", "vb", "svh", "lvw", "dvh", "cqw", "cqmin",
        ] {
            let html = format!("<iframe src='/widget' style='height:0{unit}'></iframe>");
            assert_eq!(enhance_html(&html), html, "{unit}");
            let visible = format!("<iframe src='/widget' style='height:10{unit}'></iframe>");
            assert!(
                enhance_html(&visible).contains("loading=\"lazy\""),
                "{unit}"
            );
        }
        let html = "<iframe src='/widget' style='HEIGHT:0PT !important'></iframe>";
        assert_eq!(enhance_html(html), html);
        let html = "<iframe src='https://example.test/?a=1&amp;b=2'></iframe>";
        assert_eq!(
            enhance_html(html),
            "<iframe src='https://example.test/?a=1&amp;b=2' loading=\"lazy\"></iframe>"
        );
        assert!(
            enhance_html("<iframe src='about&amp;colon;blank'></iframe>")
                .contains("loading=\"lazy\"")
        );
    }

    #[test]
    fn decodes_hidden_attributes_once_without_rewriting_them() {
        for attributes in [
            "style='display&colon;none'",
            "style='display:n&#111;ne'",
            "style='visibility&#58;h&#105;dden'",
            "style='width&colon;&#48;cm'",
            "style='height&#58;0pt&semi;color:red'",
            "width='&#48;'",
            "height='&#x30;'",
            "aria-hidden='&#32;tr&#117;e&#32;'",
        ] {
            let html = format!("<iframe src='/widget' {attributes}></iframe>");
            assert_eq!(enhance_html(&html), html, "{attributes}");
        }
        for attributes in [
            "style='display&colon;block'",
            "width='&#49;00'",
            "height='&#52;00'",
            "aria-hidden='f&#97;lse'",
            "style='display&amp;colon;none'",
            "width='&amp;#48;'",
            "height='&amp;#48;'",
            "aria-hidden='tr&amp;#117;e'",
        ] {
            let html = format!("<iframe src='/widget' {attributes}></iframe>");
            assert_eq!(
                enhance_html(&html),
                format!("<iframe src='/widget' {attributes} loading=\"lazy\"></iframe>"),
                "{attributes}"
            );
        }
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
            "about&#58;blank",
            "&#97;bout:blank",
            "about&colon;blank",
            "&#32;about&#x3a;blank&#32;",
            "data&#58;text/html,test",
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
