use super::*;
use serde_json::json;

#[test]
fn canonicalizes_only_expected_public_provider_widgets() {
    assert_eq!(
        campaign_url("https://pomagam.pl//97rbpy/widget/large"),
        Some("https://pomagam.pl/97rbpy".into())
    );
    for src in [
        "http://pomagam.pl/a/widget/large",
        "https://pomagam.pl.evil.test/a/widget/large",
        "https://user@pomagam.pl/a/widget/large",
        "https://pomagam.pl:8443/a/widget/large",
        "https://pomagam.pl/%2e%2e/widget/large",
        "https://pomagam.pl/a/widget/large?url=http://localhost",
        "https://localhost/a/widget/large",
    ] {
        assert!(campaign_url(src).is_none(), "{src}");
    }
}

#[test]
fn preserves_authored_titles_and_unknown_embeds_and_raw_html_bytes() {
    let html = "<script>let a='<iframe src=\"https://pomagam.pl/a/widget/large\">';</script><!-- <iframe> --><iframe title='My fundraiser' loading='eager' src='https://pomagam.pl/a/widget/large'></iframe><iframe src='https://example.org'></iframe><iframe src='https://pomagam.pl/a/widget/large' srcdoc='Custom content'></iframe>";
    assert_eq!(render_html(html), html);
    let html = "<IFRAME src='https://pomagam.pl/a/widget/large' title='  '></IFRAME>";
    let titles = HashMap::from([(
        "https://pomagam.pl/a".into(),
        "Pomoc dla kotów & psów".into(),
    )]);
    let result = rewrite(html, &titles, false);
    assert!(result.contains("title=\"Pomoc dla kotów &amp; psów\""));
    assert!(result.contains("loading=\"lazy\""));
}

#[test]
fn existing_iframe_titles_are_decoded_once_and_blank_titles_stay_missing() {
    for value in ["&amp;nbsp;", "&amp;#32;", "&amp;amp;oacute;"] {
        let html = format!("<iframe title='{value}' loading='eager' src='https://pomagam.pl/cats/widget/large'></iframe>");
        let tags = start_tags(&html);
        assert!(!missing_title(&tags[0]), "Authored title overwritten: {value}");
        assert_eq!(render_html(&html), html);
        assert_eq!(rewrite(&html, &HashMap::from([("https://pomagam.pl/cats".into(), "Replacement".into())]), false), html);
    }
    for value in ["", "  ", "&nbsp;", "&#32;", "&#x20;"] {
        let html = format!("<iframe title='{value}'></iframe>");
        assert!(missing_title(&start_tags(&html)[0]), "Expected blank: {value}");
    }
    // Metadata is a separate input boundary and still resolves nested references.
    assert_eq!(metadata_title("<meta property='og:title' content='&amp;oacute;'>"), Some("ó".into()));
}

#[test]
fn retained_title_preserves_the_saved_attribute_text_after_one_decode() {
    let source = "<iframe src='https://pomagam.pl/cats/widget/large' loading='eager'></iframe>";
    let previous = resolved_page("cats", source, "&nbsp;");
    let mut payload = json!({"root":{"id":"cats","plugin":"raw-html","data":{"html":source}}});
    retain_previous_titles(&mut payload, &previous, false);
    assert_eq!(payload, previous);
    let html = payload["root"]["data"]["html"].as_str().unwrap();
    assert!(html.contains("&amp;nbsp;"));
    assert_eq!(render_html(html), html);
}

#[test]
fn reads_escaped_provider_metadata_and_title_fallback() {
    assert_eq!(
        metadata_title(
            "<html><title>Fallback</title><meta content='Pomoc &amp; opieka &#322;ódź' property='og:title'></html>"
        ),
        Some("Pomoc & opieka łódź".into())
    );
    assert_eq!(
        metadata_title("<title>Pomóż kotom</title>"),
        Some("Pomóż kotom".into())
    );
    assert_eq!(
        metadata_title("<meta property='og:title' content=''><title>Fallback</title>"),
        Some("Fallback".into())
    );
    assert_eq!(
        metadata_title("<meta property='og:title' content=''>"),
        None
    );
}

#[test]
fn decodes_full_named_entities_nested_escaping_and_escapes_final_attributes() {
    assert_eq!(
        decode_entities(
            "&oacute; &Oacute; &rsquo; &CounterClockwiseContourIntegral; &NotEqualTilde;"
        ),
        "ó Ó ’ ∳ ≂\u{338}"
    );
    assert_eq!(decode_entities("&amp;oacute; &amp;amp;rsquo;"), "ó ’");
    assert_eq!(
        decode_entities("a&notanentity; &copy=1 &ampx"),
        "a&notanentity; &copy=1 &ampx"
    );
    let title = metadata_title("<meta property='og:title' content='Pom&amp;oacute;ż &amp;lt;kotu&amp;gt; &amp;quot;dziś&amp;quot;'>").unwrap();
    assert_eq!(title, "Pomóż <kotu> \"dziś\"");
    let result = rewrite(
        "<iframe src=https://pomagam.pl/cats/widget/large/></iframe/>",
        &HashMap::from([("https://pomagam.pl/cats".into(), title)]),
        false,
    );
    assert!(result.contains("src=https://pomagam.pl/cats/widget/large/ title=\"Pomóż &lt;kotu&gt; &quot;dziś&quot;\""));
    // A semicolon distant from every ampersand must not cause suffix scans.
    let hostile = format!("{};", "&".repeat(32_000));
    assert_eq!(decode_entities(&hostile), hostile);
}

fn resolved_page(id: &str, source: &str, title: &str) -> Value {
    let mut layout = json!({"root":{"id":id,"plugin":"raw-html","data":{"html":source}}});
    apply_titles(
        &mut layout,
        &HashMap::from([("https://pomagam.pl/cats".into(), title.into())]),
        true,
    );
    layout
}

#[test]
fn render_fallback_is_idempotent_and_preserves_explicit_loading() {
    let html = concat!(
        "<p>Zażółć gęślą</p>",
        "<iframe src='https://pomagam.pl/cats/widget/large' TITLE=' ' LOADING='eager'></iframe>",
        "<iframe src='https://example.org' title=''></iframe>",
        "<iframe src='https://pomagam.pl/dogs/widget/large' title='My campaign'></iframe>",
    );
    let expected = concat!(
        "<p>Zażółć gęślą</p>",
        "<iframe src='https://pomagam.pl/cats/widget/large' title=\"Pomagam.pl — zbiórka pieniędzy\" LOADING='eager'></iframe>",
        "<iframe src='https://example.org' title=''></iframe>",
        "<iframe src='https://pomagam.pl/dogs/widget/large' title='My campaign' loading=\"lazy\"></iframe>",
    );
    let rendered = render_html(html);
    assert_eq!(rendered, expected);
    assert_eq!(render_html(&rendered), rendered);
}

#[test]
fn stale_payload_does_not_inherit_from_duplicate_saved_block_ids() {
    let source = "<iframe src='https://pomagam.pl/cats/widget/large'></iframe>";
    let first = resolved_page("repeated", source, "First campaign title");
    let second = resolved_page("repeated", source, "Second campaign title");
    let unique = resolved_page("unique", source, "Unambiguous title");
    let previous = json!({"children": [&first["root"], &second["root"], &unique["root"]]});
    let mut payload = json!({"children": [
        {"id":"repeated", "plugin":"raw-html", "data":{"html":source}},
        {"id":"unique", "plugin":"raw-html", "data":{"html":source}}
    ]});

    retain_previous_titles(&mut payload, &previous, false);

    assert_eq!(payload["children"][0]["data"]["html"], source);
    assert_eq!(payload["children"][1], unique["root"]);
}

#[tokio::test]
async fn stale_editor_keeps_previous_auto_title_without_provider_request() {
    let source = "<iframe src='https://pomagam.pl/cats/widget/large' width='100%'></iframe>";
    let previous = resolved_page("block-cats", source, "Pomóż kotom");
    assert!(
        previous["root"]["data"]["html"]
            .as_str()
            .unwrap()
            .contains(TITLE_ORIGIN)
    );
    let mut payload =
        json!({"root":{"id":"block-cats","plugin":"raw-html","data":{"html":source}}});
    enrich_layout(&mut payload, Some(&previous), true).await;
    assert_eq!(payload, previous);
    // A failed resolution must also keep the previously retained title.
    apply_titles(&mut payload, &HashMap::new(), true);
    assert_eq!(payload, previous);
}

#[test]
fn title_reuse_requires_same_block_embed_and_verified_generated_origin() {
    let source = "<iframe src='https://pomagam.pl/cats/widget/large' width='100%'></iframe>";
    let previous = resolved_page("block-cats", source, "Pomóż kotom");
    for (id, changed) in [
        ("different-block", source.to_string()),
        ("block-cats", source.replace("/cats/", "/dogs/")),
        ("block-cats", source.replace("width='100%'", "width='80%'")),
    ] {
        let mut payload = json!({"root":{"id":id,"plugin":"raw-html","data":{"html":changed}}});
        retain_previous_titles(&mut payload, &previous, true);
        assert!(
            !payload["root"]["data"]["html"]
                .as_str()
                .unwrap()
                .contains("title=")
        );
    }
    let authored = json!({"root":{"id":"block-cats","plugin":"raw-html","data":{"html":source.replace("<iframe ", "<iframe title='Authored title' loading='eager' ")}}});
    let mut payload =
        json!({"root":{"id":"block-cats","plugin":"raw-html","data":{"html":source}}});
    retain_previous_titles(&mut payload, &authored, true);
    assert!(
        payload["root"]["data"]["html"]
            .as_str()
            .unwrap()
            .contains("title=\"Authored title\"")
    );
    assert!(
        payload["root"]["data"]["html"]
            .as_str()
            .unwrap()
            .contains("data-cms-fundraiser-title=\"legacy:")
    );
    let mut payload =
        json!({"root":{"id":"block-cats","plugin":"raw-html","data":{"html":source}}});
    let mut changed_previous = previous.clone();
    changed_previous["root"]["data"]["html"] = Value::String(
        previous["root"]["data"]["html"]
            .as_str()
            .unwrap()
            .replace("Pomóż kotom", "Author changed title"),
    );
    retain_previous_titles(&mut payload, &changed_previous, true);
    assert!(
        !payload["root"]["data"]["html"]
            .as_str()
            .unwrap()
            .contains("title=")
    );
    let mut payload = authored.clone();
    retain_previous_titles(&mut payload, &previous, true);
    assert_eq!(payload, authored);
}

#[tokio::test]
async fn legacy_saved_title_survives_stale_untitled_editor_without_origin_marker() {
    // This is the previous implementation's saved output: a resolved title
    // with no provenance attribute, and unchanged iframe source/config.
    let source = "<iframe src='https://pomagam.pl/cats/widget/large' width='100%'></iframe>";
    let saved = source.replace(
        "<iframe ",
        "<iframe title='Leczenie Mruczka' loading='lazy' ",
    );
    let previous =
        json!({"root":{"id":"same-block","plugin":"raw-html","data":{"html":saved}}});
    let mut payload =
        json!({"root":{"id":"same-block","plugin":"raw-html","data":{"html":source}}});
    enrich_layout(&mut payload, Some(&previous), true).await;
    let html = payload["root"]["data"]["html"].as_str().unwrap();
    assert!(html.contains("title=\"Leczenie Mruczka\""));
    assert!(html.contains("data-cms-fundraiser-title=\"legacy:"));
    apply_titles(&mut payload, &HashMap::new(), true);
    assert!(
        payload["root"]["data"]["html"]
            .as_str()
            .unwrap()
            .contains("Leczenie Mruczka")
    );
}

#[tokio::test]
async fn editor_save_never_inspects_fetches_or_changes_protected_site_elements() {
    let source = "<iframe src='https://pomagam.pl/cats/widget/large'></iframe>";
    let protected = json!({"id":"protected","plugin":"raw-html","data":{"html":source}});
    let mut layout = json!({"root":{"id":"body","plugin":"text-block","data":{"html":source}},"localization":{"site_elements":{"navigation":protected.clone()}}});
    let original = layout.clone();
    let mut inspected = Vec::new();
    raw_html_blocks(&layout, &mut inspected, false);
    assert!(inspected.is_empty());
    enrich_layout(&mut layout, Some(&original), false).await;
    assert_eq!(layout, original);
    let titles = HashMap::from([("https://pomagam.pl/cats".into(), "Pomoc kotom".into())]);
    apply_titles(&mut layout, &titles, false);
    assert_eq!(layout, original);
    apply_titles(&mut layout, &titles, true);
    assert!(
        layout["localization"]["site_elements"]["navigation"]["data"]["html"]
            .as_str()
            .unwrap()
            .contains("title=\"Pomoc kotom\"")
    );
}

#[test]
fn only_enriches_raw_blocks_and_does_not_save_placeholder_titles() {
    let source = "<iframe src='https://pomagam.pl/a/widget/large'></iframe>";
    let mut layout = json!({"root":{"children":[{"plugin":"raw-html","data":{"html":source}},{"plugin":"text-block","data":{"html":source}}]}});
    apply_titles(&mut layout, &HashMap::new(), true);
    assert!(
        !layout["root"]["children"][0]["data"]["html"]
            .as_str()
            .unwrap()
            .contains("title=")
    );
    assert_eq!(layout["root"]["children"][1]["data"]["html"], source);
    apply_titles(
        &mut layout,
        &HashMap::from([("https://pomagam.pl/a".into(), "Leczenie Mruczka".into())]),
        true,
    );
    assert!(
        layout["root"]["children"][0]["data"]["html"]
            .as_str()
            .unwrap()
            .contains("Leczenie Mruczka")
    );
    assert!(render_html(source).contains("title=\"Pomagam.pl — zbiórka pieniędzy\""));
}

#[tokio::test]
async fn save_keeps_named_and_unknown_embeds_without_network_lookup() {
    let source = "<iframe src='https://pomagam.pl/cats/widget/large' title='Leczenie kota' loading='eager'></iframe><iframe src='https://example.org'></iframe>";
    let mut layout = json!({"plugin":"raw-html","data":{"html":source}});
    enrich_layout(&mut layout, None, true).await;
    assert_eq!(layout["data"]["html"], source);
}

#[test]
fn rejects_private_special_and_ipv4_mapped_private_addresses() {
    for ip in [
        "127.0.0.1",
        "10.0.0.1",
        "169.254.169.254",
        "100.64.0.1",
        "0.1.1.1",
        "192.0.0.1",
        "198.18.0.1",
        "224.0.0.1",
        "::1",
        "fe80::1",
        "fc00::1",
        "2001:db8::1",
        "::ffff:127.0.0.1",
    ] {
        assert!(!public_address(ip.parse().unwrap()), "{ip}");
    }
    for ip in ["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"] {
        assert!(public_address(ip.parse().unwrap()));
    }
}
