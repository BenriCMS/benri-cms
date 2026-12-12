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

    fn register_family(&mut self, spec: &str) -> bool {
        let family = spec.split(':').next().unwrap_or(spec).trim();
        if family.is_empty() {
            return false;
        }
        let name = self
            .available
            .keys()
            .find(|name| name.eq_ignore_ascii_case(family))
            .cloned()
            .unwrap_or_else(|| family.to_string());
        let merged = match self.available.get(&name) {
            Some(existing) => match merge_font_specs(existing, spec) {
                Some(merged) => merged,
                // Preserve an unusual, incompatible import verbatim instead of
                // dropping its styles or constructing an invalid CSS2 request.
                None => return false,
            },
            None => spec.to_string(),
        };
        self.available.insert(name, merged);
        true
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
                if !self.register_family(&value) {
                    return false;
                }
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
        for value in declaration_values(&decoded_body, "font") {
            if let Some(stack) = shorthand_family(value) {
                self.select_stack(stack);
            }
        }
        // Component typography controls also use CSS variables such as
        // --faq-heading-font and --card-title-font-family.
        for stack in component_font_values(&decoded_body) {
            self.select_stack(stack);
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
    let families = declarations(css, "font-family");
    let shorthand = declarations(css, "font")
        .filter_map(|(start, value)| shorthand_family(value).map(|family| (start, family)));
    families.chain(shorthand).filter_map(move |(start, value)| {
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

/// Move the property boundary forward at every colon as well as at delimiters.
/// Colons in long prose, scripts or URLs therefore never rescan growing prefixes.
fn component_font_values(css: &str) -> impl Iterator<Item = &str> {
    let mut property_start = 0;
    css.char_indices().filter_map(move |(offset, ch)| {
        if matches!(ch, ';' | '{' | '}' | '"' | '\'' | '>') {
            property_start = offset + ch.len_utf8();
        } else if ch == ':' {
            let property = css[property_start..offset].trim();
            property_start = offset + 1;
            if property.starts_with("--") && property.contains("font") {
                return css[offset + 1..].split([';', '}', '<', '>']).next();
            }
        }
        None
    })
}

/// The family follows the font-size and optional /line-height components.
/// Parenthesized calculations and quoted multi-word families remain intact.
fn shorthand_family(value: &str) -> Option<&str> {
    let mut rest = value;
    while let Some((component, after)) = css_component(rest) {
        let lower = component.to_ascii_lowercase();
        if font_size(&lower) {
            // A percentage may be font-stretch, and var() may hold a weight.
            // An explicit size following either one resolves that ambiguity.
            if (lower.ends_with('%') || lower.starts_with("var("))
                && css_component(after)
                    .is_some_and(|(next, _)| font_size(&next.to_ascii_lowercase()))
            {
                rest = after;
                continue;
            }
            rest = after.trim_start();
            if let Some(line_height) = rest.strip_prefix('/') {
                rest = css_component(line_height)?.1.trim_start();
            }
            return (!rest.is_empty()).then_some(rest);
        }
        if after == rest {
            return None;
        }
        rest = after;
    }
    None
}

fn font_size(value: &str) -> bool {
    matches!(
        value,
        "xx-small"
            | "x-small"
            | "small"
            | "medium"
            | "large"
            | "x-large"
            | "xx-large"
            | "xxx-large"
            | "smaller"
            | "larger"
            | "0"
    ) || ["calc(", "min(", "max(", "clamp(", "var("]
        .iter()
        .any(|prefix| value.starts_with(prefix))
        || [
            "px", "em", "rem", "ex", "rex", "ch", "rch", "cap", "rcap", "ic", "ric", "lh", "rlh",
            "vw", "vh", "vi", "vb", "vmin", "vmax", "svw", "svh", "svi", "svb", "svmin", "svmax",
            "lvw", "lvh", "lvi", "lvb", "lvmin", "lvmax", "dvw", "dvh", "dvi", "dvb", "dvmin",
            "dvmax", "cqw", "cqh", "cqi", "cqb", "cqmin", "cqmax", "cm", "mm", "q", "in", "pt",
            "pc", "%",
        ]
        .iter()
        .any(|unit| {
            value
                .strip_suffix(unit)
                .and_then(|number| number.parse::<f64>().ok())
                .is_some_and(|number| number.is_finite() && number >= 0.0)
        })
}

fn css_component(value: &str) -> Option<(&str, &str)> {
    let value = value.trim_start();
    if value.is_empty() {
        return None;
    }
    let mut quote = None;
    let mut escaped = false;
    let mut parentheses = 0usize;
    for (offset, ch) in value.char_indices() {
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
                '/' if parentheses == 0 => return Some((&value[..offset], &value[offset..])),
                _ if parentheses == 0 && ch.is_whitespace() => {
                    return Some((&value[..offset], &value[offset..]));
                }
                _ => {}
            }
        }
    }
    Some((value, ""))
}

type AxisRange = (f64, f64);

struct FontStyles {
    italic: bool,
    weight: bool,
    positions: BTreeMap<u8, Vec<AxisRange>>,
}

fn font_styles(spec: &str) -> Option<FontStyles> {
    let mut result = FontStyles {
        italic: false,
        weight: false,
        positions: BTreeMap::new(),
    };
    let Some((_, style)) = spec.split_once(':') else {
        result.positions.insert(0, vec![(400.0, 400.0)]);
        return Some(result);
    };
    let (axes, positions) = style.split_once('@')?;
    let axes: Vec<_> = axes.split(',').collect();
    // These are the standard axes used by the catalogue. Unknown axes retain
    // their original import instead of guessing family-specific defaults.
    if axes.is_empty()
        || axes.len() > 2
        || axes.iter().any(|axis| !matches!(*axis, "ital" | "wght"))
    {
        return None;
    }
    result.italic = axes.contains(&"ital");
    result.weight = axes.contains(&"wght");
    if axes.len() != usize::from(result.italic) + usize::from(result.weight) {
        return None;
    }
    for tuple in positions.split(';') {
        let values: Vec<_> = tuple.split(',').collect();
        if values.len() != axes.len() {
            return None;
        }
        let italic = match axes.iter().position(|axis| *axis == "ital") {
            Some(index) => values[index]
                .parse::<u8>()
                .ok()
                .filter(|value| *value <= 1)?,
            None => 0,
        };
        let range = match axes.iter().position(|axis| *axis == "wght") {
            Some(index) => {
                let (low, high) = values[index]
                    .split_once("..")
                    .unwrap_or((values[index], values[index]));
                let low: f64 = low.parse().ok()?;
                let high: f64 = high.parse().ok()?;
                if !low.is_finite() || !high.is_finite() || low > high {
                    return None;
                }
                (low, high)
            }
            None => (400.0, 400.0),
        };
        result.positions.entry(italic).or_default().push(range);
    }
    Some(result)
}

/// Union weights per normal/italic style. CSS2 requires sorted, nonoverlapping
/// ranges, and the omitted standard axes default to normal and weight 400.
fn merge_font_specs(existing: &str, incoming: &str) -> Option<String> {
    if existing == incoming {
        return Some(existing.to_string());
    }
    let mut merged = font_styles(existing)?;
    let added = font_styles(incoming)?;
    merged.italic |= added.italic;
    merged.weight |= added.weight;
    for (italic, weights) in added.positions {
        merged.positions.entry(italic).or_default().extend(weights);
    }
    let name = existing.split(':').next()?;
    if !merged.italic && !merged.weight {
        return Some(name.to_string());
    }
    let mut tuples = Vec::new();
    for (italic, mut weights) in merged.positions {
        weights.sort_by(|a, b| a.0.total_cmp(&b.0).then_with(|| a.1.total_cmp(&b.1)));
        let mut ranges: Vec<AxisRange> = Vec::new();
        for (low, high) in weights {
            if let Some(last) = ranges.last_mut().filter(|last| low <= last.1) {
                last.1 = last.1.max(high);
            } else {
                ranges.push((low, high));
            }
        }
        for (low, high) in ranges {
            let weight = if low == high {
                low.to_string()
            } else {
                format!("{low}..{high}")
            };
            tuples.push(match (merged.italic, merged.weight) {
                (true, true) => format!("{italic},{weight}"),
                (true, false) => italic.to_string(),
                _ => weight,
            });
        }
    }
    let axes = match (merged.italic, merged.weight) {
        (true, true) => "ital,wght",
        (true, false) => "ital",
        _ => "wght",
    };
    Some(format!("{name}:{axes}@{}", tuples.join(";")))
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
}
