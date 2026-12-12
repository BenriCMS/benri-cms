//! Accessible copied fundraising embeds, enriched when a page is saved.
//! No network work occurs during rendering. Only Pomagam.pl campaign pages can
//! be requested; iframe URLs themselves are never fetched.

use crate::html_tags::{Tag, start_tags};
use cms_plugin_utils::escape_html;
use futures::{StreamExt, stream};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    net::{IpAddr, SocketAddr},
    time::Duration,
};

const MAX_CAMPAIGNS: usize = 8;
const MAX_RESPONSE_BYTES: usize = 512 * 1024;
const SAVE_BUDGET: Duration = Duration::from_secs(4);

/// A strict provider adapter. Rebuild a canonical campaign URL rather than
/// trusting any host, port, credentials, query or redirect from copied HTML.
fn campaign_url(src: &str) -> Option<String> {
    let url = url::Url::parse(src).ok()?;
    if url.scheme() != "https"
        || url.host_str()? != "pomagam.pl"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
        || url.fragment().is_some()
        || url.query().is_some()
    {
        return None;
    }
    // Provider snippets have historically included a doubled slash before slug.
    let parts = url
        .path()
        .split('/')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>();
    if parts.len() != 3 || parts[1] != "widget" || !matches!(parts[2], "large" | "small") {
        return None;
    }
    let slug = parts[0];
    if slug.len() > 80
        || slug.is_empty()
        || !slug
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
    {
        return None;
    }
    Some(format!("https://pomagam.pl/{slug}"))
}

fn missing_title(tag: &Tag<'_>) -> bool {
    tag.attribute("title")
        .is_none_or(|attr| decode_entities(attr.value).trim().is_empty())
}

/// Retain all original bytes except a missing/blank title and absent loading
/// attribute on a recognised fundraising iframe. Unknown embeds are untouched.
pub(crate) fn render_html(html: &str) -> String {
    rewrite(html, &HashMap::new(), true)
}

fn rewrite(html: &str, titles: &HashMap<String, String>, rendering: bool) -> String {
    let mut edits = Vec::new();
    for tag in start_tags(html)
        .into_iter()
        .filter(|tag| tag.name.eq_ignore_ascii_case("iframe"))
    {
        let Some(url) = tag
            .attribute("src")
            .and_then(|attr| campaign_url(&decode_entities(attr.value)))
        else {
            continue;
        };
        let mut additions = String::new();
        if missing_title(&tag) {
            // This identifies the provider, not an invented fundraiser title.
            // It is a render-only fallback, so a later save can resolve the real title.
            let title = titles
                .get(&url)
                .map(String::as_str)
                .or(rendering.then_some("Pomagam.pl — zbiórka pieniędzy"));
            if let Some(title) = title {
                let attribute = format!("title=\"{}\"", escape_html(title));
                if let Some(existing) = tag.attribute("title") {
                    edits.push((existing.range.clone(), attribute));
                } else {
                    additions.push(' ');
                    additions.push_str(&attribute);
                }
            }
        }
        // Fundraising widgets are auxiliary content. Respect explicitly eager
        // embeds; native lazy loading still loads frames near the viewport.
        if tag.attribute("loading").is_none() {
            additions.push_str(" loading=\"lazy\"");
        }
        if !additions.is_empty() {
            let point = tag.insertion_point(html);
            edits.push((point..point, additions));
        }
    }
    let mut result = html.to_string();
    edits.sort_by_key(|(range, _)| std::cmp::Reverse(range.start));
    for (range, replacement) in edits {
        result.replace_range(range, &replacement);
    }
    result
}

fn raw_html_strings(layout: &Value, out: &mut Vec<String>) {
    match layout {
        Value::Object(object) => {
            if object.get("plugin").and_then(Value::as_str) == Some("raw-html") {
                if let Some(html) = object
                    .get("data")
                    .and_then(|data| data.get("html"))
                    .and_then(Value::as_str)
                {
                    out.push(html.to_owned());
                }
            }
            for value in object.values() {
                raw_html_strings(value, out);
            }
        }
        Value::Array(values) => {
            for value in values {
                raw_html_strings(value, out);
            }
        }
        _ => {}
    }
}

fn apply_titles(layout: &mut Value, titles: &HashMap<String, String>) {
    match layout {
        Value::Object(object) => {
            if object.get("plugin").and_then(Value::as_str) == Some("raw-html") {
                if let Some(data) = object.get_mut("data").and_then(Value::as_object_mut) {
                    if let Some(html) = data.get("html").and_then(Value::as_str) {
                        let html = rewrite(html, titles, false);
                        data.insert("html".into(), Value::String(html));
                    }
                }
            }
            for value in object.values_mut() {
                apply_titles(value, titles);
            }
        }
        Value::Array(values) => {
            for value in values {
                apply_titles(value, titles);
            }
        }
        _ => {}
    }
}

/// Best-effort authoring enrichment. Provider/DNS failures never reject a save,
/// and no caller-selected destination, redirect, proxy or private IP is used.
pub(crate) async fn enrich_layout(layout: &mut Value) {
    let mut html = Vec::new();
    raw_html_strings(layout, &mut html);
    let mut seen = HashSet::new();
    let urls = html
        .iter()
        .flat_map(|html| start_tags(html))
        .filter(|tag| tag.name.eq_ignore_ascii_case("iframe") && missing_title(tag))
        .filter_map(|tag| {
            tag.attribute("src")
                .and_then(|attr| campaign_url(&decode_entities(attr.value)))
        })
        .filter(|url| seen.insert(url.clone()))
        .take(MAX_CAMPAIGNS)
        .collect::<Vec<_>>();
    let titles = if urls.is_empty() {
        HashMap::new()
    } else {
        resolve_titles(urls).await
    };
    apply_titles(layout, &titles);
}

fn public_address(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [a, b, _, _] = ip.octets();
            !ip.is_private()
                && !ip.is_loopback()
                && !ip.is_link_local()
                && !ip.is_documentation()
                && !ip.is_broadcast()
                && !ip.is_unspecified()
                && a != 0
                && a < 224
                && !(a == 100 && (64..=127).contains(&b))
                && !(a == 192 && b == 0)
                && !(a == 198 && (b == 18 || b == 19))
        }
        IpAddr::V6(ip) => {
            if let Some(ip) = ip.to_ipv4_mapped() {
                return public_address(IpAddr::V4(ip));
            }
            let segments = ip.segments();
            segments[0] & 0xe000 == 0x2000
                && !(segments[0] == 0x2001 && (segments[1] < 0x0200 || segments[1] == 0x0db8))
                && segments[0] != 0x2002
                && !(segments[0] == 0x3fff && segments[1] < 0x1000)
        }
    }
}

async fn resolve_titles(urls: Vec<String>) -> HashMap<String, String> {
    let deadline = tokio::time::Instant::now() + SAVE_BUDGET;
    let Ok(Ok(addresses)) =
        tokio::time::timeout_at(deadline, tokio::net::lookup_host(("pomagam.pl", 443))).await
    else {
        return HashMap::new();
    };
    let addresses = addresses.collect::<Vec<SocketAddr>>();
    if addresses.is_empty()
        || addresses
            .iter()
            .any(|address| !public_address(address.ip()))
    {
        return HashMap::new();
    }
    let Ok(client) = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .resolve_to_addrs("pomagam.pl", &addresses)
        .connect_timeout(Duration::from_secs(1))
        .timeout(Duration::from_secs(3))
        .user_agent("BenriCMS/0.1 (fundraising embed accessibility)")
        .build()
    else {
        return HashMap::new();
    };
    let mut pending = stream::iter(urls.into_iter().map(|url| {
        let client = client.clone();
        async move { fetch_title(&client, &url).await.map(|title| (url, title)) }
    }))
    .buffer_unordered(3);
    let mut titles = HashMap::new();
    while let Ok(Some(entry)) = tokio::time::timeout_at(deadline, pending.next()).await {
        if let Some((url, title)) = entry {
            titles.insert(url, title);
        }
    }
    titles
}

async fn fetch_title(client: &reqwest::Client, url: &str) -> Option<String> {
    let mut response = client.get(url).send().await.ok()?;
    if !response.status().is_success()
        || response
            .content_length()
            .is_some_and(|size| size > MAX_RESPONSE_BYTES as u64)
    {
        return None;
    }
    if !response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)?
        .to_str()
        .ok()?
        .to_ascii_lowercase()
        .starts_with("text/html")
    {
        return None;
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.ok()? {
        if body.len() + chunk.len() > MAX_RESPONSE_BYTES {
            return None;
        }
        body.extend_from_slice(&chunk);
    }
    metadata_title(std::str::from_utf8(&body).ok()?)
}

fn metadata_title(html: &str) -> Option<String> {
    let tags = start_tags(html);
    let title = tags
        .iter()
        .find_map(|tag| {
            (tag.name.eq_ignore_ascii_case("meta")
                && tag
                    .attribute("property")
                    .or_else(|| tag.attribute("name"))
                    .is_some_and(|attr| attr.value.eq_ignore_ascii_case("og:title")))
            .then(|| {
                tag.attribute("content")
                    .map(|attr| attr.value.to_string())
                    .filter(|value| !decode_entities(value).trim().is_empty())
            })
            .flatten()
        })
        .or_else(|| {
            tags.iter()
                .find(|tag| tag.name.eq_ignore_ascii_case("title"))
                .and_then(|tag| {
                    let remaining = &html[tag.range.end..];
                    remaining
                        .to_ascii_lowercase()
                        .find("</title")
                        .map(|end| remaining[..end].to_string())
                })
        })?;
    let title = decode_entities(&title)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let title = title
        .trim()
        .chars()
        .filter(|character| !character.is_control())
        .take(240)
        .collect::<String>();
    (!title.is_empty()).then_some(title)
}

fn decode_entities(value: &str) -> String {
    let mut result = String::with_capacity(value.len());
    let mut remaining = value;
    while let Some(offset) = remaining.find('&') {
        result.push_str(&remaining[..offset]);
        let tail = &remaining[offset + 1..];
        let decoded = tail.find(';').filter(|end| *end <= 12).and_then(|end| {
            let entity = &tail[..end];
            let character = match entity {
                "amp" => Some('&'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "nbsp" => Some(' '),
                _ => entity
                    .strip_prefix("#x")
                    .or_else(|| entity.strip_prefix("#X"))
                    .and_then(|number| u32::from_str_radix(number, 16).ok())
                    .or_else(|| {
                        entity
                            .strip_prefix('#')
                            .and_then(|number| number.parse().ok())
                    })
                    .and_then(char::from_u32),
            }?;
            Some((end, character))
        });
        if let Some((end, character)) = decoded {
            result.push(character);
            remaining = &tail[end + 1..];
        } else {
            result.push('&');
            remaining = tail;
        }
    }
    result.push_str(remaining);
    result
}

#[cfg(test)]
mod tests {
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
        let html = "<script>let a='<iframe src=\"https://pomagam.pl/a/widget/large\">';</script><!-- <iframe> --><iframe title='My fundraiser' loading='eager' src='https://pomagam.pl/a/widget/large'></iframe><iframe src='https://example.org'></iframe>";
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
    fn only_enriches_raw_blocks_and_does_not_save_placeholder_titles() {
        let source = "<iframe src='https://pomagam.pl/a/widget/large'></iframe>";
        let mut layout = json!({"root":{"children":[{"plugin":"raw-html","data":{"html":source}},{"plugin":"text-block","data":{"html":source}}]}});
        apply_titles(&mut layout, &HashMap::new());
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
        enrich_layout(&mut layout).await;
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
}
