//! Accessible copied fundraising embeds, enriched when a page is saved.
//! No network work occurs during rendering. Only Pomagam.pl campaign pages can
//! be requested; iframe URLs themselves are never fetched.

use crate::html_tags::{Tag, start_tags};
use cms_plugin_utils::escape_html;
use futures::{StreamExt, stream};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    net::{IpAddr, SocketAddr},
    time::Duration,
};

const MAX_CAMPAIGNS: usize = 8;
const MAX_RESPONSE_BYTES: usize = 512 * 1024;
const SAVE_BUDGET: Duration = Duration::from_secs(4);
const TITLE_ORIGIN: &str = "data-cms-fundraiser-title";
// false denotes a retained legacy title with unknowable original provenance.
type RetainedTitles = HashMap<String, (String, bool)>;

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
        .is_none_or(|attr| decode_entities_once(attr.value).trim().is_empty())
}

fn fundraiser_url(tag: &Tag<'_>) -> Option<String> {
    if !tag.name.eq_ignore_ascii_case("iframe") || tag.attribute("srcdoc").is_some() {
        return None;
    }
    tag.attribute("src")
        .and_then(|attr| campaign_url(&decode_entities_once(attr.value)))
}

fn title_origin(url: &str, title: &str) -> String {
    format!(
        "v1:{:x}",
        Sha256::digest(format!("{url}\0{title}").as_bytes())
    )
}

fn legacy_title_origin(url: &str, title: &str) -> String {
    title_origin(url, title).replacen("v1:", "legacy:", 1)
}

fn embed_signature(tag: &Tag<'_>) -> String {
    let mut attributes = tag
        .attributes
        .iter()
        .filter(|attr| {
            !["title", "loading", TITLE_ORIGIN]
                .iter()
                .any(|name| attr.name.eq_ignore_ascii_case(name))
        })
        .map(|attr| {
            (
                attr.name.to_ascii_lowercase(),
                decode_entities_once(attr.value),
            )
        })
        .collect::<Vec<_>>();
    attributes.sort();
    serde_json::to_string(&attributes).expect("string attributes serialize")
}

/// Retain all original bytes except a missing/blank title and absent loading
/// attribute on a recognised fundraising iframe. Unknown embeds are untouched.
pub(crate) fn render_html(html: &str) -> String {
    rewrite(html, &HashMap::new(), true)
}

fn rewrite(html: &str, titles: &HashMap<String, String>, rendering: bool) -> String {
    rewrite_with_retained(html, titles, rendering, &HashMap::new())
}

fn rewrite_with_retained(
    html: &str,
    titles: &HashMap<String, String>,
    rendering: bool,
    retained: &RetainedTitles,
) -> String {
    let mut edits = Vec::new();
    for tag in start_tags(html)
        .into_iter()
        .filter(|tag| tag.name.eq_ignore_ascii_case("iframe"))
    {
        let Some(url) = fundraiser_url(&tag) else {
            continue;
        };
        let mut additions = String::new();
        if missing_title(&tag) {
            // This identifies the provider, not an invented fundraiser title.
            // It is a render-only fallback, so a later save can resolve the real title.
            let title = titles
                .get(&url)
                .or_else(|| retained.get(&embed_signature(&tag)).map(|(title, _)| title))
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
                if !rendering {
                    let origin = if !titles.contains_key(&url)
                        && retained
                            .get(&embed_signature(&tag))
                            .is_some_and(|(_, generated)| !generated)
                    {
                        legacy_title_origin(&url, title)
                    } else {
                        title_origin(&url, title)
                    };
                    let metadata = format!("{TITLE_ORIGIN}=\"{origin}\"");
                    if let Some(existing) = tag.attribute(TITLE_ORIGIN) {
                        edits.push((existing.range.clone(), metadata));
                    } else {
                        additions.push(' ');
                        additions.push_str(&metadata);
                    }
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

fn raw_html_blocks(
    layout: &Value,
    out: &mut Vec<(Option<String>, String)>,
    allow_site_elements: bool,
) {
    match layout {
        Value::Object(object) => {
            if object.get("plugin").and_then(Value::as_str) == Some("raw-html") {
                if let Some(html) = object
                    .get("data")
                    .and_then(|data| data.get("html"))
                    .and_then(Value::as_str)
                {
                    out.push((
                        object.get("id").and_then(Value::as_str).map(str::to_string),
                        html.to_owned(),
                    ));
                }
            }
            for (key, value) in object {
                if key == "localization" && !allow_site_elements {
                    if let Some(localization) = value.as_object() {
                        for (key, value) in localization {
                            if key != "site_elements" {
                                raw_html_blocks(value, out, allow_site_elements);
                            }
                        }
                    }
                } else {
                    raw_html_blocks(value, out, allow_site_elements);
                }
            }
        }
        Value::Array(values) => {
            for value in values {
                raw_html_blocks(value, out, allow_site_elements);
            }
        }
        _ => {}
    }
}

fn transform_raw_html(
    layout: &mut Value,
    allow_site_elements: bool,
    transform: &mut impl FnMut(Option<&str>, &str) -> String,
) {
    match layout {
        Value::Object(object) => {
            if object.get("plugin").and_then(Value::as_str) == Some("raw-html") {
                let id = object.get("id").and_then(Value::as_str).map(str::to_string);
                if let Some(data) = object.get_mut("data").and_then(Value::as_object_mut) {
                    if let Some(html) = data.get("html").and_then(Value::as_str) {
                        let html = transform(id.as_deref(), html);
                        data.insert("html".into(), Value::String(html));
                    }
                }
            }
            for (key, value) in object {
                if key == "localization" && !allow_site_elements {
                    if let Some(localization) = value.as_object_mut() {
                        for (key, value) in localization {
                            if key != "site_elements" {
                                transform_raw_html(value, allow_site_elements, transform);
                            }
                        }
                    }
                } else {
                    transform_raw_html(value, allow_site_elements, transform);
                }
            }
        }
        Value::Array(values) => {
            for value in values {
                transform_raw_html(value, allow_site_elements, transform);
            }
        }
        _ => {}
    }
}

fn apply_titles(layout: &mut Value, titles: &HashMap<String, String>, allow_site_elements: bool) {
    transform_raw_html(layout, allow_site_elements, &mut |_, html| {
        rewrite(html, titles, false)
    });
}

/// Keep a successfully resolved title when a stale editor sends the original
/// untitled snippet again. Match stable block ID and unchanged iframe attributes,
/// not just campaign ID. Legacy unmarked saved titles have unknown provenance;
/// preserve them conservatively without labelling them provider-generated.
fn retain_previous_titles(layout: &mut Value, previous: &Value, allow_site_elements: bool) {
    let mut previous_blocks = Vec::new();
    raw_html_blocks(previous, &mut previous_blocks, allow_site_elements);
    let mut unique = HashMap::new();
    let mut duplicates = HashSet::new();
    for (id, html) in previous_blocks {
        let Some(id) = id else { continue };
        if unique.insert(id.clone(), html).is_some() {
            duplicates.insert(id);
        }
    }
    transform_raw_html(layout, allow_site_elements, &mut |id, html| {
        let Some(id) = id.filter(|id| !duplicates.contains(*id)) else {
            return html.to_string();
        };
        let Some(previous_html) = unique.get(id) else {
            return html.to_string();
        };
        let mut retained = HashMap::new();
        for tag in start_tags(previous_html) {
            let Some(url) = fundraiser_url(&tag) else {
                continue;
            };
            let Some(title) = tag
                .attribute("title")
                .map(|attr| decode_entities_once(attr.value))
                .filter(|title| !title.trim().is_empty())
            else {
                continue;
            };
            let generated = tag
                .attribute(TITLE_ORIGIN)
                .is_some_and(|attr| attr.value == title_origin(&url, &title));
            if generated
                || tag
                    .attribute(TITLE_ORIGIN)
                    .is_none_or(|attr| attr.value == legacy_title_origin(&url, &title))
            {
                retained.insert(embed_signature(&tag), (title, generated));
            }
        }
        rewrite_with_retained(html, &HashMap::new(), false, &retained)
    });
}

/// Best-effort authoring enrichment. Provider/DNS failures never reject a save,
/// and no caller-selected destination, redirect, proxy or private IP is used.
/// Editors must pass false for allow_site_elements so protected page-local
/// navigation/footer content is never inspected, requested or changed here.
pub(crate) async fn enrich_layout(
    layout: &mut Value,
    previous: Option<&Value>,
    allow_site_elements: bool,
) {
    if let Some(previous) = previous {
        retain_previous_titles(layout, previous, allow_site_elements);
    }
    let mut html = Vec::new();
    raw_html_blocks(layout, &mut html, allow_site_elements);
    let mut seen = HashSet::new();
    let urls = html
        .iter()
        .flat_map(|(_, html)| start_tags(html))
        .filter(missing_title)
        .filter_map(|tag| fundraiser_url(&tag))
        .filter(|url| seen.insert(url.clone()))
        .take(MAX_CAMPAIGNS)
        .collect::<Vec<_>>();
    let titles = if urls.is_empty() {
        HashMap::new()
    } else {
        resolve_titles(urls).await
    };
    apply_titles(layout, &titles, allow_site_elements);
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
            segments[0] & 0xe000 == 0x2000 && !(segments[0] == 0x2001 && segments[1] == 0x0db8)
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

/// Decode provider metadata at most four times: copied snippets can contain
/// nested escaping such as `&amp;oacute;`. The final title is always escaped
/// again when inserted into HTML. Entity lookahead is bounded per ampersand.
pub(crate) fn decode_entities(value: &str) -> String {
    let mut result = value.to_string();
    for _ in 0..4 {
        let decoded = decode_entities_once(&result);
        if decoded == result {
            break;
        }
        result = decoded;
    }
    result
}

pub(crate) fn decode_entities_once(value: &str) -> String {
    let mut result = String::with_capacity(value.len());
    let mut remaining = value;
    while let Some(offset) = remaining.find('&') {
        result.push_str(&remaining[..offset]);
        let tail = &remaining[offset + 1..];
        let numeric = tail
            .starts_with('#')
            .then(|| {
                // Bound before searching, rather than scanning the entire suffix
                // and then rejecting a distant semicolon (quadratic on many &s).
                let end = tail
                    .as_bytes()
                    .iter()
                    .take(13)
                    .position(|byte| *byte == b';')?;
                let entity = &tail[..end];
                let point = entity
                    .strip_prefix("#x")
                    .or_else(|| entity.strip_prefix("#X"))
                    .and_then(|number| u32::from_str_radix(number, 16).ok())
                    .or_else(|| {
                        entity
                            .strip_prefix('#')
                            .and_then(|number| number.parse().ok())
                    })?;
                let point = if (0x80..=0x9f).contains(&point) {
                    web_atoms::C1_REPLACEMENTS[(point - 0x80) as usize]
                        .map(u32::from)
                        .unwrap_or(point)
                } else {
                    point
                };
                let character = char::from_u32(point)
                    .filter(|character| *character != '\0')
                    .unwrap_or('\u{fffd}');
                Some((end + 1, character.to_string()))
            })
            .flatten();
        let decoded = numeric.or_else(|| {
            let mut found = None;
            // The longest HTML5 name is 32 ASCII bytes including semicolon.
            for length in 1..=tail.len().min(32) {
                if !tail.as_bytes()[length - 1].is_ascii() {
                    break;
                }
                let name = &tail[..length];
                let Some(&(first, second)) = web_atoms::NAMED_ENTITIES.get(name) else {
                    break;
                };
                if first == 0 {
                    continue;
                }
                if !name.ends_with(';')
                    && tail
                        .as_bytes()
                        .get(length)
                        .is_some_and(|byte| byte.is_ascii_alphanumeric() || *byte == b'=')
                {
                    continue;
                }
                let mut text = char::from_u32(first)?.to_string();
                if second != 0 {
                    text.push(char::from_u32(second)?);
                }
                found = Some((length, text));
            }
            found
        });
        if let Some((length, text)) = decoded {
            result.push_str(&text);
            remaining = &tail[length..];
        } else {
            result.push('&');
            remaining = tail;
        }
    }
    result.push_str(remaining);
    result
}

#[cfg(test)]
#[path = "iframe_accessibility/tests.rs"]
mod tests;
