use super::*;

#[test]
fn image_and_font_upload_detection_uses_signatures_and_rejects_truncation() {
    let images: &[(&[u8], &str, &str)] = &[
        (b"\x89PNG\r\n\x1a\n", "png", "image/png"),
        (b"\xff\xd8\xff", "jpg", "image/jpeg"),
        (b"GIF87a", "gif", "image/gif"),
        (b"GIF89a", "gif", "image/gif"),
        (b"RIFF1234WEBP", "webp", "image/webp"),
        (b"<?xml version='1.0'?><svg></svg>", "svg", "image/svg+xml"),
    ];
    for (bytes, extension, mime) in images {
        assert_eq!(detect_image_type(bytes), Some((*extension, *mime)));
        assert_eq!(content_type_for_filename(&format!("upload.{extension}")), Some(*mime));
    }
    for bytes in [&b""[..], &b"RIFF1234WEB"[..], &b"not an image"[..]] {
        assert_eq!(detect_image_type(bytes), None);
    }
    let fonts: &[(&[u8], &str, &str, &str)] = &[
        (b"wOF2", "woff2", "font/woff2", "woff2"),
        (b"wOFF", "woff", "font/woff", "woff"),
        (b"\x00\x01\x00\x00", "ttf", "font/ttf", "truetype"),
        (b"true", "ttf", "font/ttf", "truetype"),
        (b"OTTO", "otf", "font/otf", "opentype"),
    ];
    for (bytes, extension, mime, format) in fonts {
        assert_eq!(detect_font_type(bytes), Some((*extension, *mime, *format)));
        assert_eq!(content_type_for_filename(&format!("upload.{extension}")), Some(*mime));
        assert_eq!(detect_font_type(&bytes[..3]), None);
    }
    assert_eq!(content_type_for_filename("document.html"), None);
    assert_eq!(content_type_for_filename("no-extension"), None);
}

#[test]
fn font_names_accept_human_names_but_reject_css_and_url_injection() {
    for family in ["Inter", "  Source Sans 3  ", "Zażółć", "Font_Name-2"] {
        assert!(valid_font_family(family), "{family}");
    }
    for family in ["", "  ", "Font';color:red", "Font/url", "Font\nName", &"a".repeat(81)] {
        assert!(!valid_font_family(family), "{family}");
    }
    assert_eq!(google_font_url(Some(&json!({"source":"google","family":"Source Sans 3"}))), Some("https://fonts.googleapis.com/css2?family=Source+Sans+3&display=swap".into()));
    for value in [Value::Null, json!({}), json!({"source":"upload","family":"Inter"}), json!({"source":"google","family":3})] {
        assert_eq!(google_font_url(Some(&value)), None);
    }
    assert_eq!(google_font_url(None), None);
}

#[test]
fn appearance_css_filters_untrusted_properties_and_preserves_safe_overrides() {
    let colors = json!({"text_muted":"#123456", "primary":"rgb(1, 2, 3)", "bad-key":"red", "injection":"red;display:none", "object":{}, "blank":""});
    let css = site_appearance_css(Some(&colors), Some("inter"), None);
    assert!(css.contains("--theme-text-muted: #123456;"));
    assert!(css.contains("--theme-primary: rgb(1, 2, 3);"));
    assert!(css.contains("--theme-font-body: 'Inter', system-ui, sans-serif;"));
    for excluded in ["--theme-bad-key", "--theme-injection", "--theme-object", "--theme-blank", "display:none"] {
        assert!(!css.contains(excluded), "{excluded}");
    }
    let merged = merge_color_values(&json!({"text":"black", "primary":"blue"}), Some(&json!({"primary":"red", "text":null})));
    assert_eq!(merged, json!({"text":"black", "primary":"red"}));
    assert_eq!(merge_color_values(&Value::Null, None), json!({}));
}

#[test]
fn appearance_font_stacks_cover_supported_choices_and_uploaded_font_priority() {
    for (choice, family) in [
        ("montserrat", "Montserrat"), ("playfair_display", "Playfair Display"),
        ("figtree", "Figtree"), ("instrument_serif", "Instrument Serif"),
        ("bricolage_grotesque", "Bricolage Grotesque"), ("outfit", "Outfit"),
        ("newsreader", "Newsreader"), ("geist_mono", "Geist Mono"),
        ("zalando_sans", "Zalando Sans"), ("geom", "Geom"),
        ("marcellus", "Marcellus"), ("unbounded", "Unbounded"),
        ("ibm_plex_sans", "IBM Plex Sans"), ("biorhyme", "BioRhyme"),
        ("neuton", "Neuton"), ("libre_franklin", "Libre Franklin"), ("raleway", "Raleway"),
    ] {
        let css = site_appearance_css(None, Some(choice), None);
        assert!(css.contains(&format!("--theme-font-heading: '{family}'")), "{choice}");
    }
    assert!(!site_appearance_css(None, Some("unknown"), None).contains("--theme-font-heading:"));
    let custom = json!({"source":"upload", "family":"Custom", "url":"/uploads/font.woff2", "format":"woff2"});
    let css = site_appearance_css(None, Some("inter"), Some(&custom));
    assert!(css.contains("@font-face{font-family:'Custom';src:url('/uploads/font.woff2') format('woff2')"));
    assert!(css.contains("--theme-font-body: 'Custom', system-ui, sans-serif;"));
    assert!(!css.contains("--theme-font-body: 'Inter'"));
    assert!(!site_appearance_css(None, None, Some(&json!({"source":"upload"}))).contains("@font-face"));
    assert!(font_catalog_import().contains(GOOGLE_FONTS_URL));
}

#[test]
fn robots_parser_normalizes_only_permitted_directives_and_enforces_resource_limits() {
    assert_eq!(parse_robots_rules("\n user-AGENT : Example_Bot-1.0\n allow: /public?q=x\nDISALLOW: /private\n"), Some(vec![("User-agent".into(), "Example_Bot-1.0".into()), ("Allow".into(), "/public?q=x".into()), ("Disallow".into(), "/private".into())]));
    assert_eq!(parse_robots_rules(" \n"), Some(vec![]));
    for value in ["Missing colon", "Allow:", "Allow: relative", "Sitemap: /sitemap.xml", "User-agent: Bad Bot", "Disallow: /bad\tpath", &format!("User-agent: {}", "b".repeat(129)), &format!("Allow: /{}", "p".repeat(2048)), &"x".repeat(8193)] {
        assert!(parse_robots_rules(value).is_none(), "{value}");
    }
    assert!(parse_robots_rules(&"Allow: /\n".repeat(100)).is_some());
    assert!(parse_robots_rules(&"Allow: /\n".repeat(101)).is_none());
}

#[test]
fn page_metadata_validation_rejects_wrong_types_and_accepts_boundary_values() {
    assert!(valid_page_seo(&json!({})));
    assert!(!valid_page_seo(&json!({"seo":null})));
    for (field, maximum) in [("title", 200), ("description", 500), ("social_title", 200), ("social_description", 500)] {
        assert!(valid_page_seo(&json!({"seo":{field:"x".repeat(maximum)}})));
        assert!(!valid_page_seo(&json!({"seo":{field:"x".repeat(maximum + 1)}})));
        assert!(!valid_page_seo(&json!({"seo":{field:42}})));
    }
    for field in ["index", "follow", "include_in_sitemap"] {
        assert!(valid_page_seo(&json!({"seo":{field:false}})));
        assert!(!valid_page_seo(&json!({"seo":{field:"false"}})));
    }
    for frequency in ["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"] {
        assert!(valid_page_seo(&json!({"seo":{"change_frequency":frequency}})));
    }
    for invalid in [json!(-0.1), json!(1.1), json!("0.5"), Value::Null] {
        assert!(!valid_page_seo(&json!({"seo":{"sitemap_priority":invalid}})));
    }
    for boundary in [0.0, 1.0] { assert!(valid_page_seo(&json!({"seo":{"sitemap_priority":boundary}}))); }
    assert!(!valid_page_seo(&json!({"seo":{"change_frequency":"sometimes"}})));
}

#[test]
fn seo_settings_bound_text_fields_and_require_typed_controls() {
    for (field, maximum) in [("site_name", 120), ("default_description", 500), ("locale", 32), ("twitter_site", 64), ("title_template", 160)] {
        let mut settings = seo_defaults();
        settings[field] = json!("x".repeat(maximum));
        assert!(valid_seo_settings(&settings), "{field}");
        settings[field] = json!("x".repeat(maximum + 1));
        assert!(!valid_seo_settings(&settings), "{field}");
    }
    for field in ["default_index", "default_follow", "sitemap_enabled", "revision", "twitter_card", "robots_extra", "site_url"] {
        let mut settings = seo_defaults();
        settings.as_object_mut().unwrap().remove(field);
        assert!(!valid_seo_settings(&settings), "{field}");
    }
    assert!(!valid_seo_settings(&json!([])));
    let mut oversized = seo_defaults(); oversized["extra"] = json!("x".repeat(32768));
    assert!(!valid_seo_settings(&oversized));
}

#[test]
fn consent_settings_numeric_boundaries_and_boolean_controls_are_typed() {
    for (field, minimum, maximum) in [("overlay_opacity", 0, 90), ("max_width", 280, 1000), ("content_padding", 8, 48), ("font_size", 12, 24), ("title_size", 14, 36), ("shadow_strength", 0, 100), ("z_index", 1000, 2147483000), ("border_radius", 0, 32), ("consent_version", 1, u32::MAX as u64), ("revision", 0, u32::MAX as u64), ("expiry_days", 1, 730)] {
        for boundary in [minimum, maximum] {
            let mut settings = cookie_consent_defaults(); settings[field] = json!(boundary);
            assert!(valid_cookie_consent_settings(&settings), "{field}={boundary}");
        }
        for invalid in [json!(maximum + 1), json!(-1), json!("1")] {
            let mut settings = cookie_consent_defaults(); settings[field] = invalid;
            assert!(!valid_cookie_consent_settings(&settings), "{field}");
        }
    }
    for field in ["analytics_enabled", "marketing_enabled", "preferences_enabled", "respect_gpc", "respect_dnt", "allow_close", "inherit_theme", "full_width_mobile"] {
        let mut settings = cookie_consent_defaults(); settings[field] = json!("true");
        assert!(!valid_cookie_consent_settings(&settings), "{field}");
    }
    assert!(!valid_cookie_consent_settings(&Value::Null));
}

#[test]
fn consent_integrations_enforce_uniqueness_provider_contracts_and_limits() {
    let valid = json!({"id":"custom", "label":"Site script", "category":"necessary", "src":"/scripts/site.js", "cleanup_global":"App.state_$", "enabled":false});
    assert!(valid_consent_integrations(&json!([valid])));
    assert!(!valid_consent_integrations(&json!([valid, valid])));
    for (field, invalid) in [("id", json!("bad id")), ("label", json!(" ")), ("category", json!("unknown")), ("provider", json!("unknown")), ("src", json!("http://example.com/a.js")), ("enabled", json!(1)), ("cleanup_global", json!("window.x()")), ("placement", json!("footer")), ("measurement_id", json!("G-ABCD"))] {
        let mut item = valid.clone(); item[field] = invalid;
        assert!(!valid_consent_integrations(&json!([item])), "{field}");
    }
    assert!(!valid_consent_integrations(&json!({})));
    assert!(!valid_consent_integrations(&json!([Value::Null])));
    let items: Vec<_> = (0..51).map(|index| { let mut item = valid.clone(); item["id"] = json!(format!("script-{index}")); item }).collect();
    assert!(valid_consent_integrations(&json!(&items[..50])));
    assert!(!valid_consent_integrations(&json!(items)));
    for valid in ["G-ABCD", "G-12345678901234567890"] { assert!(valid_ga4_measurement_id(valid)); }
    for invalid in ["G-ABC", "G-123456789012345678901", "G-abcd", "UA-ABCD", "G-ABC_"] { assert!(!valid_ga4_measurement_id(invalid)); }
}

#[test]
fn palette_values_must_be_single_colors_without_html_boundaries() {
    for value in ["#fff", "#ffffff80", "red", "rebeccapurple", "rgb(10 20 30 / .5)", "hsl(240, 100%, 50%)", "color(display-p3 1 0 0)", "currentColor"] {
        assert!(is_safe_css_color(value), "{value}");
    }
    for value in ["", "not-a-color", "url(https://example.test/a)", "red blue", "red;display:none", "red/*</StYlE><img src=x onerror=alert(1)>*/", "</style><script>alert(1)</script>", "rgb(1,2)"] {
        assert!(!is_safe_css_color(value), "{value}");
        assert!(!site_appearance_css(Some(&json!({"primary":value})), None, None).contains("--theme-primary:"));
    }
}
