use super::*;
use serde_json::json;

#[test]
fn uses_actual_theme_and_rich_text_fonts_without_catalogue_or_duplicate_imports() {
    let mut fonts = PublicFonts::new();
    let css = fonts.prepare_css(
        ":root{--theme-font-heading:'Outfit',sans-serif;--theme-font-body:'Source Sans 3',sans-serif;}\n@import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&family=Source+Sans+3:ital,wght@0,300;0,400;0,600;1,400&display=swap');",
        ".ql-font-roboto{font-family:Roboto,sans-serif}.ql-font-lato{font-family:Lato,sans-serif}",
        None,
    );
    assert!(!css.contains("@import"));
    let links = fonts
        .render_links("<head></head><body><p class=\"ql-font-lato\">Zażółć gęślą jaźń</p>");
    assert!(links.contains("family=Outfit%3Awght%40300%3B400%3B500%3B600%3B700%3B800"));
    assert!(links.contains("family=Source+Sans+3%3Aital%2Cwght"));
    assert!(links.contains("family=Lato"));
    assert!(!links.contains("Roboto"));
    assert!(!links.contains("text="));
    assert!(links.contains("display=swap"));
    assert!(links.contains("<noscript><link rel=\"stylesheet\""));
    assert!(links.contains("rel=\"preload\" as=\"style\""));
}

#[test]
fn site_font_overrides_theme_and_custom_upload_never_requests_google() {
    let mut fonts = PublicFonts::new();
    fonts.prepare_css(
        ":root{--theme-font-heading:'Outfit',sans-serif;--theme-font-body:'Source Sans 3',sans-serif}",
        ":root{--theme-font-heading:'My Font',sans-serif;--theme-font-body:'My Font',sans-serif}",
        Some(&json!({"source":"upload","family":"My Font","url":"/uploads/my.woff2"})),
    );
    assert!(fonts.render_links("<body>Text</body>").is_empty());
}

#[test]
fn keeps_unrelated_css_imports_and_combines_custom_google_with_inline_fonts() {
    let mut fonts = PublicFonts::new();
    let css = fonts.prepare_css(
        "@import url('https://example.com/theme.css');@import url(https://fonts.googleapis.com/css2?family=Outfit:wght@400;700&display=swap);",
        "--theme-font-body:'Crimson Pro',serif;",
        Some(&json!({"source":"google","family":"Crimson Pro"})),
    );
    assert!(css.contains("https://example.com/theme.css"));
    assert!(!css.contains("fonts.googleapis.com"));
    let links = fonts.render_links("<body><p style='font-family: &quot;Inter&quot;, sans-serif'>Text</p><code class=\"ql-font-source-code\">Code</code></body>");
    assert!(links.contains("Crimson+Pro"));
    assert!(links.contains("Inter"));
    assert!(links.contains("Source+Code+Pro"));
    assert!(!links.contains("Outfit"));
}

#[test]
fn system_font_theme_makes_no_remote_requests() {
    let mut fonts = PublicFonts::new();
    fonts.prepare_css(
        ":root{--theme-font-body:system-ui,sans-serif;--theme-font-heading:system-ui,sans-serif}",
        "", None,
    );
    assert!(fonts.render_links("<body>Text</body>").is_empty());
}

#[test]
fn loads_the_site_monospace_font_only_when_rendered_content_uses_it() {
    for (body, uses_monospace) in [
        ("<p>Read the instructions</p>", false),
        ("<p>Run <code>cms</code></p>", true),
        ("<pre>cms</pre>", true),
        (
            r#"<p style="font-family: var(--theme-font-mono)">cms</p>"#,
            true,
        ),
    ] {
        let mut fonts = PublicFonts::new();
        fonts.prepare_css(
            ":root{--theme-font-mono:'Fira Code',monospace}",
            ":root{--theme-font-mono:'Geist Mono',monospace}",
            None,
        );
        let links = fonts.render_links(&format!("<body>{body}</body>"));
        if uses_monospace {
            assert!(links.contains("family=Geist+Mono"), "{body}: {links}");
            assert!(!links.contains("family=Fira+Code"), "{body}: {links}");
        } else {
            assert!(links.is_empty(), "{body}: {links}");
        }
    }
}

#[test]
fn async_and_noscript_links_request_the_same_deduplicated_families() {
    let mut fonts = PublicFonts::new();
    fonts.prepare_css(":root{--theme-font-heading:Inter,sans-serif}", "", None);
    let links = fonts.render_links(
        r#"<head><style>.unused{font-family:Roboto,sans-serif}</style></head><body>
            <p class="ql-font-inter">Heading font</p>
            <p style="font-family:iNtEr,sans-serif">Repeated family</p>
            <p class="ql-font-lato">Another family</p>
        </body>"#,
    );
    let (async_links, fallback) = links.split_once("<noscript>").unwrap();
    let (_, preload) = async_links.split_once("rel=\"preload\"").unwrap();
    assert!(preload.contains("as=\"style\""));
    assert!(preload.contains("onload=\""));
    assert!(preload.contains("this.rel='stylesheet'"));
    assert!(fallback.contains("rel=\"stylesheet\""));
    let href = |link: &str| {
        link.split_once("href=\"")
            .unwrap()
            .1
            .split_once('"')
            .unwrap()
            .0
            .replace("&amp;", "&")
    };
    let request = href(preload);
    assert_eq!(request, href(fallback));
    let url = url::Url::parse(&request).unwrap();
    let parameters: Vec<_> = url.query_pairs().collect();
    let mut families: Vec<_> = parameters
        .iter()
        .filter(|(name, _)| name == "family")
        .map(|(_, value)| value.split(':').next().unwrap())
        .collect();
    families.sort_unstable();
    assert_eq!(families, ["Inter", "Lato"]);
    assert!(
        parameters
            .iter()
            .any(|(key, value)| key == "display" && value == "swap")
    );
    assert!(!parameters.iter().any(|(key, _)| key == "text"));
}

#[test]
fn direct_theme_font_declarations_survive_import_removal_without_loading_editor_catalogue() {
    let mut fonts = PublicFonts::new();
    let css = fonts.prepare_css(
        "@import url('https://fonts.googleapis.com/css2?family=Lato:wght@400;700&display=swap');:root{--theme-font-body:system-ui,sans-serif}@media(min-width:400px){.special{font-family:Lato,sans-serif}}.ql-font-roboto{font-family:Roboto,sans-serif}.rich-content .ql-font-montserrat,.ql-font-montserrat:hover{font-family:Montserrat,sans-serif}",
        ".ql-font-roboto{font-family:Roboto,sans-serif}.ql-font-montserrat{font-family:Montserrat,sans-serif}",
        None,
    );
    assert!(!css.contains("@import"));
    let links = fonts.render_links("<body><p class=\"special\">Theme text</p></body>");
    assert!(links.contains("family=Lato%3Awght%40400%3B700"));
    assert!(!links.contains("Roboto"));
    assert!(!links.contains("Montserrat"));
}

#[test]
fn unquoted_import_preserves_weight_list_and_css_strings_remain_intact() {
    let mut fonts = PublicFonts::new();
    let original = r#"/* @import url('https://fonts.googleapis.com/css2?family=Unused'); */.example::before{content:"@import url('https://fonts.googleapis.com/css2?family=Unused');"}"#;
    let css = fonts.prepare_css(
        &format!("{original}@import url(https://fonts.googleapis.com/css2?family=Outfit:wght@400;700&display=swap);"),
        "--theme-font-body:'Outfit',sans-serif;", None,
    );
    assert_eq!(
        css,
        format!("{original}--theme-font-body:'Outfit',sans-serif;")
    );
    let links = fonts.render_links("<body>Text</body>");
    // The narrow import must not replace the registered theme variants.
    assert!(links.contains("Outfit%3Awght%40300%3B400%3B500%3B600%3B700%3B800"));
    assert!(!links.contains("Unused"));
}

#[test]
fn font_shorthand_in_theme_and_body_keeps_used_families() {
    let mut fonts = PublicFonts::new();
    fonts.prepare_css(
        "@import url('https://fonts.googleapis.com/css2?family=Lato:wght@400;700&display=swap');.special{font:italic small-caps 700 16px / 1.4 Lato,sans-serif}.ql-font-roboto{font:16px Roboto,sans-serif}",
        "", None,
    );
    let links = fonts.render_links(r#"<body><p class="special">Theme</p><p style="font:oblique 10deg 600 calc(1rem + 2px)/1.2 'Open Sans',sans-serif">Text</p><p style="font:75% 16px 'Fira Code',monospace">Code</p><p style="font:var(--weight) 1rem 'Source Code Pro',monospace">Code</p><p style="font-family:Inter,sans-serif">Family</p></body>"#);
    for family in ["Lato", "Open+Sans", "Fira+Code", "Source+Code+Pro", "Inter"] {
        assert!(
            links.contains(&format!("family={family}")),
            "Missing {family}: {links}"
        );
    }
    assert!(!links.contains("family=Roboto"));
}

#[test]
fn component_font_scan_handles_long_colon_sequences_without_losing_properties() {
    let html = format!(
        r#"<body>{}<p style="--faq-heading-font:'Montserrat',sans-serif;--card-title-font-family:'Inter',sans-serif">Text</p></body>"#,
        ":".repeat(100_000)
    );
    let values = component_font_values(&html).collect::<Vec<_>>();
    assert_eq!(values, ["'Montserrat',sans-serif", "'Inter',sans-serif\""]);
    let links = PublicFonts::new().render_links(&html);
    assert!(links.contains("family=Montserrat"));
    assert!(links.contains("family=Inter"));
}

#[test]
fn imported_variants_merge_with_registered_regular_and_italic_styles() {
    let mut fonts = PublicFonts::new();
    fonts.prepare_css(
        "@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300&display=swap');",
        "--theme-font-body:Inter,sans-serif;",
        None,
    );
    assert_eq!(fonts.available["Inter"], "Inter:wght@300;400;600;700");
    assert!(fonts.register_family("Inter:ital,wght@1,400;1,700"));
    assert_eq!(
        fonts.available["Inter"],
        "Inter:ital,wght@0,300;0,400;0,600;0,700;1,400;1,700"
    );
    let links = fonts.render_links("<body>Regular and italic</body>");
    assert!(links.contains(
        "family=Inter%3Aital%2Cwght%400%2C300%3B0%2C400%3B0%2C600%3B0%2C700%3B1%2C400%3B1%2C700"
    ));
}

#[test]
fn overlapping_font_ranges_merge_without_duplicate_or_overlapping_tuples() {
    let mut fonts = PublicFonts::default();
    assert!(fonts.register_family("Variable:wght@300..500"));
    assert!(fonts.register_family("Variable:wght@400..700;900"));
    assert!(fonts.register_family("Variable:wght@400;700"));
    assert_eq!(fonts.available["Variable"], "Variable:wght@300..700;900");
    assert!(fonts.register_family("Variable:ital,wght@1,400..700"));
    assert_eq!(
        fonts.available["Variable"],
        "Variable:ital,wght@0,300..700;0,900;1,400..700"
    );
}

#[test]
fn incompatible_axes_keep_original_import_and_registered_variants() {
    let mut fonts = PublicFonts::new();
    let import = "@import url('https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14,300&display=swap');";
    let css = fonts.prepare_css(import, "", None);
    assert!(css.contains(import));
    assert_eq!(fonts.available["Inter"], "Inter:wght@400;600;700");
}
