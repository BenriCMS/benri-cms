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

/// Contain CSS in HTML's style raw-text element, including legacy saved values.
/// HTML entity escaping is not appropriate inside a style element.
pub(crate) fn style_contents(css: &str) -> String {
    css.replace('<', "\\3c ")
}

#[cfg(test)]
#[path = "html_tags/tests.rs"]
mod tests;
