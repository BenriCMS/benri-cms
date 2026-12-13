//! Byte-preserving start-tag inspection for small rendering enhancements.
//! This is not an HTML sanitizer. Authored markup is never reserialized.

use std::ops::Range;

#[derive(Debug)]
pub(crate) struct Attribute<'a> {
    pub name: &'a str,
    pub value: &'a str,
    /// Includes the attribute name, equals sign and quotes, when present.
    pub range: Range<usize>,
}

#[derive(Debug)]
pub(crate) struct Tag<'a> {
    pub name: &'a str,
    pub range: Range<usize>,
    pub attributes: Vec<Attribute<'a>>,
    self_closing: bool,
}

impl<'a> Tag<'a> {
    pub fn attribute(&self, name: &str) -> Option<&Attribute<'a>> {
        self.attributes
            .iter()
            .find(|attr| attr.name.eq_ignore_ascii_case(name))
    }

    /// Offset immediately before the closing `>` (or `/>`).
    pub fn insertion_point(&self, _html: &str) -> usize {
        let end = self.range.end - 1;
        if self.self_closing { end - 1 } else { end }
    }
}

/// Ignores comments and contents of raw-text/RCDATA elements, including iframe
/// fallback markup, so apparent tags inside scripts and quoted text stay intact.
pub(crate) fn start_tags(html: &str) -> Vec<Tag<'_>> {
    let bytes = html.as_bytes();
    let mut tags = Vec::new();
    let mut position = 0;
    while position < bytes.len() {
        let Some(relative) = html[position..].find('<') else {
            break;
        };
        let start = position + relative;
        if html[start..].starts_with("<!--") {
            position = html[start + 4..]
                .find("-->")
                .map(|offset| start + 7 + offset)
                .unwrap_or(bytes.len());
            continue;
        }
        let mut cursor = start + 1;
        if !bytes.get(cursor).is_some_and(u8::is_ascii_alphabetic) {
            position = cursor;
            continue;
        }
        while bytes
            .get(cursor)
            .is_some_and(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b':'))
        {
            cursor += 1;
        }
        let name = &html[start + 1..cursor];
        let mut attributes = Vec::new();
        let mut complete = false;
        let mut self_closing = false;
        while cursor < bytes.len() {
            while bytes.get(cursor).is_some_and(u8::is_ascii_whitespace) {
                cursor += 1;
            }
            if bytes.get(cursor) == Some(&b'>') {
                cursor += 1;
                complete = true;
                break;
            }
            if bytes.get(cursor) == Some(&b'/') && bytes.get(cursor + 1) == Some(&b'>') {
                cursor += 2;
                complete = true;
                self_closing = true;
                break;
            }
            let attr_start = cursor;
            while bytes.get(cursor).is_some_and(|byte| {
                !byte.is_ascii_whitespace() && !matches!(byte, b'=' | b'>' | b'/')
            }) {
                cursor += 1;
            }
            if cursor == attr_start {
                cursor += 1;
                continue;
            }
            let attr_name = &html[attr_start..cursor];
            let name_end = cursor;
            while bytes.get(cursor).is_some_and(u8::is_ascii_whitespace) {
                cursor += 1;
            }
            let mut value = "";
            let mut attr_end = name_end;
            if bytes.get(cursor) == Some(&b'=') {
                cursor += 1;
                while bytes.get(cursor).is_some_and(u8::is_ascii_whitespace) {
                    cursor += 1;
                }
                let quote = bytes
                    .get(cursor)
                    .copied()
                    .filter(|byte| matches!(byte, b'\'' | b'"'));
                if quote.is_some() {
                    cursor += 1;
                }
                let value_start = cursor;
                while bytes.get(cursor).is_some_and(|byte| match quote {
                    Some(quote) => *byte != quote,
                    None => !byte.is_ascii_whitespace() && *byte != b'>',
                }) {
                    cursor += 1;
                }
                value = &html[value_start..cursor];
                if quote.is_some() && cursor < bytes.len() {
                    cursor += 1;
                }
                attr_end = cursor;
            }
            attributes.push(Attribute {
                name: attr_name,
                value,
                range: attr_start..attr_end,
            });
        }
        if !complete {
            break;
        }
        tags.push(Tag {
            name,
            range: start..cursor,
            attributes,
            self_closing,
        });
        position = cursor;
        if [
            "script", "style", "textarea", "title", "iframe", "xmp", "noembed", "noframes",
        ]
        .iter()
        .any(|raw| name.eq_ignore_ascii_case(raw))
        {
            // Search only up to this element's closing tag. Copying and folding
            // the entire remaining fragment for each frame is quadratic.
            let closing_len = name.len() + 2;
            let remainder = &bytes[position..];
            position = remainder
                .windows(closing_len)
                .enumerate()
                .find(|(offset, candidate)| {
                    candidate.starts_with(b"</")
                        && candidate[2..].eq_ignore_ascii_case(name.as_bytes())
                        && remainder.get(offset + closing_len).is_some_and(|byte| {
                            byte.is_ascii_whitespace() || matches!(*byte, b'>' | b'/')
                        })
                })
                .and_then(|(offset, _)| {
                    remainder[offset + closing_len..]
                        .iter()
                        .position(|byte| *byte == b'>')
                        .map(|end| position + offset + closing_len + end + 1)
                })
                .unwrap_or(bytes.len());
        }
        if name.eq_ignore_ascii_case("plaintext") {
            break;
        }
    }
    tags
}

#[cfg(test)]
mod tests {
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
}
