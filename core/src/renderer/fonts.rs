//! Public pages request their selected fonts, rather than the editor's catalogue.
//! Font files stay at Google's Unicode-aware endpoint (including Polish glyphs).
use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

#[derive(Default)]
pub(super) struct PublicFonts {
    available: BTreeMap<String, String>,
    selected: BTreeSet<String>,
    uploaded_family: Option<String>,
    mono_stack: Option<String>,
}

impl PublicFonts {
    pub fn new() -> Self {
        let mut fonts = Self::default();
        fonts.register_url(crate::api::GOOGLE_FONTS_URL);
        // These theme/site choices are not part of the rich-text catalogue.
        for spec in [
            "Outfit:wght@300;400;500;600;700;800",
            "Raleway:wght@400;600;700",
        ] {
            fonts.register_family(spec);
        }
        fonts
    }

    /// Remove only Google CSS2 imports, recording their existing weights/styles.
    /// Other author-provided imports are left intact.
    pub fn prepare_css(&mut self, css: &str, appearance: &str, custom: Option<&Value>) -> String {
        let mut result = String::with_capacity(css.len() + appearance.len());
        let mut offset = 0;
        while let Some(start) = find_import(css, offset) {
            result.push_str(&css[offset..start]);
            let Some(end) = import_end(css, start) else {
                result.push_str(&css[start..]);
                offset = css.len();
                break;
            };
            let rule = &css[start..end];
            if !import_url(rule).is_some_and(|url| self.register_url(url)) {
                result.push_str(rule);
            }
            offset = end;
        }
        result.push_str(&css[offset..]);
        let theme_css_end = result.len();
        result.push_str(appearance);

        self.uploaded_family = custom
            .filter(|value| value["source"] == "upload")
            .and_then(|value| value["family"].as_str())
            .map(str::to_string);
        if let Some(family) = custom
            .filter(|value| value["source"] == "google")
            .and_then(|value| value["family"].as_str())
        {
            if !self.available.contains_key(family) {
                self.register_family(family);
            }
        }

        // A theme can use imported fonts directly in component selectors,
        // independently of the theme variables. Theme and appearance CSS both
        // contain rich-text catalogue definitions; those require actual use.
        for stack in theme_font_families(&result[..theme_css_end]) {
            self.select_stack(stack);
        }

        // Site appearance follows theme CSS, so the final declaration wins.
        // Do not infer use from .ql-font-* definitions: that is the whole catalogue.
        for variable in ["--theme-font-heading", "--theme-font-body"] {
            if let Some(stack) = declaration_values(&result, variable).last() {
                self.select_stack(stack);
            }
        }
        self.mono_stack = declaration_values(&result, "--theme-font-mono")
            .last()
            .map(str::to_string);
        result
    }

    fn register_family(&mut self, spec: &str) {
        let family = spec.split(':').next().unwrap_or(spec).trim();
        if !family.is_empty() {
            self.available.insert(family.to_string(), spec.to_string());
        }
    }

    fn register_url(&mut self, url: &str) -> bool {
        let Ok(url) = url::Url::parse(url) else {
            return false;
        };
        if url.scheme() != "https"
            || url.host_str() != Some("fonts.googleapis.com")
            || url.path() != "/css2"
        {
            return false;
        }
        for (key, value) in url.query_pairs() {
            if key == "family" {
                self.register_family(&value);
            }
        }
        true
    }

    fn select_stack(&mut self, stack: &str) {
        let decoded = stack.replace("&quot;", "\"").replace("&#39;", "'");
        let family = decoded
            .split(',')
            .next()
            .unwrap_or("")
            .trim()
            .trim_matches(['\'', '"']);
        if self
            .uploaded_family
            .as_deref()
            .is_some_and(|uploaded| uploaded.eq_ignore_ascii_case(family))
        {
            return;
        }
        if let Some(name) = self
            .available
            .keys()
            .find(|name| name.eq_ignore_ascii_case(family))
        {
            self.selected.insert(name.clone());
        }
    }

    /// Inspect rendered content too: dynamic blog content and global site elements
    /// can select a rich-text font absent from the saved page layout.
    pub fn render_links(mut self, html: &str) -> String {
        let body = html.split_once("<body>").map_or(html, |(_, body)| body);
        if body.contains("<code") || body.contains("<pre") || body.contains("var(--theme-font-mono")
        {
            if let Some(stack) = self.mono_stack.take() {
                self.select_stack(&stack);
            }
        }
        let decoded_body = body.replace("&quot;", "\"").replace("&#39;", "'");
        for stack in declaration_values(&decoded_body, "font-family") {
            self.select_stack(stack);
        }
        // Component typography controls also use CSS variables such as
        // --faq-heading-font and --card-title-font-family.
        for (colon, _) in decoded_body.match_indices(':') {
            let property = decoded_body[..colon]
                .rsplit([';', '{', '}', '"', '\'', '>'])
                .next()
                .unwrap_or("")
                .trim();
            if property.starts_with("--") && property.contains("font") {
                self.select_stack(
                    decoded_body[colon + 1..]
                        .split([';', '}', '<', '>'])
                        .next()
                        .unwrap_or(""),
                );
            }
        }
        for after in body.split("ql-font-").skip(1) {
            let slug: String = after
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '-')
                .collect();
            let family = match slug.as_str() {
                "source-code" => "Source Code Pro".to_string(),
                _ => slug.replace('-', " "),
            };
            if let Some(name) = self
                .available
                .keys()
                .find(|name| name.eq_ignore_ascii_case(&family))
                .cloned()
            {
                self.select_stack(&name);
            }
        }
        if self.selected.is_empty() {
            return String::new();
        }
        let mut url = url::Url::parse("https://fonts.googleapis.com/css2").unwrap();
        {
            let mut query = url.query_pairs_mut();
            for family in &self.selected {
                query.append_pair("family", &self.available[family]);
            }
            // No text= subset: authored Polish and dynamically rendered content
            // must keep access to all supported glyphs.
            query.append_pair("display", "swap");
        }
        let url = super::escape_html(url.as_str());
        format!(
            "<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n\
             <link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin>\n\
             <link rel=\"preload\" as=\"style\" href=\"{url}\" onload=\"this.onload=null;this.rel='stylesheet'\">\n\
             <noscript><link rel=\"stylesheet\" href=\"{url}\"></noscript>\n"
        )
    }
}

fn declaration_values<'a>(css: &'a str, property: &'a str) -> impl Iterator<Item = &'a str> {
    declarations(css, property).map(|(_, value)| value)
}

fn declarations<'a>(css: &'a str, property: &'a str) -> impl Iterator<Item = (usize, &'a str)> {
    css.match_indices(property).filter_map(move |(start, _)| {
        // Avoid matching "font-family" inside "--custom-font-family".
        if start > 0 && css.as_bytes()[start - 1].is_ascii_alphanumeric()
            || start > 0 && css.as_bytes()[start - 1] == b'-'
        {
            return None;
        }
        let rest = css[start + property.len()..]
            .trim_start()
            .strip_prefix(':')?
            .trim_start();
        Some((
            start,
            rest.split([';', '}', '<', '>'])
                .next()
                .unwrap_or(rest)
                .trim_end_matches(['\'', '"']),
        ))
    })
}

fn theme_font_families(css: &str) -> impl Iterator<Item = &str> {
    declarations(css, "font-family").filter_map(move |(start, value)| {
        let open = css[..start].rfind('{')?;
        let selectors = css[..open].rsplit(['{', '}', ';']).next()?.trim();
        if selectors
            .split(',')
            .all(|selector| selector.contains(".ql-font-"))
            || selectors.eq_ignore_ascii_case("@font-face")
        {
            return None;
        }
        Some(value)
    })
}

fn find_import(css: &str, from: usize) -> Option<usize> {
    let bytes = css.as_bytes();
    let mut index = from;
    let mut quote = None;
    let mut braces = 0usize;
    while index < bytes.len() {
        if let Some(delimiter) = quote {
            if bytes[index] == b'\\' {
                index += 2;
                continue;
            }
            if bytes[index] == delimiter {
                quote = None;
            }
        } else if bytes[index..].starts_with(b"/*") {
            index += 2;
            while index < bytes.len() && !bytes[index..].starts_with(b"*/") {
                index += 1;
            }
            index += 2;
            continue;
        } else {
            match bytes[index] {
                b'\'' | b'"' => quote = Some(bytes[index]),
                b'{' => braces += 1,
                b'}' => braces = braces.saturating_sub(1),
                b'@' if braces == 0
                    && bytes
                        .get(index..index + 7)
                        .is_some_and(|s| s.eq_ignore_ascii_case(b"@import")) =>
                {
                    return Some(index);
                }
                _ => {}
            }
        }
        index += 1;
    }
    None
}

fn import_end(css: &str, start: usize) -> Option<usize> {
    let mut quote = None;
    let mut escaped = false;
    let mut parentheses = 0usize;
    for (offset, ch) in css[start..].char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        if ch == '\\' {
            escaped = true;
            continue;
        }
        if let Some(delimiter) = quote {
            if ch == delimiter {
                quote = None;
            }
        } else {
            match ch {
                '\'' | '"' => quote = Some(ch),
                '(' => parentheses += 1,
                ')' => parentheses = parentheses.saturating_sub(1),
                ';' if parentheses == 0 => return Some(start + offset + 1),
                _ => {}
            }
        }
    }
    None
}

fn import_url(rule: &str) -> Option<&str> {
    let mut rest = rule.get(7..)?.trim_start();
    let wrapped = rest
        .get(..4)
        .is_some_and(|prefix| prefix.eq_ignore_ascii_case("url("));
    if wrapped {
        rest = rest[4..].trim_start();
    }
    if let Some(delimiter) = rest.chars().next().filter(|ch| matches!(ch, '\'' | '"')) {
        rest = &rest[1..];
        Some(rest.split(delimiter).next()?)
    } else {
        // Semicolons separate font weights inside an unquoted url(...).
        Some(
            rest.split(|c: char| c == ')' || c.is_whitespace() || (!wrapped && c == ';'))
                .next()?,
        )
    }
}

#[cfg(test)]
mod tests {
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
        assert!(links.contains("Outfit%3Awght%40400%3B700"));
        assert!(!links.contains("Unused"));
    }
}
