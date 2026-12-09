#[allow(warnings)]
mod bindings;

use bindings::Guest;
use bindings::root::component::db;
use cms_plugin_utils::{escape_attr, escape_html, heading_size_to_css, spacing_to_css, ClassBuilder, StyleBuilder};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

struct Component;

#[derive(Deserialize, Serialize, Default, Clone)]
#[serde(default)]
struct BlogListConfig {
    layout: String,
    columns: u32,
    posts_per_page: u32,
    show_featured_image: bool,
    image_focus_x: Option<f64>,
    image_focus_y: Option<f64>,
    show_excerpt: bool,
    excerpt_length: u32,
    show_date: bool,
    show_author: bool,
    show_category: bool,
    show_read_time: bool,
    date_format: String,
    date_show_time: bool,
    order_by: String,
    post_url_pattern: String,
    read_more_text: String,
    empty_message: String,
    title: String,
    title_size: String,
    card_style: String,
    image_aspect_ratio: String,
    image_position: String,
    hover_effect: String,
    gap: String,
    filter_category: String,
    filter_status: String,
    custom_class: String,
    // Pagination options
    show_pagination: bool,
    pagination_style: String,
    prev_text: String,
    next_text: String,
    // Internal: current page (set by JS pagination)
    #[serde(default)]
    _current_page: u32,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct RenderContext {
    route_params: HashMap<String, String>,
    query_params: HashMap<String, String>,
    block_id: String,
    current_time: String,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
#[allow(dead_code)]
struct BlogPost {
    id: String,
    title: String,
    slug: String,
    content: String,
    #[serde(default)]
    excerpt: Option<String>,
    #[serde(default)]
    author: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default, deserialize_with = "deserialize_optional_value")]
    published_at: Option<String>,
    #[serde(default)]
    tags: Option<String>,
    #[serde(default)]
    reading_time: Option<u32>,
    #[serde(default)]
    featured_image: Option<String>,
    #[serde(default, deserialize_with = "deserialize_optional_value")]
    created_at: Option<String>,
    #[serde(default, deserialize_with = "deserialize_optional_value")]
    updated_at: Option<String>,
}

fn deserialize_optional_value<'de, D>(deserializer: D) -> Result<Option<String>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    use serde::Deserialize;
    let value: Option<Value> = Option::deserialize(deserializer)?;
    Ok(value.map(|v| match v {
        Value::String(s) => s,
        Value::Number(n) => n.to_string(),
        Value::Null => String::new(),
        other => other.to_string(),
    }))
}

/// Generate a simple unique ID for the block
fn generate_block_id() -> String {
    // Use a simple counter-like approach based on current "time" simulation
    // In WASM we don't have real random, but we can use hash of config
    format!("blog-list-{}", fastrand())
}

/// Simple pseudo-random number for unique IDs
fn fastrand() -> u32 {
    // Simple LCG - good enough for unique IDs in page context
    static mut SEED: u32 = 12345;
    unsafe {
        SEED = SEED.wrapping_mul(1103515245).wrapping_add(12345);
        (SEED >> 16) & 0x7FFF
    }
}

impl Guest for Component {
    fn render(data: String, context: String) -> String {
        // Parse configuration
        let config: BlogListConfig = match serde_json::from_str(&data) {
            Ok(c) => c,
            Err(e) => return format!("<!-- BlogList config error: {} -->", escape_html(&e.to_string())),
        };
        
        // Parse context
        let ctx: RenderContext = serde_json::from_str(&context).unwrap_or_default();
        
        // Generate unique block ID or use provided one
        let block_id = if ctx.block_id.is_empty() {
            generate_block_id()
        } else {
            ctx.block_id.clone()
        };
        
        // Set defaults
        let layout = if config.layout.is_empty() { "cards".to_string() } else { config.layout.clone() };
        let columns = if config.columns == 0 { 3 } else { config.columns };
        let posts_per_page = if config.posts_per_page == 0 { 10 } else { config.posts_per_page };
        let excerpt_length = if config.excerpt_length == 0 { 150 } else { config.excerpt_length };
        let post_url_pattern = if config.post_url_pattern.is_empty() { "/blog/{slug}".to_string() } else { config.post_url_pattern.clone() };
        let read_more_text = if config.read_more_text.is_empty() { "Read more".to_string() } else { config.read_more_text.clone() };
        let empty_message = if config.empty_message.is_empty() { "No posts yet.".to_string() } else { config.empty_message.clone() };
        let title_size = if config.title_size.is_empty() { "xl".to_string() } else { config.title_size.clone() };
        let card_style = if config.card_style.is_empty() { "elevated".to_string() } else { config.card_style.clone() };
        let hover_effect = if config.hover_effect.is_empty() { "lift".to_string() } else { config.hover_effect.clone() };
        let gap = if config.gap.is_empty() { "1.5rem".to_string() } else { config.gap.clone() };
        let filter_status = if config.filter_status.is_empty() { "published".to_string() } else { config.filter_status.clone() };
        
        // Pagination defaults
        let pagination_style = if config.pagination_style.is_empty() { "numbered".to_string() } else { config.pagination_style.clone() };
        let prev_text = if config.prev_text.is_empty() { "← Previous".to_string() } else { config.prev_text.clone() };
        let next_text = if config.next_text.is_empty() { "Next →".to_string() } else { config.next_text.clone() };
        
        // Get current page - from config (JS pagination) or default to 1
        let current_page = if config._current_page > 0 { config._current_page } else { 1 };
        
        // Calculate offset for pagination
        let offset = (current_page - 1) * posts_per_page;
        
        // Build count query for total posts (for pagination)
        let mut count_query = serde_json::json!({});
        if filter_status != "all" {
            count_query["where"] = serde_json::json!({ "status": filter_status });
            if filter_status == "published" {
                count_query["where"] = serde_json::json!({});
                count_query["where_in"] = serde_json::json!({
                    "status": ["published", "scheduled"]
                });
                count_query["where_lte"] = serde_json::json!({
                    "published_at": "$now"
                });
            }
        }
        
        // Get total count for pagination
        let total_posts: u64 = if config.show_pagination {
            match db::count("blog_posts", &serde_json::to_string(&count_query).unwrap()) {
                Ok(count) => count,
                Err(_) => 0,
            }
        } else {
            0
        };
        
        let total_pages = if config.show_pagination && posts_per_page > 0 {
            ((total_posts as f64) / (posts_per_page as f64)).ceil() as u32
        } else {
            1
        };
        
        // Build query for blog_posts table
        let mut query = serde_json::json!({
            "limit": posts_per_page,
            "offset": offset
        });
        
        // Add status filter
        if filter_status != "all" {
            query["where"] = serde_json::json!({ "status": filter_status });
            if filter_status == "published" {
                query["where"] = serde_json::json!({});
                query["where_in"] = serde_json::json!({
                    "status": ["published", "scheduled"]
                });
                query["where_lte"] = serde_json::json!({
                    "published_at": "$now"
                });
            }
        }
        
        // Add ordering
        match config.order_by.as_str() {
            "date_asc" => query["order_by"] = serde_json::json!("published_at ASC"),
            "title_asc" => query["order_by"] = serde_json::json!("title ASC"),
            "title_desc" => query["order_by"] = serde_json::json!("title DESC"),
            _ => query["order_by"] = serde_json::json!("published_at DESC"),
        }
        
        // Fetch posts from blog_posts table (owned by blog-core)
        let posts: Vec<BlogPost> = match db::find("blog_posts", &serde_json::to_string(&query).unwrap()) {
            Ok(json_str) => {
                match serde_json::from_str::<Vec<Value>>(&json_str) {
                    Ok(values) => {
                        values.into_iter()
                            .filter_map(|v| serde_json::from_value(v).ok())
                            .collect()
                    }
                    Err(_) => Vec::new()
                }
            }
            Err(e) => {
                return format!("<!-- BlogList DB error: {} -->", escape_html(&e));
            }
        };
        
        // Filter by category if specified
        let posts: Vec<BlogPost> = if !config.filter_category.is_empty() {
            posts.into_iter()
                .filter(|p| p.tags.as_deref().unwrap_or("").contains(&config.filter_category))
                .collect()
        } else {
            posts
        };
        
        // ── Classes ──────────────────────────────────────────────────────
        // Only structural/state classes — not one-value-to-one-class mappings.
        let classes = ClassBuilder::new("blog-list")
            // Layout (structural — affects layout)
            .add_if(layout == "cards", "blog-list--cards")
            .add_if(layout == "list", "blog-list--list")
            .add_if(layout == "grid", "blog-list--grid")
            // Card style (structural — affects rendering)
            .add_if(card_style == "elevated", "blog-list--style-elevated")
            .add_if(card_style == "flat", "blog-list--style-flat")
            .add_if(card_style == "bordered", "blog-list--style-bordered")
            // Custom class
            .add_if(!config.custom_class.is_empty(), &escape_attr(&config.custom_class))
            .build();
        
        // ── Styles (CSS custom properties) ───────────────────────────────
        // Value-based properties are set as CSS vars. The theme CSS reads them
        // via var(--bl-*, fallback). Adding a new value requires ZERO changes
        // to CSS — only Rust.
        let mut style = StyleBuilder::new()
            .var("--bl-image-focus-x", &focus_percent(config.image_focus_x))
            .var("--bl-image-focus-y", &focus_percent(config.image_focus_y));
        
        // Title size — only set if user picked one (otherwise default kicks in)
        if !title_size.is_empty() && title_size != "auto" {
            style = style.var("--bl-title-size", heading_size_to_css(&title_size));
        }
        
        // Gap (spacing between items)
        if !gap.is_empty() {
            style = style.var("--bl-gap", &spacing_to_css(&gap));
        }
        
        let style_attr = style.build_attr();
        
        // Build HTML
        let mut html = String::new();
        
        // Store config as data attribute for JS pagination
        let config_for_js = serde_json::json!({
            "plugin": "blog-list",
            "data": config
        });
        let config_json = serde_json::to_string(&config_for_js).unwrap_or_default();
        let config_base64 = base64_encode(&config_json);
        
        html.push_str(&format!(
            r#"<div id="{}" class="{}"{} data-blog-list data-config="{}">"#, 
            escape_attr(&block_id),
            escape_attr(&classes),
            style_attr,
            escape_attr(&config_base64)
        ));
        
        // Optional title
        if !config.title.is_empty() {
            // Title size is handled via CSS custom property in container style
            html.push_str(&format!(
                r#"<h2 class="blog-list__title">{}</h2>"#,
                escape_html(&config.title)
            ));
        }
        
        // Content wrapper (this gets replaced by JS pagination)
        html.push_str(r#"<div class="blog-list__content">"#);
        
        if posts.is_empty() {
            html.push_str(&format!(
                r#"<p class="blog-list__empty">{}</p>"#,
                escape_html(&empty_message)
            ));
        } else {
            // Grid container
            let grid_classes = ClassBuilder::new("blog-list__grid")
                .add_if(layout == "cards", "blog-list__grid--cards")
                .add_if(layout == "list", "blog-list__grid--list")
                .add_if(layout == "grid", "blog-list__grid--grid")
                .build();
            
            let grid_style = StyleBuilder::new()
                .var("--bl-columns", &columns.to_string());
            // Gap is already set in container style, but we can override here if needed
            let grid_style_attr = grid_style.build_attr();
            
            html.push_str(&format!(
                r#"<div class="{}"{}>"#,
                escape_attr(&grid_classes),
                grid_style_attr
            ));
            
            for post in &posts {
                html.push_str(&render_post_card(
                    post,
                    &post_url_pattern,
                    &read_more_text,
                    config.show_featured_image,
                    config.show_excerpt,
                    excerpt_length,
                    config.show_date,
                    config.show_author,
                    config.show_category,
                    config.show_read_time,
                    &config.date_format,
                    config.date_show_time,
                    &config.image_aspect_ratio,
                    &config.image_position,
                    &hover_effect,
                    &ctx.current_time,
                ));
            }
            
            html.push_str("</div>");
        }
        
        // Render pagination if enabled and there are multiple pages
        if config.show_pagination && total_pages > 1 {
            html.push_str(&render_pagination(
                current_page,
                total_pages,
                &pagination_style,
                &prev_text,
                &next_text,
            ));
        }
        
        html.push_str("</div>"); // Close content wrapper
        
        // Inject pagination script (only once per page, uses data attributes)
        if config.show_pagination && total_pages > 1 {
            html.push_str(&render_pagination_script(&block_id));
        }
        
        html.push_str("</div>"); // Close main container
        html
    }
}

fn render_pagination(
    current_page: u32,
    total_pages: u32,
    style: &str,
    prev_text: &str,
    next_text: &str,
) -> String {
    let mut html = String::new();
    
    let pagination_classes = ClassBuilder::new("blog-list__pagination")
        .add_if(style == "simple", "blog-list__pagination--simple")
        .add_if(style == "numbered", "blog-list__pagination--numbered")
        .build();
    
    html.push_str(&format!(
        r#"<nav class="{}" aria-label="Pagination">"#,
        escape_attr(&pagination_classes)
    ));
    
    // Previous button
    if current_page > 1 {
        html.push_str(&format!(
            r#"<button type="button" class="blog-list__pagination-prev" data-page="{}">{}</button>"#,
            current_page - 1,
            escape_html(prev_text)
        ));
    } else {
        html.push_str(&format!(
            r#"<button type="button" class="blog-list__pagination-prev" disabled>{}</button>"#,
            escape_html(prev_text)
        ));
    }
    
    if style == "simple" {
        // Just show "Page X of Y"
        html.push_str(&format!(
            r#"<span class="blog-list__pagination-info">Page {} of {}</span>"#,
            current_page, total_pages
        ));
    } else {
        // numbered or default
            // Show numbered pages
            html.push_str(r#"<span class="blog-list__pagination-pages">"#);
            
            // Determine which pages to show (max 7 pages with ellipsis)
            let pages_to_show = calculate_pages_to_show(current_page, total_pages);
            
            let mut last_page: u32 = 0;
            for page in pages_to_show {
                // Add ellipsis if there's a gap
                if page > last_page + 1 && last_page > 0 {
                    html.push_str(r#"<span class="blog-list__pagination-ellipsis">…</span>"#);
                }
                
                if page == current_page {
                    html.push_str(&format!(
                        r#"<button type="button" class="blog-list__pagination-page blog-list__pagination-page--current" aria-current="page" data-page="{}">{}</button>"#,
                        page, page
                    ));
                } else {
                    html.push_str(&format!(
                        r#"<button type="button" class="blog-list__pagination-page" data-page="{}">{}</button>"#,
                        page, page
                    ));
                }
                
                last_page = page;
            }
            
            html.push_str("</span>");
    }
    
    // Next button
    if current_page < total_pages {
        html.push_str(&format!(
            r#"<button type="button" class="blog-list__pagination-next" data-page="{}">{}</button>"#,
            current_page + 1,
            escape_html(next_text)
        ));
    } else {
        html.push_str(&format!(
            r#"<button type="button" class="blog-list__pagination-next" disabled>{}</button>"#,
            escape_html(next_text)
        ));
    }
    
    html.push_str("</nav>");
    html
}

/// Generate the JavaScript for handling pagination
fn render_pagination_script(block_id: &str) -> String {
    // Modern JS with View Transitions API support
    format!(r##"
<script type="module">
(function() {{
    const container = document.getElementById('{}');
    if (!container || container.dataset.paginationInit) return;
    container.dataset.paginationInit = 'true';
    
    const content = container.querySelector('.blog-list__content');
    const configBase64 = container.dataset.config;
    
    // Decode base64 with proper UTF-8 support
    const decodeBase64 = (b64) => {{
        const binary = atob(b64);
        const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
        return new TextDecoder('utf-8').decode(bytes);
    }};
    
    // Encode to base64 with proper UTF-8 support  
    const encodeBase64 = (str) => {{
        const bytes = new TextEncoder().encode(str);
        const binary = Array.from(bytes, b => String.fromCharCode(b)).join('');
        return btoa(binary);
    }};
    
    // Decode config from base64
    const decodeConfig = (b64) => {{
        try {{
            return JSON.parse(decodeBase64(b64));
        }} catch (e) {{
            console.error('Failed to decode config:', e);
            return null;
        }}
    }};
    
    // Handle pagination click
    const handlePageClick = async (e) => {{
        const btn = e.target.closest('[data-page]');
        if (!btn || btn.disabled) return;
        
        const page = parseInt(btn.dataset.page, 10);
        if (isNaN(page)) return;
        
        // Get current config
        const blockConfig = decodeConfig(configBase64);
        if (!blockConfig) return;
        
        // Update page in config
        blockConfig.data._current_page = page;
        
        // Show loading state with fade
        content.style.opacity = '0.5';
        content.style.pointerEvents = 'none';
        
        try {{
            // Fetch new content
            const response = await fetch('/api/render-block', {{
                method: 'POST',
                headers: {{ 'Content-Type': 'application/json' }},
                body: JSON.stringify({{ 
                    block: blockConfig,
                    context: {{ block_id: container.id }}
                }})
            }});
            
            if (!response.ok) throw new Error('Failed to fetch');
            
            const html = await response.text();
            
            // Extract just the content (between blog-list__content tags)
            const parser = new DOMParser();
            const doc = parser.parseFromString(html, 'text/html');
            const newContent = doc.querySelector('.blog-list__content');
            
            if (!newContent) throw new Error('Invalid response');
            
            // Update config for next pagination
            const newConfigBase64 = encodeBase64(JSON.stringify(blockConfig));
            
            // Use View Transitions API if available
            if (document.startViewTransition) {{
                await document.startViewTransition(() => {{
                    content.innerHTML = newContent.innerHTML;
                    container.dataset.config = newConfigBase64;
                }}).finished;
            }} else {{
                // Fallback: instant swap (opacity already reduced)
                content.innerHTML = newContent.innerHTML;
                container.dataset.config = newConfigBase64;
            }}
            
            // Scroll to top of container smoothly
            container.scrollIntoView({{ behavior: 'smooth', block: 'start' }});
            
        }} catch (error) {{
            console.error('Pagination error:', error);
        }} finally {{
            // Restore visibility
            content.style.opacity = '1';
            content.style.pointerEvents = '';
        }}
    }};
    
    // Event delegation for pagination buttons
    container.addEventListener('click', handlePageClick);
}})();
</script>
"##, escape_js(block_id))
}

fn calculate_pages_to_show(current: u32, total: u32) -> Vec<u32> {
    if total <= 7 {
        // Show all pages
        return (1..=total).collect();
    }
    
    let mut pages = Vec::new();
    
    // Always show first page
    pages.push(1);
    
    // Calculate range around current page
    let start = (current.saturating_sub(1)).max(2);
    let end = (current + 1).min(total - 1);
    
    // Add pages around current
    for p in start..=end {
        if p > 1 && p < total {
            pages.push(p);
        }
    }
    
    // Always show last page
    pages.push(total);
    
    // Remove duplicates and sort
    pages.sort();
    pages.dedup();
    
    pages
}

fn render_post_card(
    post: &BlogPost,
    url_pattern: &str,
    read_more_text: &str,
    show_image: bool,
    show_excerpt: bool,
    excerpt_length: u32,
    show_date: bool,
    show_author: bool,
    show_category: bool,
    show_read_time: bool,
    date_format: &str,
    date_show_time: bool,
    image_aspect_ratio: &str,
    image_position: &str,
    hover_effect: &str,
    current_time: &str,
) -> String {
    let post_url = url_pattern.replace("{slug}", &post.slug);
    
    let card_classes = ClassBuilder::new("blog-list__card")
        .add_if(hover_effect == "lift", "blog-list__card--hover-lift")
        .add_if(hover_effect == "fade", "blog-list__card--hover-fade")
        .add_if(hover_effect == "scale", "blog-list__card--hover-scale")
        .add_if(image_position == "top", "blog-list__card--img-top")
        .add_if(image_position == "left", "blog-list__card--img-left")
        .add_if(image_position == "right", "blog-list__card--img-right")
        .build();
    
    let mut html = format!(
        r#"<article class="{}">"#,
        escape_attr(&card_classes)
    );
    
    // Featured image
    let featured_image = post.featured_image.as_deref().unwrap_or("");
    if show_image && !featured_image.is_empty() {
        let aspect_class = image_aspect_ratio.replace(":", "-");
        let image_classes = ClassBuilder::new("blog-list__image")
            .add_if(aspect_class == "16-9", "blog-list__image--16-9")
            .add_if(aspect_class == "4-3", "blog-list__image--4-3")
            .add_if(aspect_class == "1-1", "blog-list__image--1-1")
            .add_if(aspect_class == "3-2", "blog-list__image--3-2")
            .build();
        
        let image_style = StyleBuilder::new()
            .var("--bl-image-url", &format!("url('{}')", escape_attr(featured_image)))
            .build_attr();
        
        html.push_str(&format!(
            r#"<a href="{}" class="blog-list__image-link"><div class="{}"{}></div></a>"#,
            escape_attr(&post_url),
            escape_attr(&image_classes),
            image_style
        ));
    }
    
    html.push_str(r#"<div class="blog-list__content-inner">"#);
    
    // Title
    html.push_str(&format!(
        r#"<h3 class="blog-list__post-title"><a href="{}">{}</a></h3>"#,
        escape_attr(&post_url),
        escape_html(&post.title)
    ));
    
    // Meta info
    if show_date || show_author || show_category || show_read_time {
        html.push_str(r#"<div class="blog-list__meta">"#);
        
        let author = post.author.as_deref().unwrap_or("");
        if show_author && !author.is_empty() {
            html.push_str(&format!(
                r#"<span class="blog-list__author">{}</span>"#,
                escape_html(author)
            ));
        }
        
        let published_at = post.published_at.as_deref().unwrap_or("");
        if show_date && !published_at.is_empty() {
            let formatted_date = format_date(published_at, date_format, date_show_time, current_time);
            html.push_str(&format!(
                r#"<time class="blog-list__date" datetime="{}">{}</time>"#,
                escape_attr(published_at),
                escape_html(&formatted_date)
            ));
        }
        
        let tags_str = post.tags.as_deref().unwrap_or("");
        if show_category && !tags_str.is_empty() {
            // Parse tags as JSON array or comma-separated
            let tags: Vec<String> = if tags_str.starts_with('[') {
                serde_json::from_str(tags_str).unwrap_or_default()
            } else {
                tags_str.split(',').map(|s| s.trim().to_string()).collect()
            };
            
            if !tags.is_empty() {
                html.push_str(r#"<span class="blog-list__tags">"#);
                for tag in &tags {
                    html.push_str(&format!(
                        r#"<span class="blog-list__tag">{}</span>"#,
                        escape_html(tag)
                    ));
                }
                html.push_str("</span>");
            }
        }
        
        if show_read_time {
            let minutes = post.reading_time
                .filter(|minutes| *minutes > 0)
                .map(|minutes| minutes as usize)
                .unwrap_or_else(|| {
                    let words = post.content.split_whitespace().count();
                    (words / 200).max(1)
                });
            html.push_str(&format!(
                r#"<span class="blog-list__read-time">{} min read</span>"#,
                minutes
            ));
        }
        
        html.push_str("</div>");
    }
    
    // Excerpt
    if show_excerpt {
        let post_excerpt = post.excerpt.as_deref().unwrap_or("");
        let excerpt = if !post_excerpt.is_empty() {
            truncate(post_excerpt, excerpt_length as usize)
        } else {
            // Generate from content by stripping HTML
            let plain_text = strip_html(&post.content);
            truncate(&plain_text, excerpt_length as usize)
        };
        
        html.push_str(&format!(
            r#"<p class="blog-list__excerpt">{}</p>"#,
            escape_html(&excerpt)
        ));
    }
    
    // Read more link
    html.push_str(&format!(
        r#"<a href="{}" class="blog-list__read-more">{}</a>"#,
        escape_attr(&post_url),
        escape_html(read_more_text)
    ));
    
    html.push_str("</div></article>");
    html
}

fn format_date(date_str: &str, format: &str, show_time: bool, current_time: &str) -> String {
    // Parses ISO 8601 dates: yyyy-mm-dd, yyyy-mm-ddTHH:MM:SS, with optional timezone
    // Returns formatted string based on format type
    
    let date_str = date_str.trim();
    if date_str.is_empty() {
        return String::new();
    }
    
    // Find T or space separator between date and time
    let (date_part, time_part_opt) = if let Some(t_pos) = date_str.find('T') {
        (&date_str[..t_pos], Some(&date_str[(t_pos + 1)..]))
    } else if date_str.len() > 10 && date_str.chars().nth(10) == Some(' ') {
        (&date_str[..10], Some(&date_str[11..]))
    } else {
        (date_str, None)
    };
    
    // Parse date components (yyyy-mm-dd)
    let date_comps: Vec<&str> = date_part.split('-').collect();
    if date_comps.len() != 3 {
        return date_str.to_string(); // Can't parse, return as-is
    }
    
    let year = date_comps[0];
    let month_num = date_comps[1];
    let day = date_comps[2].trim_start_matches('0'); // Remove leading zero for display
    let day_padded = date_comps[2]; // Keep padded version for short format
    
    // Parse time if present (HH:MM:SS or HH:MM, with optional timezone suffix)
    let time_comps: Vec<&str> = if let Some(time_part) = time_part_opt {
        // Remove timezone suffix (Z, +01:00, -05:00, etc.)
        let time_clean = time_part
            .trim_end_matches('Z')
            .split('+').next().unwrap_or(time_part)
            .split('-').next().unwrap_or(time_part);
        time_clean.split(':').collect()
    } else {
        Vec::new()
    };
    
    // Month names
    let month_full = match month_num {
        "01" => "January",   "02" => "February", "03" => "March",
        "04" => "April",     "05" => "May",      "06" => "June",
        "07" => "July",      "08" => "August",   "09" => "September",
        "10" => "October",   "11" => "November", "12" => "December",
        _ => month_num,
    };
    
    let base = match format {
        "short" => {
            // DD/MM/YYYY (e.g., 03/01/2026)
            format!("{}/{}/{}", day_padded, month_num, year)
        }
        "medium" | "day-month-year" => format!("{} {} {}", day, month_full, year),
        "long" | "month-day-year" => format!("{} {}, {}", month_full, day, year),
        "year-month-day" => format!("{}-{}-{}", year, month_num, day_padded),
        "relative" => {
            // Calculate relative time using current_time from server
            if let Some(diff_seconds) = calculate_time_diff(date_str, current_time) {
                return format_relative_time(diff_seconds);
            } else {
                // Fallback to medium format if can't calculate
                format!("{} {} {}", day, month_full, year)
            }
        }
        _ => {
            // Unknown format - return medium as sensible default
            format!("{} {} {}", day, month_full, year)
        }
    };

    if show_time && time_comps.len() >= 2 {
        format!("{} at {}:{}", base, time_comps[0], time_comps[1])
    } else {
        base
    }
}

/// Calculate difference in seconds between two ISO 8601 timestamps
fn calculate_time_diff(date_str: &str, current_time: &str) -> Option<i64> {
    let date_secs = parse_iso_to_seconds(date_str)?;
    let current_secs = parse_iso_to_seconds(current_time)?;
    Some(current_secs - date_secs)
}

/// Parse ISO 8601 datetime to seconds since epoch (simplified, assumes UTC)
fn parse_iso_to_seconds(iso_str: &str) -> Option<i64> {
    // Parse: 2026-01-03T15:30:45Z or 2026-01-03T15:30:45+00:00
    let iso_str = iso_str.trim();
    if iso_str.len() < 10 {
        return None;
    }
    
    // Extract date part
    let date_part = &iso_str[..10];
    let date_comps: Vec<&str> = date_part.split('-').collect();
    if date_comps.len() != 3 {
        return None;
    }
    
    let year: i64 = date_comps[0].parse().ok()?;
    let month: i64 = date_comps[1].parse().ok()?;
    let day: i64 = date_comps[2].parse().ok()?;
    
    // Extract time part if present
    let (hour, minute, second) = if iso_str.len() > 10 {
        let time_start = if iso_str.chars().nth(10) == Some('T') { 11 } else { 11 };
        let time_part = &iso_str[time_start..];
        // Remove timezone
        let time_clean = time_part
            .split('+').next()?
            .split('-').next()?
            .trim_end_matches('Z');
        let time_comps: Vec<&str> = time_clean.split(':').collect();
        (
            time_comps.get(0).and_then(|s| s.parse().ok()).unwrap_or(0),
            time_comps.get(1).and_then(|s| s.parse().ok()).unwrap_or(0),
            time_comps.get(2).and_then(|s| s.split('.').next()?.parse().ok()).unwrap_or(0),
        )
    } else {
        (0, 0, 0)
    };
    
    // Simplified days since epoch calculation (not accounting for leap seconds)
    // This is approximate but good enough for relative time display
    let days_since_epoch = days_since_epoch(year, month, day);
    let seconds = days_since_epoch * 86400 + hour * 3600 + minute * 60 + second;
    
    Some(seconds)
}

/// Calculate days since Unix epoch (1970-01-01)
fn days_since_epoch(year: i64, month: i64, day: i64) -> i64 {
    // Simplified algorithm, accurate for dates from 1970 onwards
    let mut y = year;
    let mut m = month;
    
    if m <= 2 {
        y -= 1;
        m += 12;
    }
    
    let era = if y >= 0 { y / 400 } else { (y - 399) / 400 };
    let yoe = y - era * 400;
    let doy = (153 * (m - 3) + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    
    era * 146097 + doe - 719468 // Subtract days from year 0 to 1970
}

/// Format time difference as human-readable relative time
fn format_relative_time(diff_seconds: i64) -> String {
    if diff_seconds < 0 {
        // Future date
        let abs_diff = -diff_seconds;
        if abs_diff < 60 {
            return "in a moment".to_string();
        } else if abs_diff < 3600 {
            let mins = abs_diff / 60;
            return format!("in {} minute{}", mins, if mins == 1 { "" } else { "s" });
        } else if abs_diff < 86400 {
            let hours = abs_diff / 3600;
            return format!("in {} hour{}", hours, if hours == 1 { "" } else { "s" });
        } else {
            let days = abs_diff / 86400;
            return format!("in {} day{}", days, if days == 1 { "" } else { "s" });
        }
    }
    
    // Past date
    if diff_seconds < 60 {
        "just now".to_string()
    } else if diff_seconds < 3600 {
        let mins = diff_seconds / 60;
        format!("{} minute{} ago", mins, if mins == 1 { "" } else { "s" })
    } else if diff_seconds < 86400 {
        let hours = diff_seconds / 3600;
        format!("{} hour{} ago", hours, if hours == 1 { "" } else { "s" })
    } else if diff_seconds < 86400 * 7 {
        let days = diff_seconds / 86400;
        format!("{} day{} ago", days, if days == 1 { "" } else { "s" })
    } else if diff_seconds < 86400 * 30 {
        let weeks = diff_seconds / (86400 * 7);
        format!("{} week{} ago", weeks, if weeks == 1 { "" } else { "s" })
    } else if diff_seconds < 86400 * 365 {
        let months = diff_seconds / (86400 * 30);
        format!("{} month{} ago", months, if months == 1 { "" } else { "s" })
    } else {
        let years = diff_seconds / (86400 * 365);
        format!("{} year{} ago", years, if years == 1 { "" } else { "s" })
    }
}

fn truncate(s: &str, max_chars: usize) -> String {
    if s.chars().count() <= max_chars {
        s.to_string()
    } else {
        let truncated: String = s.chars().take(max_chars).collect();
        format!("{}...", truncated.trim_end())
    }
}

fn strip_html(s: &str) -> String {
    let mut result = String::new();
    let mut in_tag = false;
    
    for c in s.chars() {
        if c == '<' {
            in_tag = true;
        } else if c == '>' {
            in_tag = false;
        } else if !in_tag {
            result.push(c);
        }
    }
    
    result
}
fn escape_js(s: &str) -> String {
    s.replace('\\', "\\\\")
        .replace('\'', "\\'")
        .replace('"', "\\\"")
        .replace('\n', "\\n")
        .replace('\r', "\\r")
}

/// Simple base64 encoding (no padding)
fn base64_encode(input: &str) -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    
    let bytes = input.as_bytes();
    let mut result = String::new();
    
    for chunk in bytes.chunks(3) {
        let mut buf = [0u8; 3];
        buf[..chunk.len()].copy_from_slice(chunk);
        
        let n = ((buf[0] as u32) << 16) | ((buf[1] as u32) << 8) | (buf[2] as u32);
        
        result.push(ALPHABET[((n >> 18) & 0x3F) as usize] as char);
        result.push(ALPHABET[((n >> 12) & 0x3F) as usize] as char);
        
        if chunk.len() > 1 {
            result.push(ALPHABET[((n >> 6) & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
        
        if chunk.len() > 2 {
            result.push(ALPHABET[(n & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
    }
    
    result
}

fn focus_percent(value: Option<f64>) -> String {
    format!("{}%", value.filter(|value| value.is_finite()).unwrap_or(50.0).clamp(0.0, 100.0))
}

#[cfg(test)]
mod image_position_tests {
    use super::*;

    #[test]
    fn pagination_config_preserves_image_position() {
        let config: BlogListConfig = serde_json::from_str(
            r#"{"image_focus_x":0,"image_focus_y":82.5}"#,
        ).unwrap();
        let pagination_data = serde_json::to_value(&config).unwrap();
        let next_page: BlogListConfig = serde_json::from_value(pagination_data).unwrap();
        assert_eq!(next_page.image_focus_x, Some(0.0));
        assert_eq!(next_page.image_focus_y, Some(82.5));
        assert_eq!(BlogListConfig::default().image_focus_x, None);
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
