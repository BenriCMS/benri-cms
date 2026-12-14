use super::*;

#[test]
fn retains_byte_ranges_for_utf8_and_ignores_unterminated_markup() {
    let start = "<img alt='Żółw > kot' src='/uploads/kot.png'>";
    for tail in ["<!-- <img src='ignored'>", "<img alt='niedokończony >"] {
        let html = format!("Zażółć {start}{tail}");
        let tags = start_tags(&html);
        assert_eq!(tags.len(), 1, "{tail}");
        assert_eq!(&html[tags[0].range.clone()], start);
        let alt = tags[0].attribute("ALT").unwrap();
        assert_eq!(alt.value, "Żółw > kot");
        assert_eq!(&html[alt.range.clone()], "alt='Żółw > kot'");
        assert_eq!(
            &html[tags[0].insertion_point(&html)..tags[0].range.end],
            ">"
        );
    }
}

#[test]
fn skips_raw_text_comments_and_preserves_quoted_delimiters() {
    let html = "<!-- <img src='wrong'> --><script>var x='<img src=wrong>';</script><textarea><img></textarea><IMG SRC='/real.png' title='a > b'><iframe src='https://example.org'>fallback<img></iframe>";
    let tags = start_tags(html);
    let images = tags
        .iter()
        .filter(|tag| tag.name.eq_ignore_ascii_case("img"))
        .collect::<Vec<_>>();
    assert_eq!(images.len(), 1);
    assert_eq!(images[0].attribute("src").unwrap().value, "/real.png");
    assert_eq!(images[0].attribute("title").unwrap().value, "a > b");
    assert_eq!(
        &html[images[0].range.clone()],
        "<IMG SRC='/real.png' title='a > b'>"
    );
}

#[test]
fn successive_raw_text_elements_keep_case_insensitive_closing_boundaries() {
    let mut html = String::new();
    for raw in [
        "script", "style", "textarea", "title", "iframe", "xmp", "noembed", "noframes",
    ] {
        html.push_str(&format!(
            "<{raw}>Żółć </{raw}x><img src='/ignored'>根</{}/><img src='/real'>",
            raw.to_ascii_uppercase(),
        ));
    }
    let tags = start_tags(&html);
    assert_eq!(tags.len(), 16);
    let images = tags
        .iter()
        .filter(|tag| tag.name == "img")
        .collect::<Vec<_>>();
    assert_eq!(images.len(), 8);
    assert!(
        images
            .iter()
            .all(|tag| tag.attribute("src").unwrap().value == "/real")
    );
    for tail in ["", "</IFRAME", "</iframex>", "</iframe "] {
        let html = format!("<iframe>Żółć<img src='/ignored'>{tail}");
        assert_eq!(start_tags(&html).len(), 1);
    }
}

#[test]
fn supports_boolean_unquoted_and_self_closing_attributes() {
    let html = "<img hidden src=/image.png width=200 /><iframe title=\"\" src='https://example.org'></iframe>";
    let tags = start_tags(html);
    assert_eq!(tags[0].attribute("src").unwrap().value, "/image.png");
    assert_eq!(
        &html[tags[0].attribute("hidden").unwrap().range.clone()],
        "hidden"
    );
    assert_eq!(
        &html[tags[0].attribute("width").unwrap().range.clone()],
        "width=200"
    );
    assert_eq!(
        &html[tags[0].insertion_point(html)..tags[0].range.end],
        "/>"
    );
    assert_eq!(tags[1].attribute("title").unwrap().value, "");
}

#[test]
fn slash_closes_raw_text_and_unquoted_attribute_slash_is_preserved() {
    let html =
        "<style>.x{color:red}</style/><img src=/uploads/a.png/><img src='/uploads/b.png'/>";
    let tags = start_tags(html);
    assert_eq!(tags.len(), 3);
    assert_eq!(tags[1].attribute("src").unwrap().value, "/uploads/a.png/");
    assert_eq!(&html[tags[1].insertion_point(html)..tags[1].range.end], ">");
    assert_eq!(
        &html[tags[2].insertion_point(html)..tags[2].range.end],
        "/>"
    );
    for raw in ["script", "textarea", "title", "iframe"] {
        let html = format!("<{raw}>ignored</{raw}/><img src='/real.png'>");
        assert!(start_tags(&html).iter().any(|tag| tag.name == "img"));
    }
}
