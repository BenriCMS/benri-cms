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
