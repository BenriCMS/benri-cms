#[allow(warnings)]
mod bindings;

use bindings::Guest;
use bindings::root::component::db;
use cms_plugin_utils::{escape_attr, escape_html, heading_size_to_css, ClassBuilder, StyleBuilder};
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;

struct Component;

#[derive(Deserialize, Default)]
#[serde(default)]
struct BlogPostConfig {
    show_back_link: Option<bool>,
    post_slug: String,
    slug_param: String,
    show_featured_image: bool,
    image_focus_x: Option<f64>,
    image_focus_y: Option<f64>,
    author_image_focus_x: Option<f64>,
    author_image_focus_y: Option<f64>,
    featured_image_style: String,
    show_title: bool,
    title_size: String,
    show_meta: bool,
    show_author: bool,
    show_author_avatar: bool,
    show_author_bio: Option<bool>,
    show_date: bool,
    show_updated_date: bool,
    date_format: String,
    date_show_time: bool,
    show_category: bool,
    show_tags: bool,
    show_read_time: bool,
    content_width: String,
    show_table_of_contents: bool,
    toc_position: String,
    show_share_buttons: bool,
    share_platforms: Vec<String>,
    show_navigation: bool,
    show_related_posts: bool,
    related_posts_count: u32,
    not_found_message: String,
    back_link_text: String,
    back_link_url: String,
    typography_style: String,
    custom_class: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct PluginContext {
    route_params: HashMap<String, String>,
    query_params: HashMap<String, String>,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct BlogPost {
    id: String,
    title: String,
    slug: String,
    content: String,
    excerpt: String,
    author: String,
    author_id: String,
    status: String,
    published_at: String,
    tags: String,
    reading_time: Option<u32>,
    featured_image: String,
    created_at: String,
    updated_at: String,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct BlogAuthor {
    id: String,
    name: String,
    bio: String,
    photo: String,
    website: String,
    twitter: String,
    linkedin: String,
    instagram: String,
    facebook: String,
}

impl Guest for Component {
    fn render(data: String, context: String) -> String {
        // Parse configuration
        let config: BlogPostConfig = match serde_json::from_str(&data) {
            Ok(c) => c,
            Err(e) => return format!("<!-- BlogPost config error: {} -->", escape_html(&e.to_string())),
        };
        
        // Parse context
        let ctx: PluginContext = match serde_json::from_str(&context) {
            Ok(c) => c,
            Err(e) => return format!("<!-- BlogPost context error: {} -->", escape_html(&e.to_string())),
        };
        
        // Set defaults
        let slug_param = if config.slug_param.is_empty() { "slug".to_string() } else { config.slug_param };
        let title_size = if config.title_size.is_empty() { "3xl".to_string() } else { config.title_size };
        let featured_image_style = if config.featured_image_style.is_empty() { "full-width".to_string() } else { config.featured_image_style };
        let content_width = if config.content_width.is_empty() { "medium".to_string() } else { config.content_width };
        let not_found_message = if config.not_found_message.is_empty() { "Post not found".to_string() } else { config.not_found_message };
        let back_link_text = if config.back_link_text.is_empty() { "← Back to blog".to_string() } else { config.back_link_text };
        let back_link_url = if config.back_link_url.is_empty() { "/blog".to_string() } else { config.back_link_url };
        let typography_style = if config.typography_style.is_empty() { "default".to_string() } else { config.typography_style };
        let toc_position = if config.toc_position.is_empty() { "sidebar".to_string() } else { config.toc_position };
        
        let post = match find_post(&config.post_slug, &slug_param, &ctx) {
            Ok(post) => post,
            Err(e) => return format!("<!-- BlogPost DB error: {} -->", escape_html(&e)),
        };
        
        let post = match post {
            Some(p) => p,
            None => {
                // Error state - use ClassBuilder for consistency
                let error_classes = ClassBuilder::new("blog-post")
                    .add("blog-post--not-found")
                    .build();
                let back_link = if config.show_back_link.unwrap_or(true) {
                    format!(
                        r#"<a href="{}" class="blog-post__back-link">{}</a>"#,
                        escape_attr(&back_link_url),
                        escape_html(&back_link_text)
                    )
                } else {
                    String::new()
                };
                return format!(
                    r#"<article class="{}"><p class="blog-post__error">{}</p>{}</article>"#,
                    escape_attr(&error_classes),
                    escape_html(&not_found_message),
                    back_link
                );
            }
        };
        let author = find_author(&post.author_id).ok().flatten();
        let author_name = author.as_ref().map(|item| item.name.as_str())
            .filter(|name| !name.is_empty()).unwrap_or(&post.author);
        
        // ── Classes ──────────────────────────────────────────────────────
        // Only structural/state classes — not one-value-to-one-class mappings.
        let classes = ClassBuilder::new("blog-post")
            // Content width (structural — affects layout)
            .add_if(content_width == "narrow", "blog-post--width-narrow")
            .add_if(content_width == "medium", "blog-post--width-medium")
            .add_if(content_width == "wide", "blog-post--width-wide")
            .add_if(content_width == "full", "blog-post--width-full")
            // Typography style (structural — affects rendering)
            .add_if(typography_style == "default", "blog-post--typo-default")
            .add_if(typography_style == "serif", "blog-post--typo-serif")
            .add_if(typography_style == "mono", "blog-post--typo-mono")
            // Custom class
            .add_if(!config.custom_class.is_empty(), &escape_attr(&config.custom_class))
            .build();
        
        // ── Styles (CSS custom properties) ───────────────────────────────
        // Value-based properties are set as CSS vars. The theme CSS reads them
        // via var(--bp-*, fallback). Adding a new value requires ZERO changes
        // to CSS — only Rust.
        let mut style = StyleBuilder::new()
            .var("--bp-image-focus-x", &focus_percent(config.image_focus_x))
            .var("--bp-image-focus-y", &focus_percent(config.image_focus_y))
            .var("--bp-author-image-focus-x", &focus_percent(config.author_image_focus_x))
            .var("--bp-author-image-focus-y", &focus_percent(config.author_image_focus_y));
        
        // Title size — only set if user picked one (otherwise default kicks in)
        if !title_size.is_empty() && title_size != "auto" {
            style = style.var("--bp-title-size", heading_size_to_css(&title_size));
        }
        
        let style_attr = style.build_attr();
        
        // Build HTML
        let mut html = String::new();
        
        html.push_str(&format!(r#"<article class="{}"{}>"#, escape_attr(&classes), style_attr));
        
        // Back link
        if config.show_back_link.unwrap_or(true) {
            html.push_str(&format!(
                r#"<a href="{}" class="blog-post__back-link">{}</a>"#,
                escape_attr(&back_link_url),
                escape_html(&back_link_text)
            ));
        }
        
        // Featured image
        if config.show_featured_image && !post.featured_image.is_empty() {
            let image_classes = ClassBuilder::new("blog-post__featured-image")
                .add_if(featured_image_style == "full-width", "blog-post__featured-image--full-width")
                .add_if(featured_image_style == "contained", "blog-post__featured-image--contained")
                .add_if(featured_image_style == "rounded", "blog-post__featured-image--rounded")
                .build();
            html.push_str(&format!(
                r#"<div class="{}"><img src="{}" alt="{}" /></div>"#,
                escape_attr(&image_classes),
                escape_attr(&post.featured_image),
                escape_attr(&post.title)
            ));
        }
        
        // Header section
        html.push_str(r#"<header class="blog-post__header">"#);
        
        // Title
        if config.show_title {
            // Title size is handled via CSS custom property in container style
            html.push_str(&format!(
                r#"<h1 class="blog-post__title">{}</h1>"#,
                escape_html(&post.title)
            ));
        }
        
        // Meta section
        if config.show_meta {
            html.push_str(r#"<div class="blog-post__meta">"#);
            
            if config.show_author && !author_name.is_empty() {
                let avatar = author.as_ref().filter(|item| config.show_author_avatar && !item.photo.is_empty())
                    .map(|item| format!(r#"<img class="blog-post__author-avatar" src="{}" alt="" />"#, escape_attr(&item.photo)))
                    .unwrap_or_default();
                html.push_str(&format!(
                    r#"<span class="blog-post__author">{}<span>By {}</span></span>"#,
                    avatar,
                    escape_html(author_name)
                ));
            }
            
            if config.show_date && !post.published_at.is_empty() {
                html.push_str(&format!(
                    r#"<time class="blog-post__date" datetime="{}">{}</time>"#,
                    escape_attr(&post.published_at),
                    escape_html(&format_date(&post.published_at, &config.date_format, config.date_show_time))
                ));
            }
            
            if config.show_updated_date && !post.updated_at.is_empty() && post.updated_at != post.published_at {
                html.push_str(&format!(
                    r#"<span class="blog-post__updated">Updated: {}</span>"#,
                    escape_html(&format_date(&post.updated_at, &config.date_format, config.date_show_time))
                ));
            }
            
            if config.show_read_time {
                let minutes = post.reading_time
                    .filter(|minutes| *minutes > 0)
                    .map(|minutes| minutes as usize)
                    .unwrap_or_else(|| {
                        let words = post.content.split_whitespace().count();
                        (words / 200).max(1)
                    });
                html.push_str(&format!(
                    r#"<span class="blog-post__read-time">{} min read</span>"#,
                    minutes
                ));
            }
            
            html.push_str("</div>");
        }
        
        // Tags
        if config.show_tags && !post.tags.is_empty() {
            let tags: Vec<String> = if post.tags.starts_with('[') {
                serde_json::from_str(&post.tags).unwrap_or_default()
            } else {
                post.tags.split(',').map(|s| s.trim().to_string()).collect()
            };
            
            if !tags.is_empty() {
                html.push_str(r#"<div class="blog-post__tags">"#);
                for tag in &tags {
                    html.push_str(&format!(
                        r#"<span class="blog-post__tag">{}</span>"#,
                        escape_html(tag)
                    ));
                }
                html.push_str("</div>");
            }
        }
        
        html.push_str("</header>");
        
        // Table of contents
        if config.show_table_of_contents {
            let toc = generate_toc(&post.content);
            if !toc.is_empty() {
                let toc_classes = ClassBuilder::new("blog-post__toc")
                    .add_if(toc_position == "sidebar", "blog-post__toc--sidebar")
                    .add_if(toc_position == "top", "blog-post__toc--top")
                    .add_if(toc_position == "bottom", "blog-post__toc--bottom")
                    .build();
                html.push_str(&format!(
                    r#"<nav class="{}">{}</nav>"#,
                    escape_attr(&toc_classes),
                    toc
                ));
            }
        }
        
        // Content
        html.push_str(&format!(
            r#"<div class="blog-post__content">{}</div>"#,
            &post.content // Content is already HTML
        ));

        if config.show_author_bio.unwrap_or(true) {
            if let Some(author) = author.as_ref().filter(|item| !item.bio.is_empty()) {
                html.push_str(&render_author_bio(author));
            }
        }
        
        // Share buttons
        if config.show_share_buttons {
            html.push_str(r#"<div class="blog-post__share">"#);
            html.push_str(r#"<span class="blog-post__share-label">Share:</span>"#);
            
            let platforms = if config.share_platforms.is_empty() {
                vec!["twitter".to_string(), "facebook".to_string(), "linkedin".to_string()]
            } else {
                config.share_platforms
            };
            
            for platform in &platforms {
                html.push_str(&format!(
                    r#"<button class="blog-post__share-btn blog-post__share-btn--{}" data-platform="{}">{}</button>"#,
                    escape_attr(platform),
                    escape_attr(platform),
                    escape_html(&capitalize(platform))
                ));
            }
            html.push_str("</div>");
        }
        
        html.push_str("</article>");
        html
    }
}

fn find_post(configured_slug: &str, slug_param: &str, ctx: &PluginContext) -> Result<Option<BlogPost>, String> {
    let explicit_slug = configured_slug.trim();
    if !explicit_slug.is_empty() {
        return find_post_by_slug(explicit_slug);
    }

    let route_slug = String::new()
        .or_else_empty(|| ctx.route_params.get(slug_param).cloned())
        .or_else_empty(|| ctx.query_params.get(slug_param).cloned())
        .or_else_empty(|| ctx.query_params.get("slug").cloned());

    if !route_slug.trim().is_empty() {
        if let Some(post) = find_post_by_slug(route_slug.trim())? {
            return Ok(Some(post));
        }
    }

    find_latest_published_post()
}

fn find_post_by_slug(slug: &str) -> Result<Option<BlogPost>, String> {
    find_first_post(serde_json::json!({
        "where": { "slug": slug },
        "where_in": { "status": ["published", "scheduled"] },
        "where_lte": { "published_at": "$now" },
        "limit": 1
    }))
}

fn find_latest_published_post() -> Result<Option<BlogPost>, String> {
    find_first_post(serde_json::json!({
        "where_in": { "status": ["published", "scheduled"] },
        "where_lte": { "published_at": "$now" },
        "order_by": "published_at DESC",
        "limit": 1
    }))
}

trait EmptyStringFallback {
    fn or_else_empty<F>(self, fallback: F) -> String
    where
        F: FnOnce() -> Option<String>;
}

impl EmptyStringFallback for String {
    fn or_else_empty<F>(self, fallback: F) -> String
    where
        F: FnOnce() -> Option<String>,
    {
        if self.is_empty() {
            fallback().unwrap_or_default()
        } else {
            self
        }
    }
}

fn find_first_post(query: Value) -> Result<Option<BlogPost>, String> {
    match db::find("blog_posts", &serde_json::to_string(&query).unwrap()) {
        Ok(json_str) => match serde_json::from_str::<Vec<Value>>(&json_str) {
            Ok(values) => Ok(values
                .into_iter()
                .next()
                .and_then(|v| serde_json::from_value(v).ok())),
            Err(e) => Err(e.to_string()),
        },
        Err(e) => Err(e),
    }
}

fn find_author(author_id: &str) -> Result<Option<BlogAuthor>, String> {
    if author_id.trim().is_empty() {
        return Ok(None);
    }
    let query = serde_json::json!({ "where": { "id": author_id }, "limit": 1 });
    match db::find("blog_authors", &query.to_string()) {
        Ok(raw) => serde_json::from_str::<Vec<Value>>(&raw)
            .map_err(|error| error.to_string())
            .map(|items| items.into_iter().next().and_then(|item| serde_json::from_value(item).ok())),
        Err(error) => Err(error),
    }
}

fn render_author_bio(author: &BlogAuthor) -> String {
    let mut links = String::new();
    for (label, url) in [("Website", &author.website), ("X / Twitter", &author.twitter),
        ("LinkedIn", &author.linkedin), ("Instagram", &author.instagram), ("Facebook", &author.facebook)] {
        if !url.is_empty() {
            links.push_str(&format!(r#"<a href="{}" target="_blank" rel="noopener noreferrer">{}</a>"#,
                escape_attr(url), escape_html(label)));
        }
    }
    let photo = if author.photo.is_empty() { String::new() } else {
        format!(r#"<img class="blog-post__author-bio-photo" src="{}" alt="{}" />"#,
            escape_attr(&author.photo), escape_attr(&author.name))
    };
    format!(r#"<aside class="blog-post__author-bio">{}<div><strong class="blog-post__author-bio-name">{}</strong><p>{}</p><div class="blog-post__author-links">{}</div></div></aside>"#,
        photo, escape_html(&author.name), escape_html(&author.bio), links)
}

fn generate_toc(content: &str) -> String {
    // Simple TOC generation - find h2/h3 headings
    let mut toc = String::new();
    let mut in_heading = false;
    let mut heading_level = 0;
    let mut heading_text = String::new();
    let mut heading_id = String::new();
    let mut items: Vec<(u8, String, String)> = Vec::new();
    
    let mut chars = content.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '<' {
            // Check for heading tag
            let mut tag = String::new();
            while let Some(&next) = chars.peek() {
                if next == '>' || next == ' ' {
                    break;
                }
                tag.push(chars.next().unwrap());
            }
            
            if tag == "h2" || tag == "h3" {
                in_heading = true;
                heading_level = if tag == "h2" { 2 } else { 3 };
                heading_text.clear();
                
                // Try to find id attribute
                let mut attr_section = String::new();
                while let Some(&next) = chars.peek() {
                    if next == '>' {
                        chars.next();
                        break;
                    }
                    attr_section.push(chars.next().unwrap());
                }
                
                if let Some(id_start) = attr_section.find("id=\"") {
                    let id_content = &attr_section[id_start + 4..];
                    if let Some(id_end) = id_content.find('"') {
                        heading_id = id_content[..id_end].to_string();
                    }
                }
            } else if tag == "/h2" || tag == "/h3" {
                if in_heading && !heading_text.is_empty() {
                    let id = if heading_id.is_empty() {
                        slugify(&heading_text)
                    } else {
                        heading_id.clone()
                    };
                    items.push((heading_level, heading_text.clone(), id));
                }
                in_heading = false;
                heading_text.clear();
                heading_id.clear();
                // Skip to end of tag
                while let Some(&next) = chars.peek() {
                    if next == '>' {
                        chars.next();
                        break;
                    }
                    chars.next();
                }
            } else {
                // Skip to end of tag
                while let Some(&next) = chars.peek() {
                    if next == '>' {
                        chars.next();
                        break;
                    }
                    chars.next();
                }
            }
        } else if in_heading {
            heading_text.push(c);
        }
    }
    
    if items.is_empty() {
        return String::new();
    }
    
    toc.push_str(r#"<h4 class="blog-post__toc-title">Table of Contents</h4>"#);
    toc.push_str(r#"<ul class="blog-post__toc-list">"#);
    
    for (level, text, id) in items {
        let indent_class = if level == 3 { " blog-post__toc-item--indent" } else { "" };
        let href = format!("#{}", escape_attr(&id));
        toc.push_str(&format!(
            "<li class=\"blog-post__toc-item{}\"><a href=\"{}\">{}</a></li>",
            indent_class,
            href,
            escape_html(&text)
        ));
    }
    
    toc.push_str("</ul>");
    toc
}

fn slugify(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

fn format_date(date_str: &str, format: &str, show_time: bool) -> String {
    let date_str = date_str.trim();
    if date_str.is_empty() {
        return String::new();
    }
    if date_str.len() < 10 {
        return date_str.to_string();
    }
    let date_part = &date_str[..10];
    let parts: Vec<&str> = date_part.split('-').collect();
    if parts.len() != 3 {
        return date_str.to_string();
    }
    let year = parts[0];
    let month_num = parts[1];
    let day_padded = parts[2];
    let day = day_padded.trim_start_matches('0');
    let month_name = month_full_name(month_num);
    let base = match format {
        "short" => format!("{}/{}/{}", day_padded, month_num, year),
        "medium" | "day-month-year" => format!("{} {} {}", day, month_name, year),
        "long" | "month-day-year" => format!("{} {}, {}", month_name, day, year),
        "year-month-day" => format!("{}-{}-{}", year, month_num, day_padded),
        _ => format!("{} {} {}", day, month_name, year),
    };

    if show_time {
        if let Some(time) = extract_time(date_str) {
            return format!("{} at {}", base, time);
        }
    }

    base
}

fn month_full_name<'a>(month_num: &'a str) -> &'a str {
    match month_num {
        "01" => "January",
        "02" => "February",
        "03" => "March",
        "04" => "April",
        "05" => "May",
        "06" => "June",
        "07" => "July",
        "08" => "August",
        "09" => "September",
        "10" => "October",
        "11" => "November",
        "12" => "December",
        _ => month_num,
    }
}

fn extract_time(date_str: &str) -> Option<String> {
    let time_part = date_str
        .split_once('T')
        .map(|(_, time)| time)
        .or_else(|| {
            if date_str.len() > 11 && date_str.chars().nth(10) == Some(' ') {
                Some(&date_str[11..])
            } else {
                None
            }
        })?;
    let clean = time_part
        .trim_end_matches('Z')
        .split('+')
        .next()
        .unwrap_or(time_part)
        .split('-')
        .next()
        .unwrap_or(time_part);
    let mut parts = clean.split(':');
    let hour = parts.next()?;
    let minute = parts.next()?;
    if hour.is_empty() || minute.is_empty() {
        None
    } else {
        Some(format!("{}:{}", hour, minute))
    }
}

fn capitalize(s: &str) -> String {
    let mut chars = s.chars();
    match chars.next() {
        None => String::new(),
        Some(c) => c.to_uppercase().collect::<String>() + chars.as_str(),
    }
}
fn focus_percent(value: Option<f64>) -> String {
    format!("{}%", value.filter(|value| value.is_finite()).unwrap_or(50.0).clamp(0.0, 100.0))
}

#[cfg(test)]
mod image_position_tests {
    use super::*;

    #[test]
    fn featured_and_author_photos_have_independent_positions() {
        let config: BlogPostConfig = serde_json::from_str(
            r#"{"image_focus_x":0,"image_focus_y":82.5,"author_image_focus_x":100,"author_image_focus_y":25}"#,
        ).unwrap();
        assert_eq!(focus_percent(config.image_focus_x), "0%");
        assert_eq!(focus_percent(config.image_focus_y), "82.5%");
        assert_eq!(focus_percent(config.author_image_focus_x), "100%");
        assert_eq!(focus_percent(config.author_image_focus_y), "25%");
        assert_eq!(focus_percent(BlogPostConfig::default().author_image_focus_x), "50%");
    }

    #[test]
    fn focus_preserves_center_and_bounds_saved_values() {
        assert_eq!(focus_percent(None), "50%");
        assert_eq!(focus_percent(Some(-10.0)), "0%");
        assert_eq!(focus_percent(Some(120.0)), "100%");
        assert_eq!(focus_percent(Some(23.5)), "23.5%");
        assert_eq!(focus_percent(Some(f64::NAN)), "50%");
    }
}

bindings::export!(Component with_types_in bindings);
