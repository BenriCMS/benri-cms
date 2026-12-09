#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{ClassBuilder, StyleBuilder, escape_attr, spacing_to_css};
use serde::Deserialize;

struct Component;

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct VideoEmbedData {
    url: String,
    provider: String, // "auto", "youtube", "vimeo"

    // Supporting text
    text_position: String, // "above", "below", "both"
    text_above: String,
    text_below: String,

    // Playback options
    autoplay: bool,
    #[serde(rename = "loop")]
    loop_video: bool,
    #[serde(rename = "muted")]
    muted: bool,
    controls: bool,

    // Appearance
    aspect_ratio: String, // "16:9", "4:3", "1:1", "21:9", "9:16"
    poster: String,
    size: Option<u32>,
    width: Option<u32>,
    height: Option<u32>,
    align: String, // "left", "center", "right"

    // YouTube specific
    show_title: bool,
    show_branding: bool,

    // Mux specific
    mux_token: String, // Signed playback token for Mux (optional, required for signed policy)

    // Timing
    start_time: Option<u32>,
    end_time: Option<u32>,

    // Layout & Spacing
    max_width: String,
    margin_top: String,
    margin_bottom: String,

    // Advanced
    custom_class: String,
}

#[derive(Debug, Clone)]
enum VideoProvider {
    YouTube(String), // video_id
    Vimeo(String),   // video_id
    Mux(String),     // playback_id
    Unknown,
}

impl VideoEmbedData {
    fn text_above_html(&self) -> String {
        if matches!(self.text_position.as_str(), "above" | "both")
            && !self.text_above.trim().is_empty()
        {
            format!(
                r#"<div class="video-embed__text video-embed__text--above">{}</div>"#,
                self.text_above
            )
        } else {
            String::new()
        }
    }

    fn text_below_html(&self) -> String {
        if matches!(self.text_position.as_str(), "below" | "both")
            && !self.text_below.trim().is_empty()
        {
            format!(
                r#"<div class="video-embed__text video-embed__text--below">{}</div>"#,
                self.text_below
            )
        } else {
            String::new()
        }
    }

    fn render_content(&self, video_html: &str) -> String {
        format!(
            "{}{}{}",
            self.text_above_html(),
            video_html,
            self.text_below_html()
        )
    }

    fn detect_provider(&self) -> VideoProvider {
        let url = self.url.trim();

        // If provider is explicitly set, use it
        if self.provider == "youtube" {
            if let Some(id) = Self::extract_youtube_id(url) {
                return VideoProvider::YouTube(id);
            }
        } else if self.provider == "vimeo" {
            if let Some(id) = Self::extract_vimeo_id(url) {
                return VideoProvider::Vimeo(id);
            }
        } else if self.provider == "mux" {
            if let Some(id) = Self::extract_mux_id(url) {
                return VideoProvider::Mux(id);
            }
        }

        // Auto-detect
        if let Some(id) = Self::extract_youtube_id(url) {
            return VideoProvider::YouTube(id);
        }

        if let Some(id) = Self::extract_vimeo_id(url) {
            return VideoProvider::Vimeo(id);
        }

        if let Some(id) = Self::extract_mux_id(url) {
            return VideoProvider::Mux(id);
        }

        VideoProvider::Unknown
    }

    fn extract_youtube_id(url: &str) -> Option<String> {
        // YouTube URL patterns:
        // https://www.youtube.com/watch?v=VIDEO_ID
        // https://youtube.com/watch?v=VIDEO_ID
        // https://www.youtube.com/embed/VIDEO_ID
        // https://youtu.be/VIDEO_ID
        // https://www.youtube.com/v/VIDEO_ID

        if url.contains("youtube.com/watch")
            || url.contains("youtube.com/embed")
            || url.contains("youtube.com/v")
        {
            // Extract v= parameter
            if let Some(start) = url.find("v=") {
                let id_start = start + 2;
                let id_end = url[id_start..]
                    .find(&['&', '#', '?'])
                    .map(|i| id_start + i)
                    .unwrap_or(url.len());
                let id = &url[id_start..id_end];
                if !id.is_empty() {
                    return Some(id.to_string());
                }
            }
            // Extract from /embed/ or /v/ path
            if let Some(start) = url.find("/embed/") {
                let id_start = start + 7;
                let id_end = url[id_start..]
                    .find(&['?', '#', '/'])
                    .map(|i| id_start + i)
                    .unwrap_or(url.len());
                let id = &url[id_start..id_end];
                if !id.is_empty() {
                    return Some(id.to_string());
                }
            }
            if let Some(start) = url.find("/v/") {
                let id_start = start + 3;
                let id_end = url[id_start..]
                    .find(&['?', '#', '/'])
                    .map(|i| id_start + i)
                    .unwrap_or(url.len());
                let id = &url[id_start..id_end];
                if !id.is_empty() {
                    return Some(id.to_string());
                }
            }
        } else if url.contains("youtu.be/") {
            // Short YouTube URL
            if let Some(start) = url.find("youtu.be/") {
                let id_start = start + 9;
                let id_end = url[id_start..]
                    .find(&['?', '#', '/'])
                    .map(|i| id_start + i)
                    .unwrap_or(url.len());
                let id = &url[id_start..id_end];
                if !id.is_empty() {
                    return Some(id.to_string());
                }
            }
        }

        None
    }

    fn extract_vimeo_id(url: &str) -> Option<String> {
        // Vimeo URL patterns:
        // https://vimeo.com/VIDEO_ID
        // https://www.vimeo.com/VIDEO_ID
        // https://player.vimeo.com/video/VIDEO_ID
        // https://vimeo.com/channels/CHANNEL/VIDEO_ID
        // https://vimeo.com/groups/GROUP/VIDEO_ID

        if url.contains("vimeo.com/") {
            // Extract from /video/ path (player.vimeo.com)
            if let Some(start) = url.find("/video/") {
                let id_start = start + 7;
                let id_end = url[id_start..]
                    .find(&['?', '#', '/'])
                    .map(|i| id_start + i)
                    .unwrap_or(url.len());
                let id = &url[id_start..id_end];
                if !id.is_empty() {
                    return Some(id.to_string());
                }
            }

            // Extract from direct path (vimeo.com/VIDEO_ID or vimeo.com/.../VIDEO_ID)
            // Find the last numeric segment after vimeo.com/
            let path_start = url.find("vimeo.com/").map(|i| i + 10).unwrap_or(0);
            if path_start > 0 {
                // Get everything after vimeo.com/
                let path = &url[path_start..];
                // Remove query string and hash
                let path = path.split(&['?', '#']).next().unwrap_or(path);

                // Split by '/' and find the last numeric segment
                let segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
                for segment in segments.iter().rev() {
                    // Vimeo IDs are numeric
                    if !segment.is_empty() && segment.chars().all(|c| c.is_ascii_digit()) {
                        return Some(segment.to_string());
                    }
                }
            }
        }

        None
    }

    fn extract_mux_id(url: &str) -> Option<String> {
        // Mux URL patterns:
        // https://stream.mux.com/PLAYBACK_ID.m3u8 (HLS)
        // https://image.mux.com/PLAYBACK_ID/thumbnail.jpg (thumbnail)
        // Direct playback ID (just the ID itself)
        // https://mux.com/videos/VIDEO_ID (video page)

        let url = url.trim();

        // If it's just an alphanumeric string (likely a playback ID), use it directly
        if url
            .chars()
            .all(|c| c.is_alphanumeric() || c == '-' || c == '_')
            && url.len() > 10
        {
            return Some(url.to_string());
        }

        // Extract from stream.mux.com URLs
        if url.contains("stream.mux.com/") {
            if let Some(start) = url.find("stream.mux.com/") {
                let id_start = start + 15;
                let id_end = url[id_start..]
                    .find(&['?', '#', '/', '.'])
                    .map(|i| id_start + i)
                    .unwrap_or(url.len());
                let id = &url[id_start..id_end];
                if !id.is_empty() {
                    return Some(id.to_string());
                }
            }
        }

        // Extract from image.mux.com URLs (thumbnail)
        if url.contains("image.mux.com/") {
            if let Some(start) = url.find("image.mux.com/") {
                let id_start = start + 14;
                let id_end = url[id_start..]
                    .find(&['?', '#', '/'])
                    .map(|i| id_start + i)
                    .unwrap_or(url.len());
                let id = &url[id_start..id_end];
                if !id.is_empty() {
                    return Some(id.to_string());
                }
            }
        }

        // Extract from mux.com/videos/ URLs
        if url.contains("mux.com/videos/") {
            if let Some(start) = url.find("mux.com/videos/") {
                let id_start = start + 15;
                let id_end = url[id_start..]
                    .find(&['?', '#', '/'])
                    .map(|i| id_start + i)
                    .unwrap_or(url.len());
                let id = &url[id_start..id_end];
                if !id.is_empty() {
                    return Some(id.to_string());
                }
            }
        }

        None
    }

    fn build_youtube_embed_url(&self, video_id: &str) -> String {
        let mut params = Vec::<String>::new();

        // Autoplay (requires muted for most browsers)
        if self.autoplay {
            params.push("autoplay=1".to_string());
        }

        // Loop
        if self.loop_video {
            params.push("loop=1".to_string());
            // For looping, we need playlist parameter with the same video ID
            params.push(format!("playlist={}", video_id));
        }

        // Muted
        if self.muted || self.autoplay {
            // Autoplay usually requires muted
            params.push("mute=1".to_string());
        }

        // Controls
        if !self.controls {
            params.push("controls=0".to_string());
        }

        // Show title
        if !self.show_title {
            params.push("showinfo=0".to_string());
        }

        // Show branding
        if !self.show_branding {
            params.push("modestbranding=1".to_string());
        }

        // Start time
        if let Some(start) = self.start_time {
            if start > 0 {
                params.push(format!("start={}", start));
            }
        }

        // End time
        if let Some(end) = self.end_time {
            if end > 0 {
                params.push(format!("end={}", end));
            }
        }

        let query_string = if params.is_empty() {
            String::new()
        } else {
            format!("?{}", params.join("&"))
        };

        format!("https://www.youtube.com/embed/{}", video_id) + &query_string
    }

    fn build_vimeo_embed_url(&self, video_id: &str) -> String {
        let mut params = Vec::<String>::new();

        // Autoplay
        if self.autoplay {
            params.push("autoplay=1".to_string());
        }

        // Loop
        if self.loop_video {
            params.push("loop=1".to_string());
        }

        // Muted
        if self.muted || self.autoplay {
            params.push("muted=1".to_string());
        }

        // Controls
        if !self.controls {
            params.push("controls=0".to_string());
        }

        // Show branding
        if !self.show_branding {
            params.push("title=0".to_string());
            params.push("byline=0".to_string());
            params.push("portrait=0".to_string());
        }

        // Start time
        if let Some(start) = self.start_time {
            if start > 0 {
                params.push(format!("#t={}s", start));
            }
        }

        let query_string = if params.is_empty() {
            String::new()
        } else {
            format!("?{}", params.join("&"))
        };

        format!("https://player.vimeo.com/video/{}", video_id) + &query_string
    }

    fn build_mux_player_html(&self, playback_id: &str) -> String {
        // Mux Player uses web component, so we need to include the script
        // and use the mux-player element with attributes

        let mut player_attrs = vec![r#"stream-type="on-demand""#.to_string()];

        // Use playback-token if signed token is provided, otherwise use playback-id
        if !self.mux_token.is_empty() {
            player_attrs.push(format!(
                r#"playback-token="{}""#,
                escape_attr(&self.mux_token)
            ));
        } else {
            player_attrs.push(format!(r#"playback-id="{}""#, escape_attr(playback_id)));
        }

        // Autoplay
        if self.autoplay {
            player_attrs.push(r#"autoplay=""#.to_string());
        }

        // Loop
        if self.loop_video {
            player_attrs.push(r#"loop=""#.to_string());
        }

        // Muted
        if self.muted || self.autoplay {
            player_attrs.push(r#"muted=""#.to_string());
        }

        // Controls
        if !self.controls {
            player_attrs.push(r#"controls="false""#.to_string());
        }

        // Start time
        if let Some(start) = self.start_time {
            if start > 0 {
                player_attrs.push(format!(r#"start-time="{}""#, start));
            }
        }

        // Poster
        if !self.poster.is_empty() {
            player_attrs.push(format!(r#"poster="{}""#, escape_attr(&self.poster)));
        }

        let player_attrs_str = player_attrs.join(" ");

        // Generate HTML with script and mux-player element
        format!(
            r#"<script type="module" src="https://cdn.jsdelivr.net/npm/@mux/mux-player@latest"></script><mux-player {}></mux-player>"#,
            player_attrs_str
        )
    }

    fn get_aspect_ratio_padding(&self) -> String {
        match self.aspect_ratio.as_str() {
            "4:3" => "75%",       // 3/4 = 0.75
            "1:1" => "100%",      // 1/1 = 1.0
            "21:9" => "42.857%",  // 9/21 ≈ 0.42857
            "9:16" => "177.778%", // 16/9 ≈ 1.77778
            _ => "56.25%",        // 16:9 default (9/16 = 0.5625)
        }
        .to_string()
    }
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let video: VideoEmbedData = match serde_json::from_str(&data) {
            Ok(v) => v,
            Err(_) => {
                // Error state
                let error_classes = ClassBuilder::new("video-embed")
                    .add("video-embed--error")
                    .build();
                return format!(
                    r#"<div class="{}"><p>Error: Invalid video data</p></div>"#,
                    escape_attr(&error_classes)
                );
            }
        };

        let align = if video.align.is_empty() {
            "center"
        } else {
            &video.align
        };

        // Build the shared layout styles before resolving a provider so an
        // empty block can render as a useful, correctly sized placeholder.
        let mut style =
            StyleBuilder::new().var("--video-aspect-padding", &video.get_aspect_ratio_padding());

        if let Some(size) = video.size {
            if size > 0 {
                style = style.var("--video-size", &format!("{}%", size.min(100)));
            }
        }

        if let Some(w) = video.width {
            if w > 0 {
                style = style.var("--video-width", &format!("{}px", w));
            }
        }

        if let Some(h) = video.height {
            if h > 0 {
                style = style.var("--video-height", &format!("{}px", h));
            }
        }

        if !video.poster.is_empty() {
            style = style.var(
                "--video-poster",
                &format!("url({})", escape_attr(&video.poster)),
            );
        }

        if !video.max_width.is_empty() {
            style = style.var("--video-max-width", &video.max_width);
        }

        if !video.margin_top.is_empty() && video.margin_top != "none" {
            style = style.var("--video-mt", &spacing_to_css(&video.margin_top));
        }
        if !video.margin_bottom.is_empty() && video.margin_bottom != "none" {
            style = style.var("--video-mb", &spacing_to_css(&video.margin_bottom));
        }

        let style_attr = style.build_attr();

        if video.url.trim().is_empty() {
            let placeholder_classes = ClassBuilder::new("video-embed")
                .add("video-embed--placeholder")
                .add_if(align == "left", "video-embed--left")
                .add_if(align == "center", "video-embed--center")
                .add_if(align == "right", "video-embed--right")
                .build();
            let placeholder = r#"<div class="video-embed__wrapper"><div class="video-embed__placeholder" role="img" aria-label="Video placeholder"><div class="video-embed__placeholder-play" aria-hidden="true"><span></span></div></div></div>"#;
            return format!(
                r#"<div class="{}"{}>{}</div>"#,
                escape_attr(&placeholder_classes),
                style_attr,
                video.render_content(placeholder)
            );
        }

        let provider = video.detect_provider();

        let (embed_content, provider_class) = match &provider {
            VideoProvider::YouTube(id) => {
                let url = video.build_youtube_embed_url(id);
                let iframe = format!(
                    r#"<iframe class="video-embed__iframe" src="{}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen title="YouTube video player"></iframe>"#,
                    escape_attr(&url)
                );
                (iframe, "video-embed--youtube")
            }
            VideoProvider::Vimeo(id) => {
                let url = video.build_vimeo_embed_url(id);
                let iframe = format!(
                    r#"<iframe class="video-embed__iframe" src="{}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen title="Vimeo video player"></iframe>"#,
                    escape_attr(&url)
                );
                (iframe, "video-embed--vimeo")
            }
            VideoProvider::Mux(id) => {
                let player_html = video.build_mux_player_html(id);
                (player_html, "video-embed--mux")
            }
            VideoProvider::Unknown => {
                let error_classes = ClassBuilder::new("video-embed")
                    .add("video-embed--error")
                    .add_if(align == "left", "video-embed--left")
                    .add_if(align == "center", "video-embed--center")
                    .add_if(align == "right", "video-embed--right")
                    .build();
                let error = r#"<p>Error: Cannot detect video provider. Make sure the URL is from YouTube, Vimeo, or Mux.</p>"#;
                return format!(
                    r#"<div class="{}"{}>{}</div>"#,
                    escape_attr(&error_classes),
                    style_attr,
                    video.render_content(error)
                );
            }
        };

        // ── Classes ──────────────────────────────────────────────────────
        let classes = ClassBuilder::new("video-embed")
            .add(provider_class)
            .add_if(align == "left", "video-embed--left")
            .add_if(align == "center", "video-embed--center")
            .add_if(align == "right", "video-embed--right")
            .add_if(video.autoplay, "video-embed--autoplay")
            .add_if(video.loop_video, "video-embed--loop")
            .add_if(video.muted, "video-embed--muted")
            .add_if(!video.controls, "video-embed--no-controls")
            .add_if(!video.poster.is_empty(), "video-embed--has-poster")
            .add_if(
                !video.custom_class.is_empty(),
                &escape_attr(&video.custom_class),
            )
            .build();

        let wrapper = format!(
            r#"<div class="video-embed__wrapper">{}</div>"#,
            embed_content
        );

        format!(
            r#"<div class="{}"{}>{}</div>"#,
            escape_attr(&classes),
            style_attr,
            video.render_content(&wrapper)
        )
    }
}

bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod tests {
    use super::*;

    fn render_with_text(position: &str) -> String {
        <Component as Guest>::render(
            format!(
                r#"{{
                    "text_position": "{position}",
                    "text_above": "<p>Above copy</p>",
                    "text_below": "<p>Below copy</p>"
                }}"#
            ),
            String::new(),
        )
    }

    #[test]
    fn renders_text_above_video() {
        let html = render_with_text("above");

        assert!(html.contains("Above copy"));
        assert!(!html.contains("Below copy"));
        assert!(
            html.find("Above copy").unwrap() < html.find("video-embed__wrapper").unwrap()
        );
    }

    #[test]
    fn renders_text_below_video() {
        let html = render_with_text("below");

        assert!(!html.contains("Above copy"));
        assert!(html.contains("Below copy"));
        assert!(
            html.find("video-embed__wrapper").unwrap() < html.find("Below copy").unwrap()
        );
    }

    #[test]
    fn renders_text_on_both_sides_of_video() {
        let html = render_with_text("both");
        let wrapper = html.find("video-embed__wrapper").unwrap();

        assert!(html.find("Above copy").unwrap() < wrapper);
        assert!(wrapper < html.find("Below copy").unwrap());
    }

    #[test]
    fn renders_player_placeholder_when_url_is_empty() {
        let html = <Component as Guest>::render("{}".to_string(), String::new());

        assert!(html.contains("video-embed--placeholder"));
        assert!(html.contains("video-embed__placeholder-play"));
        assert!(html.contains("aria-label=\"Video placeholder\""));
    }
}
