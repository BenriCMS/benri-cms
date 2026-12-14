use axum::{
    body::Body,
    extract::{Multipart, Path, Query, State},
    http::{StatusCode, header},
    response::{IntoResponse, Json, Response},
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::RwLock;
use tracing::Instrument;

use crate::AppState;

const SITE_NAVIGATION_SETTING: &str = "site_navigation";
pub(crate) const SITE_FOOTER_SETTING: &str = "site_footer_block";
pub(crate) const INSTALLED_OPTIONAL_PLUGINS_SETTING: &str = "installed_optional_plugins";
pub(crate) const DISABLED_OPTIONAL_PLUGINS_SETTING: &str = "disabled_optional_plugins";
const OPTIONAL_PLUGIN_VERSIONS_SETTING: &str = "optional_plugin_versions";
pub(crate) const COOKIE_CONSENT_SETTING: &str = "plugin.cookie-consent.settings";
pub(crate) const CONSENT_INTEGRATIONS_SETTING: &str = "plugin.cookie-consent.integrations";
pub(crate) const SEO_SETTING: &str = "plugin.seo.settings";
pub(crate) const PUBLIC_SITE_URL_SETTING: &str = "site.public_url";
pub(crate) const THEME_COLOR_OVERRIDES_SETTING: &str = "theme_color_overrides";
pub(crate) const THEME_SITE_FONT_SETTING: &str = "theme_site_font";
pub(crate) const THEME_CUSTOM_FONT_SETTING: &str = "theme_custom_font";
pub(crate) const SITE_DATE_DISPLAY_SETTING: &str = "site_date_display";
pub(crate) const GOOGLE_FONTS_URL: &str = "https://fonts.googleapis.com/css2?family=BioRhyme:wght@400;600;700&family=Bricolage+Grotesque:wght@400;600;700&family=Figtree:wght@400;600;700&family=Fira+Code:wght@400;600;700&family=Geist+Mono:wght@400;600;700&family=Geom:wght@400;600;700&family=IBM+Plex+Sans:wght@400;600;700&family=Instrument+Serif&family=Inter:wght@400;600;700&family=Lato:wght@400;700&family=Libre+Franklin:wght@400;600;700&family=Marcellus&family=Montserrat:wght@400;600;700&family=Neuton:wght@400;700&family=Newsreader:wght@400;600;700&family=Open+Sans:wght@400;600;700&family=Playfair+Display:wght@400;600;700&family=Roboto:wght@400;600;700&family=Source+Code+Pro:wght@400;600;700&family=Unbounded:wght@400;600;700&family=Zalando+Sans:wght@400;600;700&display=swap";

const RICH_TEXT_FONT_CSS: &str = r#"
.ql-font-arial{font-family:Arial,Helvetica,sans-serif}
.ql-font-arial-black{font-family:"Arial Black",Gadget,sans-serif}
.ql-font-comic-sans{font-family:"Comic Sans MS",cursive}
.ql-font-courier{font-family:"Courier New",Courier,monospace}
.ql-font-georgia{font-family:Georgia,serif}
.ql-font-helvetica{font-family:Helvetica,Arial,sans-serif}
.ql-font-impact{font-family:Impact,Charcoal,sans-serif}
.ql-font-lucida-console{font-family:"Lucida Console",Monaco,monospace}
.ql-font-tahoma{font-family:Tahoma,Geneva,sans-serif}
.ql-font-times{font-family:"Times New Roman",Times,serif}
.ql-font-trebuchet{font-family:"Trebuchet MS",Helvetica,sans-serif}
.ql-font-verdana{font-family:Verdana,Geneva,sans-serif}
.ql-font-roboto{font-family:"Roboto",sans-serif}
.ql-font-open-sans{font-family:"Open Sans",sans-serif}
.ql-font-lato{font-family:"Lato",sans-serif}
.ql-font-source-code{font-family:"Source Code Pro",monospace}
.ql-font-fira-code{font-family:"Fira Code",monospace}
.ql-font-inter{font-family:"Inter",system-ui,sans-serif}
.ql-font-figtree{font-family:"Figtree",system-ui,sans-serif}
.ql-font-instrument-serif{font-family:"Instrument Serif",Georgia,serif}
.ql-font-bricolage-grotesque{font-family:"Bricolage Grotesque",system-ui,sans-serif}
.ql-font-newsreader{font-family:"Newsreader",Georgia,serif}
.ql-font-geist-mono{font-family:"Geist Mono",ui-monospace,monospace}
.ql-font-zalando-sans{font-family:"Zalando Sans",system-ui,sans-serif}
.ql-font-geom{font-family:"Geom",system-ui,sans-serif}
.ql-font-marcellus{font-family:"Marcellus",Georgia,serif}
.ql-font-unbounded{font-family:"Unbounded",system-ui,sans-serif}
.ql-font-montserrat{font-family:"Montserrat",system-ui,sans-serif}
.ql-font-ibm-plex-sans{font-family:"IBM Plex Sans",system-ui,sans-serif}
.ql-font-biorhyme{font-family:"BioRhyme",Georgia,serif}
.ql-font-neuton{font-family:"Neuton",Georgia,serif}
.ql-font-libre-franklin{font-family:"Libre Franklin",system-ui,sans-serif}
.ql-font-playfair-display{font-family:"Playfair Display",Georgia,serif}
"#;

fn merge_color_values(base: &Value, overrides: Option<&Value>) -> Value {
    let mut merged = base.as_object().cloned().unwrap_or_default();
    if let Some(values) = overrides.and_then(Value::as_object) {
        for (key, value) in values {
            if value.is_string() {
                merged.insert(key.clone(), value.clone());
            }
        }
    }
    Value::Object(merged)
}

fn is_safe_css_color(value: &str) -> bool {
    !value.is_empty()
        && !value
            .chars()
            .any(|c| matches!(c, ';' | '{' | '}' | '\n' | '\r'))
}

pub(crate) fn site_appearance_css(
    colors: Option<&Value>,
    font: Option<&str>,
    custom_font: Option<&Value>,
) -> String {
    let mut css = String::new();
    if let Some(custom) = custom_font.and_then(Value::as_object) {
        let family = custom.get("family").and_then(Value::as_str);
        let source = custom.get("source").and_then(Value::as_str);
        let url = custom.get("url").and_then(Value::as_str);
        let format = custom.get("format").and_then(Value::as_str);
        if source == Some("upload") {
            if let (Some(family), Some(url), Some(format)) = (family, url, format) {
                css.push_str(&format!(
                    "@font-face{{font-family:'{}';src:url('{}') format('{}');font-display:swap;font-style:normal;font-weight:100 900;}}\n",
                    family, url, format
                ));
            }
        }
    }
    css.push_str(":root {\n");
    if let Some(values) = colors.and_then(Value::as_object) {
        for (key, value) in values {
            if let Some(value) = value.as_str().filter(|value| is_safe_css_color(value)) {
                if key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                    css.push_str(&format!(
                        "  --theme-{}: {};\n",
                        key.replace('_', "-"),
                        value
                    ));
                }
            }
        }
    }
    let custom_family = custom_font
        .and_then(Value::as_object)
        .and_then(|font| font.get("family"))
        .and_then(Value::as_str);
    let font_stack = match custom_family {
        Some(family) => Some(format!("'{}', system-ui, sans-serif", family)),
        None => match font {
            Some("inter") => Some("'Inter', system-ui, sans-serif"),
            Some("montserrat") => Some("'Montserrat', system-ui, sans-serif"),
            Some("playfair_display") => Some("'Playfair Display', Georgia, serif"),
            Some("figtree") => Some("'Figtree', system-ui, sans-serif"),
            Some("instrument_serif") => Some("'Instrument Serif', Georgia, serif"),
            Some("bricolage_grotesque") => Some("'Bricolage Grotesque', system-ui, sans-serif"),
            Some("outfit") => Some("'Outfit', system-ui, sans-serif"),
            Some("newsreader") => Some("'Newsreader', Georgia, serif"),
            Some("geist_mono") => Some("'Geist Mono', ui-monospace, monospace"),
            Some("zalando_sans") => Some("'Zalando Sans', system-ui, sans-serif"),
            Some("geom") => Some("'Geom', system-ui, sans-serif"),
            Some("marcellus") => Some("'Marcellus', Georgia, serif"),
            Some("unbounded") => Some("'Unbounded', system-ui, sans-serif"),
            Some("ibm_plex_sans") => Some("'IBM Plex Sans', system-ui, sans-serif"),
            Some("biorhyme") => Some("'BioRhyme', Georgia, serif"),
            Some("neuton") => Some("'Neuton', Georgia, serif"),
            Some("libre_franklin") => Some("'Libre Franklin', system-ui, sans-serif"),
            Some("raleway") => Some("'Raleway', system-ui, sans-serif"),
            _ => None,
        }
        .map(str::to_string),
    };
    if let Some(font_stack) = font_stack {
        css.push_str(&format!("  --theme-font-heading: {};\n", font_stack));
        css.push_str(&format!("  --theme-font-body: {};\n", font_stack));
    }
    css.push_str("  font-family: var(--theme-font-body);\n");
    css.push_str("}\n");
    css.push_str(
        ":where(body){font-family:var(--theme-font-body)}\n\
         :where(h1,h2,h3,h4,h5,h6){font-family:var(--theme-font-heading)}\n\
         :where(button,input,textarea,select,option){font-family:inherit}\n",
    );
    css.push_str(RICH_TEXT_FONT_CSS);
    css
}

fn font_catalog_import() -> String {
    format!("@import url('{}');\n", GOOGLE_FONTS_URL)
}

fn google_font_url(custom_font: Option<&Value>) -> Option<String> {
    let custom = custom_font?.as_object()?;
    if custom.get("source")?.as_str()? != "google" {
        return None;
    }
    let family = custom.get("family")?.as_str()?;
    let query = family
        .chars()
        .map(|c| if c == ' ' { '+' } else { c })
        .collect::<String>();
    Some(format!(
        "https://fonts.googleapis.com/css2?family={}&display=swap",
        query
    ))
}

/// Pagination query parameters
#[derive(Debug, Deserialize, Default)]
pub struct PaginationParams {
    pub limit: Option<u32>,
    pub offset: Option<u32>,
}

// Cache for minified static CSS files (path -> minified content)
// Limited to 100 entries to prevent memory growth
static CSS_FILE_CACHE: std::sync::LazyLock<RwLock<HashMap<String, String>>> =
    std::sync::LazyLock::new(|| RwLock::new(HashMap::new()));

// Cache for generated theme CSS (theme_id -> css content)
static THEME_CSS_CACHE: std::sync::LazyLock<RwLock<HashMap<String, String>>> =
    std::sync::LazyLock::new(|| RwLock::new(HashMap::new()));

/// Drop assembled theme styles after filesystem hot reload.
pub(crate) fn invalidate_theme_css_cache() {
    if let Ok(mut cache) = THEME_CSS_CACHE.write() {
        cache.clear();
    }
}

// Minifier for static CSS files
static CSS_MINIFIER: std::sync::LazyLock<mni::Minifier> =
    std::sync::LazyLock::new(|| mni::Minifier::new(mni::MinifyOptions::production()));

const MAX_CSS_CACHE_ENTRIES: usize = 100;
const MAX_IMAGE_UPLOAD_BYTES: usize = 20 * 1024 * 1024;
const MAX_FONT_UPLOAD_BYTES: usize = 10 * 1024 * 1024;

pub async fn upload_media(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    while let Some(field) = multipart.next_field().await.map_err(|error| {
        tracing::warn!("Failed to read media upload: {}", error);
        upload_error(StatusCode::BAD_REQUEST, "Invalid upload request")
    })? {
        if field.name() != Some("file") {
            continue;
        }

        let bytes = field.bytes().await.map_err(|error| {
            tracing::warn!("Failed to read uploaded file: {}", error);
            upload_error(StatusCode::BAD_REQUEST, "Could not read uploaded file")
        })?;

        if bytes.is_empty() {
            return Err(upload_error(
                StatusCode::BAD_REQUEST,
                "The selected file is empty",
            ));
        }
        if bytes.len() > MAX_IMAGE_UPLOAD_BYTES {
            return Err(upload_error(
                StatusCode::PAYLOAD_TOO_LARGE,
                "Images must be 20 MB or smaller",
            ));
        }

        let (extension, content_type) = detect_image_type(&bytes).ok_or_else(|| {
            upload_error(
                StatusCode::UNSUPPORTED_MEDIA_TYPE,
                "Choose a PNG, JPEG, WebP, GIF, SVG, or ICO image",
            )
        })?;
        let filename = format!("{}.{}", uuid::Uuid::new_v4(), extension);
        let destination = state.uploads_dir.join(&filename);

        tokio::fs::write(&destination, &bytes)
            .await
            .map_err(|error| {
                tracing::error!("Failed to save uploaded image: {}", error);
                upload_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "Could not save the uploaded image",
                )
            })?;

        return Ok(Json(json!({
            "url": format!("/uploads/{}", filename),
            "filename": filename,
            "content_type": content_type,
            "size": bytes.len(),
        })));
    }

    Err(upload_error(
        StatusCode::BAD_REQUEST,
        "No image file was provided",
    ))
}

pub async fn list_media(State(state): State<AppState>) -> Result<Json<Value>, StatusCode> {
    let sources = crate::media::load_sources(&*state.content_db, &*state.settings_db).map_err(|error| {
        tracing::error!("Failed to load media references: {}", error);
        StatusCode::INTERNAL_SERVER_ERROR
    })?;
    let mut entries = tokio::fs::read_dir(&*state.uploads_dir)
        .await
        .map_err(|error| {
            tracing::error!("Failed to read uploads directory: {}", error);
            StatusCode::INTERNAL_SERVER_ERROR
        })?;

    let mut items = Vec::new();
    while let Some(entry) = entries.next_entry().await.map_err(|error| {
        tracing::error!("Failed to read upload entry: {}", error);
        StatusCode::INTERNAL_SERVER_ERROR
    })? {
        let file_type = entry
            .file_type()
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        if !file_type.is_file() {
            continue;
        }

        let filename = entry.file_name().to_string_lossy().to_string();
        let Some(content_type) = content_type_for_filename(&filename) else {
            continue;
        };
        if !content_type.starts_with("image/") {
            continue;
        }

        let metadata = entry.metadata().await.ok();
        items.push(json!({
            "url": format!("/uploads/{}", filename),
            "filename": filename,
            "content_type": content_type,
            "size": metadata.as_ref().map(|meta| meta.len()).unwrap_or(0),
            "usage": crate::media::usage_for(&sources, &filename),
            "modified": metadata
                .and_then(|meta| meta.modified().ok())
                .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|duration| duration.as_secs())
                .unwrap_or(0)
        }));
    }

    items.sort_by(|a, b| {
        b.get("modified")
            .and_then(Value::as_u64)
            .cmp(&a.get("modified").and_then(Value::as_u64))
    });

    Ok(Json(json!({ "items": items })))
}

/// Remove only unused uploaded images. References are rechecked at deletion time.
pub async fn delete_media(
    State(state): State<AppState>,
    Path(filename): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<Value>)> {
    if !crate::media::valid_image_filename(&filename)
        || !content_type_for_filename(&filename).is_some_and(|kind| kind.starts_with("image/"))
    {
        return Err(upload_error(StatusCode::BAD_REQUEST, "Invalid image filename"));
    }
    let _publication_guard = crate::responsive_media::lock_original(&state.uploads_dir, &filename)
        .await.map_err(|_| upload_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not lock image cleanup"))?;
    let path = state.uploads_dir.join(&filename);
    // Retry derivative cleanup even when an earlier request removed the original.
    match tokio::fs::symlink_metadata(&path).await {
        Ok(metadata) if !metadata.file_type().is_file() => {
            return Err(upload_error(StatusCode::BAD_REQUEST, "Invalid image file"));
        }
        Ok(_) => {},
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {},
        Err(_) => return Err(upload_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not read the image")),
    }
    let sources = crate::media::load_sources(&*state.content_db, &*state.settings_db).map_err(|error| {
        tracing::error!("Failed to check image references: {}", error);
        upload_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not check image usage")
    })?;
    let usage = crate::media::usage_for(&sources, &filename);
    if !usage.is_empty() {
        return Err((StatusCode::CONFLICT, Json(json!({
            "error": "This image is still in use. Remove its references before deleting it.",
            "usage": usage,
        }))));
    }
    let uploads = state.uploads_dir.clone();
    // The task retains the publication lock if the HTTP caller disconnects.
    // Clean variants first so a failure leaves the original available to retry.
    tokio::spawn(async move {
        let _publication_guard = _publication_guard;
        crate::responsive_media::delete_variants(&uploads, &filename).await?;
        match tokio::fs::remove_file(path).await {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(error) => Err(error),
        }
    }).await
        .map_err(|_| upload_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not finish image cleanup"))?
        .map_err(|error| {
            tracing::error!("Could not delete image and variants: {}", error);
            upload_error(StatusCode::INTERNAL_SERVER_ERROR, "Could not remove image variants; retry deletion")
        })?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn serve_uploaded_media(
    State(state): State<AppState>,
    Path(filename): Path<String>,
    Query(query): Query<crate::responsive_media::ImageQuery>,
) -> Result<Response, StatusCode> {
    if let Some(response) = crate::responsive_media::response(&state.uploads_dir, &filename, &query).await? {
        return Ok(response);
    }
    if filename.is_empty()
        || !filename
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'.')
    {
        return Err(StatusCode::BAD_REQUEST);
    }

    let content_type = content_type_for_filename(&filename).ok_or(StatusCode::NOT_FOUND)?;
    let path = state.uploads_dir.join(&filename);
    let bytes = tokio::fs::read(path)
        .await
        .map_err(|_| StatusCode::NOT_FOUND)?;

    Ok((
        [
            (header::CONTENT_TYPE, content_type),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
        ],
        Body::from(bytes),
    )
        .into_response())
}

fn upload_error(status: StatusCode, message: &str) -> (StatusCode, Json<Value>) {
    (status, Json(json!({ "error": message })))
}

fn detect_image_type(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some(("png", "image/png"))
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        Some(("jpg", "image/jpeg"))
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some(("gif", "image/gif"))
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some(("webp", "image/webp"))
    } else if bytes.len() >= 22 && bytes.starts_with(b"\x00\x00\x01\x00") && u16::from_le_bytes([bytes[4], bytes[5]]) > 0 {
        Some(("ico", "image/x-icon"))
    } else if String::from_utf8_lossy(&bytes[..bytes.len().min(512)]).contains("<svg") {
        Some(("svg", "image/svg+xml"))
    } else {
        None
    }
}

fn content_type_for_filename(filename: &str) -> Option<&'static str> {
    match filename.rsplit('.').next()? {
        "png" => Some("image/png"),
        "jpg" => Some("image/jpeg"),
        "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        "ico" => Some("image/x-icon"),
        "woff2" => Some("font/woff2"),
        "woff" => Some("font/woff"),
        "ttf" => Some("font/ttf"),
        "otf" => Some("font/otf"),
        _ => None,
    }
}

fn valid_font_family(family: &str) -> bool {
    let trimmed = family.trim();
    !trimmed.is_empty()
        && trimmed.len() <= 80
        && trimmed
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_'))
}

fn detect_font_type(bytes: &[u8]) -> Option<(&'static str, &'static str, &'static str)> {
    if bytes.starts_with(b"wOF2") {
        Some(("woff2", "font/woff2", "woff2"))
    } else if bytes.starts_with(b"wOFF") {
        Some(("woff", "font/woff", "woff"))
    } else if bytes.starts_with(b"\x00\x01\x00\x00") || bytes.starts_with(b"true") {
        Some(("ttf", "font/ttf", "truetype"))
    } else if bytes.starts_with(b"OTTO") {
        Some(("otf", "font/otf", "opentype"))
    } else {
        None
    }
}

// Theme endpoints
pub async fn list_themes(State(state): State<AppState>) -> Result<Json<Value>, StatusCode> {
    let themes = state.theme_registry.list_themes_full().await;
    let active_id = state.theme_registry.get_active_theme_id().await;

    Ok(Json(json!({
        "themes": themes,
        "active_theme_id": active_id,
    })))
}

pub async fn get_theme(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    match state.theme_registry.get_theme(&id).await {
        Some(theme) => {
            let active_id = state.theme_registry.get_active_theme_id().await;
            let mut response = theme.to_api_response();
            if let Some(obj) = response.as_object_mut() {
                obj.insert(
                    "is_active".to_string(),
                    json!(active_id.as_deref() == Some(id.as_str())),
                );
            }
            Ok(Json(response))
        }
        None => Err(StatusCode::NOT_FOUND),
    }
}

pub async fn set_active_theme(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    match state.theme_registry.set_active_theme(&id).await {
        Ok(_) => {
            // Persist to database
            if let Err(e) = state.settings_db.set_setting("active_theme", &id) {
                tracing::warn!("Failed to persist active theme setting: {}", e);
            }

            // Invalidate theme CSS cache
            if let Ok(mut cache) = THEME_CSS_CACHE.write() {
                cache.clear();
                tracing::debug!("Theme CSS cache cleared after theme change");
            }

            // Invalidate page render cache (pages contain inline theme CSS)
            state.renderer.invalidate_cache();
            tracing::debug!("Page render cache invalidated after theme change");

            Ok(Json(json!({ "active_theme_id": id })))
        }
        Err(e) => {
            tracing::error!("Failed to set active theme: {}", e);
            Err(StatusCode::NOT_FOUND)
        }
    }
}

pub async fn get_theme_css(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<axum::response::Response, StatusCode> {
    use axum::http::header;
    use axum::response::IntoResponse;

    let cache_key = format!("{}|{id}", state.theme_registry.revision());

    // Try cache first
    if let Ok(cache) = THEME_CSS_CACHE.read() {
        if let Some(cached_css) = cache.get(&cache_key) {
            return Ok((
                [
                    (header::CONTENT_TYPE, "text/css"),
                    (header::CACHE_CONTROL, "public, max-age=3600"),
                ],
                cached_css.clone(),
            )
                .into_response());
        }
    }

    match state.theme_registry.get_theme(&id).await {
        Some(theme) => {
            // Get all plugin IDs that might be used
            let all_plugins: Vec<String> = state
                .plugin_registry
                .list_plugins()
                .await
                .into_iter()
                .map(|(plugin_id, _, _)| plugin_id)
                .collect();
            let plugin_refs: Vec<&str> = all_plugins.iter().map(|s| s.as_str()).collect();

            let css = theme.get_full_css(&plugin_refs);

            // Cache the result
            if let Ok(mut cache) = THEME_CSS_CACHE.write() {
                if cache.len() >= MAX_CSS_CACHE_ENTRIES {
                    cache.clear(); // Simple eviction
                }
                cache.insert(cache_key, css.clone());
            }

            Ok((
                [
                    (header::CONTENT_TYPE, "text/css"),
                    (header::CACHE_CONTROL, "public, max-age=3600"),
                ],
                css,
            )
                .into_response())
        }
        None => Err(StatusCode::NOT_FOUND),
    }
}

pub async fn get_active_theme_css(
    State(state): State<AppState>,
) -> Result<axum::response::Response, StatusCode> {
    use axum::http::header;
    use axum::response::IntoResponse;

    let active_id = state.theme_registry.get_active_theme_id().await;
    let theme_revision = state.theme_registry.revision();
    let colors_raw = state
        .settings_db
        .get_setting(THEME_COLOR_OVERRIDES_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let font_raw = state
        .settings_db
        .get_setting(THEME_SITE_FONT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let custom_font_raw = state
        .settings_db
        .get_setting(THEME_CUSTOM_FONT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let cache_key = format!(
        "{theme_revision}|{}|{}|{}|{}",
        active_id.clone().unwrap_or_else(|| "_none_".to_string()),
        colors_raw.as_deref().unwrap_or(""),
        font_raw.as_deref().unwrap_or(""),
        custom_font_raw.as_deref().unwrap_or("")
    );

    // Try cache first
    if let Ok(cache) = THEME_CSS_CACHE.read() {
        if let Some(cached_css) = cache.get(&cache_key) {
            return Ok((
                [
                    (header::CONTENT_TYPE, "text/css"),
                    (header::CACHE_CONTROL, "private, no-store"),
                ],
                cached_css.clone(),
            )
                .into_response());
        }
    }

    match state.theme_registry.get_active_theme().await {
        Some(theme) => {
            // Get all plugin IDs
            let all_plugins: Vec<String> = state
                .plugin_registry
                .list_plugins()
                .await
                .into_iter()
                .map(|(id, _, _)| id)
                .collect();
            let plugin_refs: Vec<&str> = all_plugins.iter().map(|s| s.as_str()).collect();

            let mut css = font_catalog_import();
            css.push_str(&theme.get_full_css(&plugin_refs));
            let colors = colors_raw
                .as_ref()
                .and_then(|raw| serde_json::from_str::<Value>(raw).ok());
            let font = font_raw
                .as_ref()
                .and_then(|raw| serde_json::from_str::<String>(raw).ok());
            let custom_font = custom_font_raw
                .as_ref()
                .and_then(|raw| serde_json::from_str::<Value>(raw).ok());
            if let Some(url) = google_font_url(custom_font.as_ref()) {
                css.insert_str(0, &format!("@import url('{}');\n", url));
            }
            css.push_str(&site_appearance_css(
                colors.as_ref(),
                font.as_deref(),
                custom_font.as_ref(),
            ));

            // Cache the result
            if let Ok(mut cache) = THEME_CSS_CACHE.write() {
                if cache.len() >= MAX_CSS_CACHE_ENTRIES {
                    cache.clear();
                }
                cache.insert(cache_key, css.clone());
            }

            Ok((
                [
                    (header::CONTENT_TYPE, "text/css"),
                    (header::CACHE_CONTROL, "private, no-store"),
                ],
                css,
            )
                .into_response())
        }
        None => {
            // Return empty CSS if no theme is active
            Ok(([(header::CONTENT_TYPE, "text/css")], String::new()).into_response())
        }
    }
}

pub async fn get_page_plugin_css(
    State(state): State<AppState>,
) -> Result<axum::response::Response, StatusCode> {
    use axum::http::header;
    use axum::response::IntoResponse;

    let theme_revision = state.theme_registry.revision();
    let colors_raw = state
        .settings_db
        .get_setting(THEME_COLOR_OVERRIDES_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let font_raw = state
        .settings_db
        .get_setting(THEME_SITE_FONT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let custom_font_raw = state
        .settings_db
        .get_setting(THEME_CUSTOM_FONT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let active_theme_id = state
        .theme_registry
        .get_active_theme_id()
        .await
        .unwrap_or_else(|| "_none_".to_string());
    let cache_key = format!(
        "_page_plugin_css_{theme_revision}|{}|{}|{}|{}",
        active_theme_id,
        colors_raw.as_deref().unwrap_or(""),
        font_raw.as_deref().unwrap_or(""),
        custom_font_raw.as_deref().unwrap_or("")
    );

    if let Ok(cache) = THEME_CSS_CACHE.read() {
        if let Some(cached_css) = cache.get(&cache_key) {
            return Ok((
                [
                    (header::CONTENT_TYPE, "text/css"),
                    (header::CACHE_CONTROL, "private, no-store"),
                ],
                cached_css.clone(),
            )
                .into_response());
        }
    }

    let all_plugins: Vec<String> = state
        .plugin_registry
        .list_plugins()
        .await
        .into_iter()
        .map(|(id, _, _)| id)
        .collect();
    let plugin_refs: Vec<&str> = all_plugins.iter().map(|s| s.as_str()).collect();

    let theme = state.theme_registry.get_active_theme().await;

    match theme {
        Some(theme) => {
            let mut css = font_catalog_import();
            let colors = colors_raw
                .as_ref()
                .and_then(|raw| serde_json::from_str::<Value>(raw).ok());
            let font = font_raw
                .as_ref()
                .and_then(|raw| serde_json::from_str::<String>(raw).ok());
            let custom_font = custom_font_raw
                .as_ref()
                .and_then(|raw| serde_json::from_str::<Value>(raw).ok());
            if let Some(url) = google_font_url(custom_font.as_ref()) {
                css.push_str(&format!("@import url('{}');\n", url));
            }
            css.push_str(RICH_TEXT_FONT_CSS);
            css.push_str(&theme.get_full_css(&plugin_refs));
            css.push_str(&site_appearance_css(
                colors.as_ref(),
                font.as_deref(),
                custom_font.as_ref(),
            ));

            if let Ok(mut cache) = THEME_CSS_CACHE.write() {
                if cache.len() >= MAX_CSS_CACHE_ENTRIES {
                    cache.clear();
                }
                cache.insert(cache_key, css.clone());
            }

            Ok((
                [
                    (header::CONTENT_TYPE, "text/css"),
                    (header::CACHE_CONTROL, "private, no-store"),
                ],
                css,
            )
                .into_response())
        }
        None => Ok(([(header::CONTENT_TYPE, "text/css")], String::new()).into_response()),
    }
}

pub async fn get_theme_config(State(state): State<AppState>) -> Result<Json<Value>, StatusCode> {
    match state.theme_registry.get_active_theme().await {
        Some(theme) => {
            let source_colors = serde_json::to_value(&theme.config.colors)
                .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
            let overrides = state
                .settings_db
                .get_setting(THEME_COLOR_OVERRIDES_SETTING)
                .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
            let site_font = state
                .settings_db
                .get_setting(THEME_SITE_FONT_SETTING)
                .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
                .and_then(|raw| serde_json::from_str::<String>(&raw).ok());
            let custom_font = state
                .settings_db
                .get_setting(THEME_CUSTOM_FONT_SETTING)
                .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
            let date_display = state
                .settings_db
                .get_setting(SITE_DATE_DISPLAY_SETTING)
                .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
                .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
                .unwrap_or_else(default_site_date_display);
            Ok(Json(json!({
                "id": theme.id,
                "name": theme.config.name,
                "colors": merge_color_values(&source_colors, overrides.as_ref()),
                "theme_source_colors": source_colors,
                "overrides": overrides,
                "fonts": theme.config.fonts,
                "spacing": theme.config.spacing,
                "site_font": site_font,
                "custom_font": custom_font,
                "date_display": date_display,
            })))
        }
        None => Ok(Json(json!({
            "id": null,
            "name": null,
            "colors": {},
            "fonts": {},
            "spacing": {},
            "site_font": null,
            "custom_font": null,
            "date_display": default_site_date_display(),
        }))),
    }
}

fn default_site_date_display() -> Value {
    json!({
        "format": "day-month-year",
        "show_time": false
    })
}

fn valid_site_date_format(format: &str) -> bool {
    matches!(
        format,
        "day-month-year" | "month-day-year" | "year-month-day"
    )
}

pub async fn put_site_date_display(
    State(state): State<AppState>,
    Json(display): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    let format = display
        .get("format")
        .and_then(Value::as_str)
        .unwrap_or("day-month-year");
    if !valid_site_date_format(format) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let show_time = display
        .get("show_time")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let normalized = json!({
        "format": format,
        "show_time": show_time
    });
    let raw = serde_json::to_string(&normalized).map_err(|_| StatusCode::BAD_REQUEST)?;
    state
        .settings_db
        .set_setting(SITE_DATE_DISPLAY_SETTING, &raw)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    state.renderer.invalidate_cache();
    Ok(Json(json!({ "ok": true, "date_display": normalized })))
}

pub async fn put_theme_color_overrides(
    State(state): State<AppState>,
    Json(colors): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    if !colors.is_object() {
        return Err(StatusCode::BAD_REQUEST);
    }
    if colors.as_object().is_some_and(|values| {
        values
            .values()
            .any(|value| value.as_str().is_none_or(|color| !is_safe_css_color(color)))
    }) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let theme = state.theme_registry.get_active_theme().await
        .ok_or(StatusCode::CONFLICT)?;
    let source = serde_json::to_value(&theme.config.colors)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let resolved_colors = merge_color_values(&source, Some(&colors));
    state
        .settings_db
        .apply_site_palette(&resolved_colors, Some(&colors))
        .map_err(|error| {
            if error.is::<crate::settings_repository::InvalidConsentPalette>() {
                StatusCode::BAD_REQUEST
            } else {
                StatusCode::INTERNAL_SERVER_ERROR
            }
        })?;
    if let Ok(mut cache) = THEME_CSS_CACHE.write() {
        cache.clear();
    }
    state.renderer.invalidate_cache();
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_theme_color_overrides(
    State(state): State<AppState>,
) -> Result<Json<Value>, StatusCode> {
    let theme = state.theme_registry.get_active_theme().await
        .ok_or(StatusCode::CONFLICT)?;
    let colors = serde_json::to_value(&theme.config.colors)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    state
        .settings_db
        .apply_site_palette(&colors, None)
        .map_err(|error| {
            if error.is::<crate::settings_repository::InvalidConsentPalette>() {
                StatusCode::BAD_REQUEST
            } else {
                StatusCode::INTERNAL_SERVER_ERROR
            }
        })?;
    if let Ok(mut cache) = THEME_CSS_CACHE.write() {
        cache.clear();
    }
    state.renderer.invalidate_cache();
    Ok(Json(json!({ "ok": true })))
}

pub async fn put_theme_site_font(
    State(state): State<AppState>,
    Json(font): Json<String>,
) -> Result<Json<Value>, StatusCode> {
    if !matches!(
        font.as_str(),
        "inter"
            | "montserrat"
            | "playfair_display"
            | "figtree"
            | "instrument_serif"
            | "bricolage_grotesque"
            | "outfit"
            | "newsreader"
            | "geist_mono"
            | "zalando_sans"
            | "geom"
            | "marcellus"
            | "unbounded"
            | "ibm_plex_sans"
            | "biorhyme"
            | "neuton"
            | "libre_franklin"
            | "raleway"
    ) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let raw = serde_json::to_string(&font).map_err(|_| StatusCode::BAD_REQUEST)?;
    state
        .settings_db
        .set_setting(THEME_SITE_FONT_SETTING, &raw)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    state
        .settings_db
        .delete_setting(THEME_CUSTOM_FONT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if let Ok(mut cache) = THEME_CSS_CACHE.write() {
        cache.clear();
    }
    state.renderer.invalidate_cache();
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_theme_site_font(
    State(state): State<AppState>,
) -> Result<Json<Value>, StatusCode> {
    state
        .settings_db
        .delete_setting(THEME_SITE_FONT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if let Ok(mut cache) = THEME_CSS_CACHE.write() {
        cache.clear();
    }
    state.renderer.invalidate_cache();
    Ok(Json(json!({ "ok": true })))
}

#[derive(Debug, Deserialize)]
pub struct GoogleFontRequest {
    family: String,
}

pub async fn put_google_font(
    State(state): State<AppState>,
    Json(body): Json<GoogleFontRequest>,
) -> Result<Json<Value>, StatusCode> {
    let family = body.family.trim();
    if !valid_font_family(family) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let font = json!({ "source": "google", "family": family });
    let raw = serde_json::to_string(&font).map_err(|_| StatusCode::BAD_REQUEST)?;
    state
        .settings_db
        .set_setting(THEME_CUSTOM_FONT_SETTING, &raw)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    state
        .settings_db
        .delete_setting(THEME_SITE_FONT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if let Ok(mut cache) = THEME_CSS_CACHE.write() {
        cache.clear();
    }
    state.renderer.invalidate_cache();
    Ok(Json(json!({ "ok": true })))
}

pub async fn upload_custom_font(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let mut family: Option<String> = None;
    let mut font_file: Option<(Vec<u8>, &'static str, &'static str, &'static str)> = None;

    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|_| upload_error(StatusCode::BAD_REQUEST, "Invalid font upload request"))?
    {
        match field.name() {
            Some("family") => {
                family = Some(field.text().await.map_err(|_| {
                    upload_error(StatusCode::BAD_REQUEST, "Could not read the font name")
                })?);
            }
            Some("file") => {
                let bytes = field.bytes().await.map_err(|_| {
                    upload_error(StatusCode::BAD_REQUEST, "Could not read the font file")
                })?;
                if bytes.is_empty() {
                    return Err(upload_error(
                        StatusCode::BAD_REQUEST,
                        "The font file is empty",
                    ));
                }
                if bytes.len() > MAX_FONT_UPLOAD_BYTES {
                    return Err(upload_error(
                        StatusCode::PAYLOAD_TOO_LARGE,
                        "Font files must be 10 MB or smaller",
                    ));
                }
                let (extension, content_type, format) =
                    detect_font_type(&bytes).ok_or_else(|| {
                        upload_error(
                            StatusCode::UNSUPPORTED_MEDIA_TYPE,
                            "Choose a WOFF2, WOFF, TTF, or OTF font file",
                        )
                    })?;
                font_file = Some((bytes.to_vec(), extension, content_type, format));
            }
            _ => {}
        }
    }

    let family = family.unwrap_or_default();
    if !valid_font_family(&family) {
        return Err(upload_error(
            StatusCode::BAD_REQUEST,
            "Enter a valid font family name",
        ));
    }
    let (bytes, extension, content_type, format) = font_file
        .ok_or_else(|| upload_error(StatusCode::BAD_REQUEST, "No font file was provided"))?;
    let filename = format!("{}.{}", uuid::Uuid::new_v4(), extension);
    tokio::fs::write(state.uploads_dir.join(&filename), &bytes)
        .await
        .map_err(|_| {
            upload_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not save the uploaded font",
            )
        })?;
    let font = json!({
        "source": "upload",
        "family": family.trim(),
        "url": format!("/uploads/{}", filename),
        "format": format,
    });
    let raw = serde_json::to_string(&font).map_err(|_| {
        upload_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not save font settings",
        )
    })?;
    state
        .settings_db
        .set_setting(THEME_CUSTOM_FONT_SETTING, &raw)
        .map_err(|_| {
            upload_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not save font settings",
            )
        })?;
    state
        .settings_db
        .delete_setting(THEME_SITE_FONT_SETTING)
        .map_err(|_| {
            upload_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not save font settings",
            )
        })?;
    if let Ok(mut cache) = THEME_CSS_CACHE.write() {
        cache.clear();
    }
    state.renderer.invalidate_cache();
    Ok(Json(json!({
        "ok": true,
        "font": font,
        "content_type": content_type,
        "size": bytes.len(),
    })))
}

pub async fn delete_custom_font(State(state): State<AppState>) -> Result<Json<Value>, StatusCode> {
    state
        .settings_db
        .delete_setting(THEME_CUSTOM_FONT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if let Ok(mut cache) = THEME_CSS_CACHE.write() {
        cache.clear();
    }
    state.renderer.invalidate_cache();
    Ok(Json(json!({ "ok": true })))
}

// Template endpoints
pub async fn list_templates(State(state): State<AppState>) -> Result<Json<Value>, StatusCode> {
    let templates = state.theme_registry.list_active_theme_templates().await;
    Ok(Json(json!({ "templates": templates })))
}

pub async fn get_template(
    State(state): State<AppState>,
    Path(template_id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    match state
        .theme_registry
        .get_active_theme_template(&template_id)
        .await
    {
        Some(template) => Ok(Json(json!({
            "id": template_id,
            "name": template.name,
            "description": template.description,
            "icon": template.icon,
            "layout": template.layout,
            "site_elements": template.site_elements,
        }))),
        None => Err(StatusCode::NOT_FOUND),
    }
}

pub async fn get_theme_template(
    State(state): State<AppState>,
    Path((theme_id, template_id)): Path<(String, String)>,
) -> Result<Json<Value>, StatusCode> {
    match state
        .theme_registry
        .get_template(&theme_id, &template_id)
        .await
    {
        Some(template) => Ok(Json(json!({
            "id": template_id,
            "name": template.name,
            "description": template.description,
            "icon": template.icon,
            "layout": template.layout,
            "site_elements": template.site_elements,
        }))),
        None => Err(StatusCode::NOT_FOUND),
    }
}

pub(crate) fn installed_optional_plugins(state: &AppState) -> Vec<String> {
    state
        .settings_db
        .get_setting(INSTALLED_OPTIONAL_PLUGINS_SETTING)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
        .unwrap_or_default()
}

pub(crate) fn optional_plugin_is_installed(state: &AppState, id: &str) -> bool {
    installed_optional_plugins(state)
        .iter()
        .any(|installed| installed == id)
}

pub(crate) fn seo_defaults() -> Value {
    json!({
        "site_name": "",
        "site_url": "",
        "title_template": "%page% | %site%",
        "default_description": "",
        "default_social_image": "",
        "locale": "en_US",
        "twitter_card": "summary_large_image",
        "twitter_site": "",
        "default_index": true,
        "default_follow": true,
        "robots_extra": "",
        "sitemap_enabled": true,
        "revision": 0
    })
}

pub(crate) fn seo_settings(state: &AppState) -> Value {
    let mut settings = seo_defaults();
    let stored = state
        .settings_db
        .get_setting(SEO_SETTING)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
    if let (Some(defaults), Some(values)) = (
        settings.as_object_mut(),
        stored.and_then(|value| value.as_object().cloned()),
    ) {
        defaults.extend(values);
    }
    if let Ok(Some(site_url)) = state.settings_db.get_setting(PUBLIC_SITE_URL_SETTING) {
        settings["site_url"] = json!(site_url);
    }
    settings
}

pub(crate) fn valid_site_url(value: &str) -> bool {
    if value.is_empty() {
        return true;
    }
    url::Url::parse(value).ok().is_some_and(|url| {
        matches!(url.scheme(), "http" | "https")
            && url.host_str().is_some()
            && url.username().is_empty()
            && url.password().is_none()
            && matches!(url.path(), "" | "/")
            && url.query().is_none()
            && url.fragment().is_none()
    })
}

fn valid_public_url(value: &str) -> bool {
    if value.is_empty() {
        return true;
    }
    if value.starts_with('/') && !value.starts_with("//") {
        return !value.chars().any(char::is_control);
    }
    url::Url::parse(value).ok().is_some_and(|url| {
        matches!(url.scheme(), "http" | "https")
            && url.host_str().is_some()
            && url.username().is_empty()
            && url.password().is_none()
    })
}

#[cfg(test)]
fn valid_seo_settings(settings: &Value) -> bool {
    valid_seo_settings_for_environment(settings, false)
}

fn valid_seo_settings_for_environment(settings: &Value, production: bool) -> bool {
    let Some(object) = settings.as_object() else {
        return false;
    };
    if serde_json::to_vec(settings).map_or(true, |raw| raw.len() > 32 * 1024) {
        return false;
    }
    let bounded = |key: &str, max: usize| {
        object
            .get(key)
            .is_none_or(|value| value.as_str().is_some_and(|text| text.len() <= max))
    };
    bounded("site_name", 120)
        && bounded("default_description", 500)
        && bounded("default_social_image", 2048)
        && bounded("locale", 32)
        && bounded("twitter_site", 64)
        && object
            .get("robots_extra")
            .and_then(Value::as_str)
            .is_some_and(valid_robots_rules)
        && object
            .get("default_social_image")
            .and_then(Value::as_str)
            .is_some_and(valid_public_url)
        && object
            .get("site_url")
            .and_then(Value::as_str)
            .is_some_and(|value| {
                valid_site_url(value)
                    && (!production || value.is_empty() || value.starts_with("https://"))
            })
        && object
            .get("title_template")
            .and_then(Value::as_str)
            .is_some_and(|template| {
                template.len() <= 160
                    && !template.contains('<')
                    && !template.contains('>')
                    && template
                        .replace("%page%", "")
                        .replace("%site%", "")
                        .find('%')
                        .is_none()
            })
        && object
            .get("twitter_card")
            .and_then(Value::as_str)
            .is_some_and(|card| matches!(card, "summary" | "summary_large_image"))
        && ["default_index", "default_follow", "sitemap_enabled"]
            .iter()
            .all(|key| object.get(*key).is_some_and(Value::is_boolean))
        && object.get("revision").is_some_and(Value::is_u64)
}

pub(crate) fn parse_robots_rules(value: &str) -> Option<Vec<(String, String)>> {
    if value.len() > 8 * 1024 {
        return None;
    }
    let mut rules = Vec::new();
    for raw_line in value.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        let (directive, argument) = line.split_once(':')?;
        let directive = directive.trim();
        let argument = argument.trim();
        if rules.len() >= 100
            || argument.is_empty()
            || argument.chars().any(char::is_control)
            || !matches!(directive.to_ascii_lowercase().as_str(), "user-agent" | "allow" | "disallow")
        {
            return None;
        }
        if directive.eq_ignore_ascii_case("user-agent") {
            if argument.len() > 128
                || !argument
                    .chars()
                    .all(|character| character.is_ascii_alphanumeric() || matches!(character, '*' | '-' | '_' | '.'))
            {
                return None;
            }
        } else if argument.len() > 2048 || !argument.starts_with('/') {
            return None;
        }
        let normalized = if directive.eq_ignore_ascii_case("user-agent") {
            "User-agent"
        } else if directive.eq_ignore_ascii_case("allow") {
            "Allow"
        } else {
            "Disallow"
        };
        rules.push((normalized.to_string(), argument.to_string()));
    }
    Some(rules)
}

fn valid_robots_rules(value: &str) -> bool {
    parse_robots_rules(value).is_some()
}

fn disabled_optional_plugins(state: &AppState) -> Vec<String> {
    state
        .settings_db
        .get_setting(DISABLED_OPTIONAL_PLUGINS_SETTING)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
        .unwrap_or_default()
}

fn save_disabled_optional_plugins(state: &AppState, disabled: &[String]) -> Result<(), StatusCode> {
    state
        .settings_db
        .set_setting(
            DISABLED_OPTIONAL_PLUGINS_SETTING,
            &serde_json::to_string(disabled).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?,
        )
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}

fn optional_plugin_versions(state: &AppState) -> HashMap<String, String> {
    state
        .settings_db
        .get_setting(OPTIONAL_PLUGIN_VERSIONS_SETTING)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<HashMap<String, String>>(&raw).ok())
        .unwrap_or_default()
}

fn save_optional_plugin_versions(
    state: &AppState,
    versions: &HashMap<String, String>,
) -> Result<(), StatusCode> {
    state
        .settings_db
        .set_setting(
            OPTIONAL_PLUGIN_VERSIONS_SETTING,
            &serde_json::to_string(versions).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?,
        )
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}

pub(crate) fn cookie_consent_defaults() -> Value {
    json!({
        "title": "We value your privacy",
        "description": "We use cookies to improve your experience. You can accept all cookies, reject non-essential cookies, or choose your preferences.",
        "accept_label": "Accept all",
        "reject_label": "Reject non-essential",
        "manage_label": "Manage preferences",
        "save_label": "Save choices",
        "close_label": "Close cookie preferences",
        "reopen_label": "Cookie settings",
        "preferences_title": "Cookie preferences",
        "preferences_intro": "Choose which optional cookies you allow. Necessary cookies are always active.",
        "policy_label": "Cookie policy",
        "policy_url": "/cookie-policy",
        "position": "bottom",
        "primary_color": "#2563eb",
        "background_color": "#ffffff",
        "text_color": "#0f172a",
        "muted_color": "#475569",
        "border_color": "#cbd5e1",
        "secondary_color": "#f1f5f9",
        "border_radius": 14,
        "consent_version": 1,
        "expiry_days": 180,
        "analytics_enabled": true,
        "marketing_enabled": true,
        "preferences_enabled": true
        ,"respect_gpc": true
        ,"respect_dnt": false
        ,"necessary_label": "Necessary"
        ,"necessary_description": "Required for the website to function."
        ,"analytics_label": "Analytics"
        ,"analytics_description": "Helps us understand how the website is used."
        ,"marketing_label": "Marketing"
        ,"marketing_description": "Used to deliver relevant advertising and measure campaigns."
        ,"preferences_label": "Preferences"
        ,"preferences_description": "Remembers choices that personalize your experience."
        ,"cookie_name": "cms_cookie_consent"
        ,"same_site": "Lax"
        ,"secure_policy": "auto"
        ,"cookie_domain": ""
        ,"allow_close": true
        ,"inherit_theme": true
        ,"overlay_color": "#0f172a"
        ,"overlay_opacity": 60
        ,"max_width": 608
        ,"content_padding": 20
        ,"font_size": 16
        ,"title_size": 19
        ,"shadow_strength": 20
        ,"button_order": "accept-first"
        ,"full_width_mobile": true
        ,"z_index": 2147483000_u64
        ,"custom_class": ""
        ,"unclassified_script_policy": "warn"
        ,"revision": 0
    })
}

pub(crate) fn cookie_consent_settings(state: &AppState) -> Value {
    let mut settings = cookie_consent_defaults();
    let stored = state
        .settings_db
        .get_setting(COOKIE_CONSENT_SETTING)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
    if let (Some(defaults), Some(values)) = (
        settings.as_object_mut(),
        stored.and_then(|v| v.as_object().cloned()),
    ) {
        defaults.extend(values);
    }
    settings
}

fn consent_integrations_state(state: &AppState) -> Value {
    let stored = state
        .settings_db
        .get_setting(CONSENT_INTEGRATIONS_SETTING)
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok());
    match stored {
        Some(Value::Array(items)) => json!({ "revision": 0, "items": items }),
        Some(Value::Object(object)) => {
            let revision = object.get("revision").and_then(Value::as_u64).unwrap_or(0);
            let items = object
                .get("items")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            json!({ "revision": revision, "items": items })
        }
        _ => json!({ "revision": 0, "items": [] }),
    }
}

fn valid_consent_integrations(value: &Value) -> bool {
    let Some(integrations) = value.as_array() else {
        return false;
    };
    if integrations.len() > 50 {
        return false;
    }
    let mut ids = std::collections::HashSet::new();
    integrations.iter().all(|integration| {
        let Some(item) = integration.as_object() else {
            return false;
        };
        if item.keys().any(|key| {
            !matches!(
                key.as_str(),
                "id"
                    | "label"
                    | "provider"
                    | "measurement_id"
                    | "category"
                    | "src"
                    | "placement"
                    | "enabled"
                    | "cleanup_global"
            )
        }) {
            return false;
        }
        let Some(id) = item.get("id").and_then(Value::as_str) else {
            return false;
        };
        let Some(label) = item.get("label").and_then(Value::as_str) else {
            return false;
        };
        let Some(category) = item.get("category").and_then(Value::as_str) else {
            return false;
        };
        let provider = item
            .get("provider")
            .and_then(Value::as_str)
            .unwrap_or("custom");
        let src = item.get("src").and_then(Value::as_str);
        let placement_valid = item
            .get("placement")
            .is_none_or(|value| value.as_str().is_some_and(|placement| matches!(placement, "head" | "body_end")));
        let enabled_valid = item.get("enabled").is_none_or(Value::is_boolean);
        let cleanup_valid = item.get("cleanup_global").is_none_or(|value| {
            value.as_str().is_some_and(|name| {
                name.len() <= 80
                    && name
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '$' | '.'))
            })
        });
        !id.is_empty()
            && id.len() <= 80
            && id
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
            && ids.insert(id.to_string())
            && !label.trim().is_empty()
            && label.len() <= 120
            && matches!(category, "necessary" | "analytics" | "marketing" | "preferences")
            && match provider {
                "custom" => src.is_some_and(|src| {
                    src.len() <= 2048
                        && ((src.starts_with("https://") && src.len() > 8)
                            || src.starts_with('/'))
                        && item.get("measurement_id").is_none()
                }),
                "google_analytics" => {
                    category == "analytics"
                        && item.get("placement").and_then(Value::as_str) == Some("head")
                        && src.is_none()
                        && item
                            .get("measurement_id")
                            .and_then(Value::as_str)
                            .is_some_and(valid_ga4_measurement_id)
                }
                _ => false,
            }
            && enabled_valid
            && placement_valid
            && cleanup_valid
    })
}

fn valid_ga4_measurement_id(value: &str) -> bool {
    let Some(suffix) = value.strip_prefix("G-") else {
        return false;
    };
    (4..=20).contains(&suffix.len())
        && suffix
            .chars()
            .all(|character| character.is_ascii_uppercase() || character.is_ascii_digit())
}

pub(crate) fn valid_cookie_consent_settings(value: &Value) -> bool {
    let Some(settings) = value.as_object() else {
        return false;
    };
    let allowed = [
        "title",
        "description",
        "accept_label",
        "reject_label",
        "manage_label",
        "save_label",
        "close_label",
        "reopen_label",
        "preferences_title",
        "preferences_intro",
        "policy_label",
        "policy_url",
        "position",
        "primary_color",
        "background_color",
        "text_color",
        "muted_color",
        "border_color",
        "secondary_color",
        "border_radius",
        "consent_version",
        "expiry_days",
        "analytics_enabled",
        "marketing_enabled",
        "preferences_enabled",
        "respect_gpc",
        "respect_dnt",
        "necessary_label",
        "necessary_description",
        "analytics_label",
        "analytics_description",
        "marketing_label",
        "marketing_description",
        "preferences_label",
        "preferences_description",
        "cookie_name",
        "same_site",
        "secure_policy",
        "cookie_domain",
        "allow_close",
        "inherit_theme",
        "overlay_color",
        "overlay_opacity",
        "max_width",
        "content_padding",
        "font_size",
        "title_size",
        "shadow_strength",
        "button_order",
        "full_width_mobile",
        "z_index",
        "custom_class",
        "unclassified_script_policy",
        "revision",
    ];
    if settings.keys().any(|key| !allowed.contains(&key.as_str())) {
        return false;
    }
    let short_text = [
        "title",
        "accept_label",
        "reject_label",
        "manage_label",
        "save_label",
        "close_label",
        "reopen_label",
        "preferences_title",
        "policy_label",
        "necessary_label",
        "analytics_label",
        "marketing_label",
        "preferences_label",
    ];
    if short_text.iter().any(|key| {
        settings.get(*key).is_some_and(|v| {
            v.as_str()
                .is_none_or(|s| s.trim().is_empty() || s.len() > 120)
        })
    }) {
        return false;
    }
    if settings
        .get("description")
        .is_some_and(|v| v.as_str().is_none_or(|s| s.len() > 1000))
    {
        return false;
    }
    for key in [
        "preferences_intro",
        "necessary_description",
        "analytics_description",
        "marketing_description",
        "preferences_description",
    ] {
        if settings
            .get(key)
            .is_some_and(|v| v.as_str().is_none_or(|s| s.len() > 500))
        {
            return false;
        }
    }
    if settings.get("policy_url").is_some_and(|v| {
        v.as_str().is_none_or(|s| {
            s.len() > 2048
                || !(s.starts_with('/') || s.starts_with("https://") || s.starts_with("http://"))
        })
    }) {
        return false;
    }
    if settings.get("position").is_some_and(|v| {
        v.as_str().is_none_or(|s| {
            !matches!(
                s,
                "bottom" | "top" | "bottom-left" | "bottom-right" | "center"
            )
        })
    }) {
        return false;
    }
    for key in [
        "primary_color",
        "background_color",
        "text_color",
        "muted_color",
        "border_color",
        "secondary_color",
    ] {
        if settings.get(key).is_some_and(|v| {
            v.as_str().is_none_or(|s| {
                s.len() != 7
                    || !s.starts_with('#')
                    || !s[1..].chars().all(|c| c.is_ascii_hexdigit())
            })
        }) {
            return false;
        }
    }
    if settings
        .get("border_radius")
        .is_some_and(|v| v.as_u64().is_none_or(|n| n > 32))
    {
        return false;
    }
    if settings
        .get("consent_version")
        .is_some_and(|v| v.as_u64().is_none_or(|n| n == 0 || n > u32::MAX as u64))
    {
        return false;
    }
    if settings
        .get("revision")
        .is_some_and(|v| v.as_u64().is_none_or(|n| n > u32::MAX as u64))
    {
        return false;
    }
    if settings
        .get("expiry_days")
        .is_some_and(|v| v.as_u64().is_none_or(|n| n == 0 || n > 730))
    {
        return false;
    }
    if settings.get("cookie_name").is_some_and(|v| {
        v.as_str().is_none_or(|s| {
            s.is_empty()
                || s.len() > 80
                || !s
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
        })
    }) {
        return false;
    }
    if settings.get("same_site").is_some_and(|v| {
        v.as_str()
            .is_none_or(|s| !matches!(s, "Lax" | "Strict" | "None"))
    }) {
        return false;
    }
    if settings.get("secure_policy").is_some_and(|v| {
        v.as_str()
            .is_none_or(|s| !matches!(s, "auto" | "always" | "never"))
    }) {
        return false;
    }
    if settings.get("same_site").and_then(Value::as_str) == Some("None")
        && settings.get("secure_policy").and_then(Value::as_str) == Some("never")
    {
        return false;
    }
    if settings.get("cookie_domain").is_some_and(|v| {
        v.as_str().is_none_or(|s| {
            s.len() > 253
                || (!s.is_empty()
                    && !s.trim_start_matches('.').split('.').all(|part| {
                        !part.is_empty()
                            && part.len() <= 63
                            && part.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
                            && !part.starts_with('-')
                            && !part.ends_with('-')
                    }))
        })
    }) {
        return false;
    }
    if settings.get("overlay_color").is_some_and(|v| {
        v.as_str().is_none_or(|s| {
            s.len() != 7 || !s.starts_with('#') || !s[1..].chars().all(|c| c.is_ascii_hexdigit())
        })
    }) {
        return false;
    }
    for (key, min, max) in [
        ("overlay_opacity", 0, 90),
        ("max_width", 280, 1000),
        ("content_padding", 8, 48),
        ("font_size", 12, 24),
        ("title_size", 14, 36),
        ("shadow_strength", 0, 100),
        ("z_index", 1000, 2147483000),
    ] {
        if settings
            .get(key)
            .is_some_and(|v| v.as_u64().is_none_or(|n| n < min || n > max))
        {
            return false;
        }
    }
    if settings.get("button_order").is_some_and(|v| {
        v.as_str()
            .is_none_or(|s| !matches!(s, "accept-first" | "reject-first"))
    }) {
        return false;
    }
    if settings
        .get("unclassified_script_policy")
        .is_some_and(|v| v.as_str().is_none_or(|s| !matches!(s, "warn" | "block")))
    {
        return false;
    }
    if settings.get("custom_class").is_some_and(|v| {
        v.as_str().is_none_or(|s| {
            s.len() > 120
                || !s
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ' '))
        })
    }) {
        return false;
    }
    [
        "analytics_enabled",
        "marketing_enabled",
        "preferences_enabled",
        "respect_gpc",
        "respect_dnt",
        "allow_close",
        "inherit_theme",
        "full_width_mobile",
    ]
    .iter()
    .all(|key| settings.get(*key).is_none_or(Value::is_boolean))
}

fn plugin_is_optional(metadata: &Value) -> bool {
    metadata
        .get("optional")
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

// Plugin endpoints
pub async fn list_plugins(State(state): State<AppState>) -> Result<Json<Value>, StatusCode> {
    async {
        state
            .plugin_registry
            .load_manifests()
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        let plugins = state.plugin_registry.list_plugins_full().await;
        let installed_optional = installed_optional_plugins(&state);
        let disabled_optional = disabled_optional_plugins(&state);
        let installed_versions = optional_plugin_versions(&state);
        let mut result = Vec::with_capacity(plugins.len());
        for (id, name, version, metadata, schema, ui_config, capabilities, dependencies) in
            plugins
        {
            let optional = plugin_is_optional(&metadata);
            let installed = !optional || installed_optional.contains(&id);
            let artifact_missing = installed
                && state
                    .plugin_registry
                    .get_manifest(&id)
                    .await
                    .is_none_or(|manifest| !manifest.backend.is_available());
            let enabled =
                (!optional || (installed && !disabled_optional.contains(&id))) && !artifact_missing;
            let installed_version = if installed {
                Some(
                    installed_versions
                        .get(&id)
                        .cloned()
                        .unwrap_or_else(|| version.clone()),
                )
            } else {
                None
            };
            let update_available = installed_version
                .as_ref()
                .is_some_and(|installed| installed != &version);
            let status = if artifact_missing {
                "error"
            } else if !installed {
                "available"
            } else if enabled {
                "enabled"
            } else {
                "disabled"
            };
            result.push(json!({
                "runtime": state.plugin_registry.get_manifest(&id).await.map(|manifest| manifest.backend.runtime()),
                "id": id,
                "name": name,
                "version": version,
                "installed_version": installed_version,
                "update_available": update_available,
                "status": status,
                "error": if artifact_missing { Value::String("Plugin WASM artifact is missing.".to_string()) } else { Value::Null },
                "metadata": metadata,
                "optional": optional,
                "installed": installed,
                "enabled": enabled,
                "schema": schema,
                "ui_config": ui_config,
                "capabilities": {
                    "ui": capabilities.ui,
                    "db": capabilities.db,
                    "http": capabilities.http,
                    "fs": capabilities.fs,
                    "js": capabilities.js,
                },
                "dependencies": {
                    "plugins": dependencies.plugins,
                },
            }));
        }
        Ok(Json(json!(result)))
    }
    .instrument(tracing::info_span!("list_plugins"))
    .await
}

pub async fn install_plugin(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    state
        .plugin_registry
        .load_manifests()
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let (metadata, _, _, _, _) = state
        .plugin_registry
        .get_plugin_info(&id)
        .await
        .ok_or(StatusCode::NOT_FOUND)?;
    if !plugin_is_optional(&metadata) {
        return Err(StatusCode::BAD_REQUEST);
    }
    if state
        .plugin_registry
        .get_manifest(&id)
        .await
        .is_none_or(|manifest| !manifest.backend.is_available())
    {
        return Err(StatusCode::UNPROCESSABLE_ENTITY);
    }

    let mut installed = installed_optional_plugins(&state);
    if !installed.contains(&id) {
        installed.push(id.clone());
        installed.sort();
        state
            .settings_db
            .set_setting(
                INSTALLED_OPTIONAL_PLUGINS_SETTING,
                &serde_json::to_string(&installed)
                    .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?,
            )
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    }
    let mut disabled = disabled_optional_plugins(&state);
    disabled.retain(|plugin_id| plugin_id != &id);
    save_disabled_optional_plugins(&state, &disabled)?;
    let version = state
        .plugin_registry
        .get_manifest(&id)
        .await
        .map(|manifest| manifest.version)
        .ok_or(StatusCode::NOT_FOUND)?;
    let mut versions = optional_plugin_versions(&state);
    versions.insert(id.clone(), version.clone());
    save_optional_plugin_versions(&state, &versions)?;
    state.renderer.invalidate_cache();
    state.global_extensions.invalidate_public_route_cache();
    Ok(Json(
        json!({ "id": id, "installed": true, "enabled": true, "status": "enabled", "installed_version": version }),
    ))
}

pub async fn uninstall_plugin(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    state
        .plugin_registry
        .load_manifests()
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let (metadata, _, _, _, _) = state
        .plugin_registry
        .get_plugin_info(&id)
        .await
        .ok_or(StatusCode::NOT_FOUND)?;
    if !plugin_is_optional(&metadata) {
        return Err(StatusCode::BAD_REQUEST);
    }

    let mut installed = installed_optional_plugins(&state);
    installed.retain(|plugin_id| plugin_id != &id);
    state
        .settings_db
        .set_setting(
            INSTALLED_OPTIONAL_PLUGINS_SETTING,
            &serde_json::to_string(&installed).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?,
        )
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let mut disabled = disabled_optional_plugins(&state);
    disabled.retain(|plugin_id| plugin_id != &id);
    save_disabled_optional_plugins(&state, &disabled)?;
    let mut versions = optional_plugin_versions(&state);
    versions.remove(&id);
    save_optional_plugin_versions(&state, &versions)?;
    state.renderer.invalidate_cache();
    state.global_extensions.invalidate_public_route_cache();
    Ok(Json(
        json!({ "id": id, "installed": false, "enabled": false, "status": "available" }),
    ))
}

pub async fn update_plugin(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, &id) {
        return Err(StatusCode::CONFLICT);
    }
    state
        .plugin_registry
        .load_manifests()
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let manifest = state
        .plugin_registry
        .get_manifest(&id)
        .await
        .ok_or(StatusCode::NOT_FOUND)?;
    if !plugin_is_optional(&manifest.metadata) {
        return Err(StatusCode::BAD_REQUEST);
    }
    if !manifest.backend.is_available() {
        return Err(StatusCode::UNPROCESSABLE_ENTITY);
    }
    let mut versions = optional_plugin_versions(&state);
    versions.insert(id.clone(), manifest.version.clone());
    save_optional_plugin_versions(&state, &versions)?;
    state.renderer.invalidate_cache();
    state.global_extensions.invalidate_public_route_cache();
    Ok(Json(json!({
        "id": id,
        "installed_version": manifest.version,
        "update_available": false
    })))
}

pub async fn enable_plugin(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, &id) {
        return Err(StatusCode::CONFLICT);
    }
    let mut disabled = disabled_optional_plugins(&state);
    disabled.retain(|plugin_id| plugin_id != &id);
    save_disabled_optional_plugins(&state, &disabled)?;
    state.renderer.invalidate_cache();
    state.global_extensions.invalidate_public_route_cache();
    Ok(Json(json!({ "id": id, "enabled": true })))
}

pub async fn disable_plugin(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, &id) {
        return Err(StatusCode::CONFLICT);
    }
    let mut disabled = disabled_optional_plugins(&state);
    if !disabled.contains(&id) {
        disabled.push(id.clone());
        disabled.sort();
    }
    save_disabled_optional_plugins(&state, &disabled)?;
    state.renderer.invalidate_cache();
    state.global_extensions.invalidate_public_route_cache();
    Ok(Json(json!({ "id": id, "enabled": false })))
}

pub async fn get_cookie_consent_settings(
    State(state): State<AppState>,
) -> Result<Json<Value>, StatusCode> {
    if state
        .plugin_registry
        .get_manifest("cookie-consent")
        .await
        .is_none()
    {
        return Err(StatusCode::NOT_FOUND);
    }
    Ok(Json(cookie_consent_settings(&state)))
}

pub async fn put_cookie_consent_settings(
    State(state): State<AppState>,
    Json(settings): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, "cookie-consent") {
        return Err(StatusCode::CONFLICT);
    }
    if !valid_cookie_consent_settings(&settings) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let expected_revision = settings
        .get("revision")
        .and_then(Value::as_u64)
        .ok_or(StatusCode::BAD_REQUEST)?;
    let current_raw = state
        .settings_db
        .get_setting(COOKIE_CONSENT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let mut current = cookie_consent_defaults();
    if let (Some(defaults), Some(values)) = (
        current.as_object_mut(),
        current_raw
            .as_deref()
            .and_then(|raw| serde_json::from_str::<Value>(raw).ok())
            .and_then(|value| value.as_object().cloned()),
    ) {
        defaults.extend(values);
    }
    if current.get("revision").and_then(Value::as_u64).unwrap_or(0) != expected_revision {
        return Err(StatusCode::CONFLICT);
    }
    let mut next = settings;
    next["revision"] = json!(expected_revision + 1);
    let raw = serde_json::to_string(&next).map_err(|_| StatusCode::BAD_REQUEST)?;
    if !state
        .settings_db
        .compare_and_set_setting(COOKIE_CONSENT_SETTING, current_raw.as_deref(), &raw)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
    {
        return Err(StatusCode::CONFLICT);
    }
    state.renderer.invalidate_cache();
    Ok(Json(cookie_consent_settings(&state)))
}

pub async fn reset_cookie_consent_settings(
    State(state): State<AppState>,
    Query(params): Query<HashMap<String, String>>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, "cookie-consent") {
        return Err(StatusCode::CONFLICT);
    }
    let expected_revision = params
        .get("revision")
        .and_then(|revision| revision.parse::<u64>().ok())
        .ok_or(StatusCode::BAD_REQUEST)?;
    let current_raw = state
        .settings_db
        .get_setting(COOKIE_CONSENT_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let mut current = cookie_consent_defaults();
    if let (Some(defaults), Some(values)) = (
        current.as_object_mut(),
        current_raw
            .as_deref()
            .and_then(|raw| serde_json::from_str::<Value>(raw).ok())
            .and_then(|value| value.as_object().cloned()),
    ) {
        defaults.extend(values);
    }
    if current.get("revision").and_then(Value::as_u64).unwrap_or(0) != expected_revision {
        return Err(StatusCode::CONFLICT);
    }
    let mut defaults = cookie_consent_defaults();
    defaults["revision"] = json!(expected_revision + 1);
    let raw = serde_json::to_string(&defaults).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if !state
        .settings_db
        .compare_and_set_setting(COOKIE_CONSENT_SETTING, current_raw.as_deref(), &raw)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
    {
        return Err(StatusCode::CONFLICT);
    }
    state.renderer.invalidate_cache();
    Ok(Json(defaults))
}

pub async fn get_seo_settings(
    State(state): State<AppState>,
) -> Result<Json<Value>, StatusCode> {
    if state.plugin_registry.get_manifest("seo").await.is_none() {
        return Err(StatusCode::NOT_FOUND);
    }
    Ok(Json(seo_settings(&state)))
}

pub async fn put_seo_settings(
    State(state): State<AppState>,
    Json(settings): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, "seo") {
        return Err(StatusCode::CONFLICT);
    }
    if !valid_seo_settings_for_environment(&settings, state.http_security.production) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let expected_revision = settings["revision"]
        .as_u64()
        .ok_or(StatusCode::BAD_REQUEST)?;
    let current_raw = state
        .settings_db
        .get_setting(SEO_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if seo_settings(&state)["revision"].as_u64().unwrap_or(0) != expected_revision {
        return Err(StatusCode::CONFLICT);
    }
    let mut next = settings;
    next["site_url"] = json!(
        next["site_url"]
            .as_str()
            .unwrap_or_default()
            .trim_end_matches('/')
    );
    next["revision"] = json!(expected_revision + 1);
    let raw = serde_json::to_string(&next).map_err(|_| StatusCode::BAD_REQUEST)?;
    if !state
        .settings_db
        .compare_and_set_setting(SEO_SETTING, current_raw.as_deref(), &raw)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
    {
        return Err(StatusCode::CONFLICT);
    }
    state
        .settings_db
        .set_setting(
            PUBLIC_SITE_URL_SETTING,
            next["site_url"].as_str().unwrap_or_default(),
        )
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    state.renderer.invalidate_cache();
    state.global_extensions.invalidate_public_route_cache();
    Ok(Json(next))
}

pub async fn reset_seo_settings(
    State(state): State<AppState>,
    Query(params): Query<HashMap<String, String>>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, "seo") {
        return Err(StatusCode::CONFLICT);
    }
    let expected_revision = params
        .get("revision")
        .and_then(|value| value.parse::<u64>().ok())
        .ok_or(StatusCode::BAD_REQUEST)?;
    let current_raw = state
        .settings_db
        .get_setting(SEO_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if seo_settings(&state)["revision"].as_u64().unwrap_or(0) != expected_revision {
        return Err(StatusCode::CONFLICT);
    }
    let mut defaults = seo_defaults();
    defaults["revision"] = json!(expected_revision + 1);
    let raw = serde_json::to_string(&defaults).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    if !state
        .settings_db
        .compare_and_set_setting(SEO_SETTING, current_raw.as_deref(), &raw)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
    {
        return Err(StatusCode::CONFLICT);
    }
    state
        .settings_db
        .delete_setting(PUBLIC_SITE_URL_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    state.renderer.invalidate_cache();
    state.global_extensions.invalidate_public_route_cache();
    Ok(Json(defaults))
}

pub async fn validate_seo_configuration(
    State(state): State<AppState>,
    Json(mut settings): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    if state.plugin_registry.get_manifest("seo").await.is_none() {
        return Err(StatusCode::NOT_FOUND);
    }
    if let Some(site_url) = settings.get_mut("site_url") {
        if let Some(value) = site_url.as_str() {
            *site_url = json!(value.trim().trim_end_matches('/'));
        }
    }
    let valid = valid_seo_settings_for_environment(&settings, state.http_security.production);
    let mut errors = Vec::new();
    if !valid {
        errors.push(if state.http_security.production
            && settings["site_url"]
                .as_str()
                .is_some_and(|value| !value.is_empty() && !value.starts_with("https://"))
        {
            "Public site URL must use HTTPS in production."
        } else {
            "SEO configuration contains invalid or unsupported values."
        });
    }
    Ok(Json(json!({
        "valid": valid,
        "errors": errors,
        "normalized": settings
    })))
}

pub async fn preview_page_seo(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, "seo") {
        return Err(StatusCode::CONFLICT);
    }
    let (path, layout) = state
        .content_db
        .get_page(&id)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
        .ok_or(StatusCode::NOT_FOUND)?;
    let head_html = state
        .global_extensions
        .render_document_head(
            &crate::global_extensions::DocumentContext {
                layout: &layout,
                page_path: &path,
                route_params: &HashMap::new(),
                preview_mode: true,
            },
            layout.get("title").and_then(Value::as_str),
        )
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    Ok(Json(json!({ "id": id, "path": path, "head_html": head_html })))
}


pub async fn get_consent_integrations(
    State(state): State<AppState>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, "cookie-consent") {
        return Err(StatusCode::CONFLICT);
    }
    Ok(Json(consent_integrations_state(&state)))
}

pub async fn put_consent_integrations(
    State(state): State<AppState>,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, "cookie-consent") {
        return Err(StatusCode::CONFLICT);
    }
    let expected_revision = payload
        .get("revision")
        .and_then(Value::as_u64)
        .ok_or(StatusCode::BAD_REQUEST)?;
    let integrations = payload.get("items").ok_or(StatusCode::BAD_REQUEST)?;
    if !valid_consent_integrations(integrations) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let current_raw = state
        .settings_db
        .get_setting(CONSENT_INTEGRATIONS_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let current_revision = consent_integrations_state(&state)
        .get("revision")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    if current_revision != expected_revision {
        return Err(StatusCode::CONFLICT);
    }
    let next = json!({ "revision": expected_revision + 1, "items": integrations });
    let raw = serde_json::to_string(&next).map_err(|_| StatusCode::BAD_REQUEST)?;
    if !state
        .settings_db
        .compare_and_set_setting(CONSENT_INTEGRATIONS_SETTING, current_raw.as_deref(), &raw)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
    {
        return Err(StatusCode::CONFLICT);
    }
    state.renderer.invalidate_cache();
    Ok(Json(next))
}

pub async fn get_consent_diagnostics(
    State(state): State<AppState>,
) -> Result<Json<Value>, StatusCode> {
    if !optional_plugin_is_installed(&state, "cookie-consent") {
        return Err(StatusCode::CONFLICT);
    }
    let plugins = state.plugin_registry.list_plugins_full().await;
    let review_required = plugins
        .into_iter()
        .filter(|(id, _, _, _, _, _, capabilities, _)| id != "cookie-consent" && capabilities.js)
        .map(|(id, name, _, _, _, _, _, _)| json!({ "id": id, "name": name }))
        .collect::<Vec<_>>();
    let policy = cookie_consent_settings(&state)
        .get("unclassified_script_policy")
        .and_then(Value::as_str)
        .unwrap_or("warn")
        .to_string();
    Ok(Json(json!({
        "review_required": review_required,
        "policy": policy.clone(),
        "message": if policy == "block" {
            "Unclassified executable scripts are blocked. Confirm required plugin behavior and classify optional third-party scripts."
        } else {
            "These plugins can emit executable JavaScript. Confirm that optional third-party scripts use the consent integration registry or inert-script contract."
        }
    })))
}

pub async fn get_plugin(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    state
        .plugin_registry
        .load_manifests()
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    match state.plugin_registry.get_plugin_info(&id).await {
        Some((metadata, schema, ui_config, capabilities, dependencies)) => Ok(Json(json!({
            "runtime": state.plugin_registry.get_manifest(&id).await.map(|manifest| manifest.backend.runtime()),
            "id": id,
            "metadata": metadata,
            "schema": schema,
            "ui_config": ui_config,
            "capabilities": {
                "ui": capabilities.ui,
                "db": capabilities.db,
                "http": capabilities.http,
                "fs": capabilities.fs,
                "js": capabilities.js,
            },
            "dependencies": {
                "plugins": dependencies.plugins,
            },
        }))),
        None => Err(StatusCode::NOT_FOUND),
    }
}

pub async fn register_plugin(
    State(_state): State<AppState>,
    Json(_payload): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    // TODO: Implement plugin registration
    // For MVP, plugins are loaded from filesystem
    Err(StatusCode::NOT_IMPLEMENTED)
}

// Page endpoints
pub(crate) const NOT_FOUND_PAGE_SETTING: &str = "site.not_found_page_id";

#[derive(serde::Deserialize, serde::Serialize)]
#[serde(deny_unknown_fields)]
pub struct NotFoundPageSettings {
    pub page_id: Option<String>,
}

pub async fn get_not_found_page(
    State(state): State<AppState>,
) -> Result<Json<NotFoundPageSettings>, StatusCode> {
    let page_id = state
        .settings_db
        .get_setting(NOT_FOUND_PAGE_SETTING)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    Ok(Json(NotFoundPageSettings { page_id }))
}

pub async fn put_not_found_page(
    State(state): State<AppState>,
    Json(settings): Json<NotFoundPageSettings>,
) -> Result<Json<NotFoundPageSettings>, StatusCode> {
    if let Some(id) = &settings.page_id {
        if id.trim().is_empty() || id.len() > 255 {
            return Err(StatusCode::BAD_REQUEST);
        }
        if state
            .content_db
            .get_page(id)
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
            .is_none()
        {
            return Err(StatusCode::BAD_REQUEST);
        }
        state
            .settings_db
            .set_setting(NOT_FOUND_PAGE_SETTING, id)
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    } else {
        state
            .settings_db
            .delete_setting(NOT_FOUND_PAGE_SETTING)
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    }
    state.renderer.invalidate_cache();
    Ok(Json(settings))
}

fn valid_page_seo(layout: &Value) -> bool {
    let Some(seo) = layout.get("seo") else {
        return true;
    };
    let Some(seo) = seo.as_object() else {
        return false;
    };
    let bounded = |key: &str, max: usize| {
        seo.get(key)
            .is_none_or(|value| value.as_str().is_some_and(|text| text.len() <= max))
    };
    bounded("title", 200)
        && bounded("description", 500)
        && bounded("canonical_url", 2048)
        && bounded("social_title", 200)
        && bounded("social_description", 500)
        && bounded("social_image", 2048)
        && ["canonical_url", "social_image"]
            .iter()
            .all(|key| {
                seo.get(*key)
                    .is_none_or(|value| value.as_str().is_some_and(valid_public_url))
            })
        && ["index", "follow", "include_in_sitemap"]
            .iter()
            .all(|key| seo.get(*key).is_none_or(Value::is_boolean))
        && seo.get("sitemap_priority").is_none_or(|value| {
            value
                .as_f64()
                .is_some_and(|priority| (0.0..=1.0).contains(&priority))
        })
        && seo.get("change_frequency").is_none_or(|value| {
            value.as_str().is_some_and(|frequency| {
                matches!(
                    frequency,
                    "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never"
                )
            })
        })
}

// Admin list ordering is personal and does not affect public page routing.
pub async fn get_page_order(
    State(state): State<AppState>,
    axum::extract::Extension(user): axum::extract::Extension<crate::auth::AuthUser>,
) -> Result<Json<Vec<String>>, StatusCode> {
    let raw = state.settings_db
        .get_setting(&format!("admin.page_order.{}", user.id))
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let order = match raw {
        Some(raw) => serde_json::from_str(&raw)
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?,
        None => Vec::new(),
    };
    Ok(Json(order))
}

pub async fn put_page_order(
    State(state): State<AppState>,
    axum::extract::Extension(user): axum::extract::Extension<crate::auth::AuthUser>,
    Json(order): Json<Vec<String>>,
) -> Result<StatusCode, StatusCode> {
    let pages = state.content_db.list_pages()
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let valid_ids: std::collections::HashSet<_> = pages.iter().map(|page| &page.0).collect();
    let unique_ids: std::collections::HashSet<_> = order.iter().collect();
    if unique_ids.len() != order.len() || order.iter().any(|id| !valid_ids.contains(id)) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let raw = serde_json::to_string(&order).map_err(|_| StatusCode::BAD_REQUEST)?;
    state.settings_db.set_setting(&format!("admin.page_order.{}", user.id), &raw)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_pages(
    State(state): State<AppState>,
    Query(params): Query<PaginationParams>,
) -> Result<Json<Value>, StatusCode> {
    let pages = state
        .content_db
        .list_pages_paginated(params.limit, params.offset)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    let total = state
        .content_db
        .count_pages()
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    let result: Vec<Value> = pages
        .into_iter()
        .map(|(id, path, title)| {
            json!({
                "id": id,
                "path": path,
                "title": title,
            })
        })
        .collect();

    Ok(Json(json!({
        "items": result,
        "total": total,
        "limit": params.limit,
        "offset": params.offset.unwrap_or(0),
    })))
}

pub async fn get_page(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    // Read the revision before the document: a concurrent palette application
    // may make this token stale, but can never label old content with a new token.
    let palette_revision = state
        .settings_db
        .palette_revision()
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    match state.content_db.get_page(&id) {
        Ok(Some((path, layout))) => Ok(Json(json!({
            "id": id,
            "path": path,
            "layout": layout,
            "palette_revision": palette_revision,
        }))),
        Ok(None) => Err(StatusCode::NOT_FOUND),
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

// Editors may preserve legacy page-local shared elements while editing content,
// but creating, replacing or removing them requires the same administrator role
// as writing the global site elements.
fn can_write_page_site_elements(role: &str, layout: &Value, saved: Option<&Value>) -> bool {
    let elements = |layout: &Value| {
        layout
            .get("localization")
            .and_then(|value| value.get("site_elements"))
            .cloned()
    };
    role == "admin" || elements(layout) == saved.and_then(elements)
}

fn page_write_result(result: anyhow::Result<u64>) -> Result<(), StatusCode> {
    match result {
        Ok(0) => Err(StatusCode::NOT_FOUND),
        Ok(_) => Ok(()),
        Err(error)
            if error.is::<crate::content_repository::ProtectedSiteElementsChanged>()
                || error.is::<crate::settings_repository::PaletteChanged>() =>
        {
            Err(StatusCode::CONFLICT)
        }
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

pub async fn create_page(
    State(state): State<AppState>,
    axum::extract::Extension(user): axum::extract::Extension<crate::auth::AuthUser>,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    let id = payload
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or(StatusCode::BAD_REQUEST)?;
    let path = payload
        .get("path")
        .and_then(|v| v.as_str())
        .ok_or(StatusCode::BAD_REQUEST)?;
    if state.global_extensions.claims_public_path(path) {
        return Err(StatusCode::CONFLICT);
    }
    let layout = payload.get("layout").ok_or(StatusCode::BAD_REQUEST)?;
    if !valid_page_seo(layout) || !crate::site_identity::valid_browser_title(layout)
        || !crate::site_appearance::valid_appearance(layout) {
        return Err(StatusCode::BAD_REQUEST);
    }

    if !can_write_page_site_elements(&user.role, layout, None) {
        return Err(StatusCode::FORBIDDEN);
    }

    let mut enriched_layout = layout.clone();
    crate::iframe_accessibility::enrich_layout(&mut enriched_layout, None, user.role == "admin").await;
    if !can_write_page_site_elements(&user.role, &enriched_layout, None) {
        return Err(StatusCode::FORBIDDEN);
    }
    match state.content_db.create_page(id, path, &enriched_layout) {
        Ok(_) => {
            // Invalidate route cache and page render cache
            state.route_matcher.invalidate().await;
            state.renderer.invalidate_cache();
            state.global_extensions.invalidate_public_route_cache();

            // Refresh active plugins (lazy load new plugins if needed)
            if let Err(e) = state.plugin_registry.refresh_active_plugins().await {
                tracing::warn!("Failed to refresh plugins after page create: {}", e);
            }
            Ok(Json(json!({ "id": id, "path": path })))
        }
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

pub async fn update_page(
    State(state): State<AppState>,
    axum::extract::Extension(user): axum::extract::Extension<crate::auth::AuthUser>,
    Path(id): Path<String>,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    let revision = request_palette_revision(&payload)?;
    if state
        .settings_db
        .palette_revision()
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
        != revision
    {
        return Err(StatusCode::CONFLICT);
    }
    let layout = payload.get("layout").ok_or(StatusCode::BAD_REQUEST)?;
    if !valid_page_seo(layout)
        || !crate::site_identity::valid_browser_title(layout)
        || !crate::site_appearance::valid_appearance(layout)
    {
        return Err(StatusCode::BAD_REQUEST);
    }

    let path = payload.get("path").and_then(|v| v.as_str());
    if path.is_some_and(|path| state.global_extensions.claims_public_path(path)) {
        return Err(StatusCode::CONFLICT);
    }

    let saved = state
        .content_db
        .get_page(&id)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
        .ok_or(StatusCode::NOT_FOUND)?;
    if !can_write_page_site_elements(&user.role, layout, Some(&saved.1)) {
        return Err(StatusCode::FORBIDDEN);
    }

    let mut enriched_layout = layout.clone();
    crate::iframe_accessibility::enrich_layout(
        &mut enriched_layout,
        Some(&saved.1),
        user.role == "admin",
    )
    .await;
    // Check the final enriched value, not just the submitted document.
    if !can_write_page_site_elements(&user.role, &enriched_layout, Some(&saved.1)) {
        return Err(StatusCode::FORBIDDEN);
    }
    let write = if user.role == "admin" {
        state
            .content_db
            .update_page_full_at_palette_revision(&id, path, &enriched_layout, revision)
    } else {
        let expected = saved
            .1
            .get("localization")
            .and_then(|value| value.get("site_elements"));
        state
            .content_db
            .update_page_preserving_site_elements_at_palette_revision(
                &id,
                path,
                &enriched_layout,
                expected,
                revision,
            )
    };
    page_write_result(write)?;
    // Invalidate route cache (path might have changed)
    if path.is_some() {
        state.route_matcher.invalidate().await;
    }

    // Invalidate page render cache
    state.renderer.invalidate_page(&id);
    state.global_extensions.invalidate_public_route_cache();

    // Refresh active plugins (lazy load/unload based on new configuration)
    if let Err(e) = state.plugin_registry.refresh_active_plugins().await {
        tracing::warn!("Failed to refresh plugins after page update: {}", e);
    }
    Ok(Json(json!({ "id": id })))
}

pub async fn delete_page(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, StatusCode> {
    match state.content_db.delete_page(&id) {
        Ok(_) => {
            // Invalidate route cache and page render cache
            state.route_matcher.invalidate().await;
            state.renderer.invalidate_cache();
            state.global_extensions.invalidate_public_route_cache();

            // Refresh active plugins (unload unused plugins)
            if let Err(e) = state.plugin_registry.refresh_active_plugins().await {
                tracing::warn!("Failed to refresh plugins after page delete: {}", e);
            }
            Ok(StatusCode::NO_CONTENT)
        }
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

pub async fn preview_page(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<axum::response::Html<String>, StatusCode> {
    tracing::info!("preview_page called for id: {}", id);
    let route_params = HashMap::new();
    let query_params = HashMap::new();
    match state
        .renderer
        .render_page(&id, route_params, query_params, true)
        .await
    {
        Ok(html) => Ok(axum::response::Html(html)),
        Err(e) => {
            tracing::error!("Preview render error for page {}: {}", id, e);
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
    }
}

pub async fn render_block(
    State(state): State<AppState>,
    Json(payload): Json<Value>,
) -> Result<axum::response::Html<String>, StatusCode> {
    let block = payload.get("block").ok_or(StatusCode::BAD_REQUEST)?;

    // Extract context if provided (for pagination, etc.)
    let context = payload.get("context").cloned().unwrap_or(json!({}));
    let block_id = context
        .get("block_id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let route_params = HashMap::new();
    let mut query_params = HashMap::new();

    // Pass block_id through context to the plugin
    if !block_id.is_empty() {
        query_params.insert("_block_id".to_string(), block_id);
    }

    match state
        .renderer
        .render_block(block, &route_params, &query_params, true)
        .await
    {
        Ok(html) => Ok(axum::response::Html(html)),
        Err(e) => {
            tracing::error!("Block render error: {}", e);
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
    }
}

/// Core website identity is available even when no optional plugins are installed.
pub async fn get_site_identity(State(state): State<AppState>) -> Result<Json<Value>, StatusCode> {
    let identity = crate::site_identity::SiteIdentity::load(state.settings_db.as_ref())
        .map_err(|error| {
            tracing::error!(%error, "Could not load website identity");
            StatusCode::INTERNAL_SERVER_ERROR
        })?;
    Ok(Json(serde_json::to_value(identity).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?))
}

pub async fn put_site_identity(
    State(state): State<AppState>,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    let identity = crate::site_identity::SiteIdentity::from_payload(payload)
        .ok_or(StatusCode::BAD_REQUEST)?;
    let value = serde_json::to_value(&identity).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    state.settings_db.set_setting(
        crate::site_identity::SETTING_KEY,
        &serde_json::to_string(&identity).map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?,
    ).map_err(|error| {
        tracing::error!(%error, "Could not save website identity");
        StatusCode::INTERNAL_SERVER_ERROR
    })?;
    state.renderer.invalidate_cache();
    state.global_extensions.invalidate_public_route_cache();
    Ok(Json(value))
}

fn request_palette_revision(payload: &Value) -> Result<u64, StatusCode> {
    match payload.get("palette_revision") {
        None => Ok(0),
        Some(value) => value.as_u64().ok_or(StatusCode::BAD_REQUEST),
    }
}

pub async fn get_site_elements(State(state): State<AppState>) -> Result<Json<Value>, StatusCode> {
    let palette_revision = state
        .settings_db
        .palette_revision()
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    let navigation = match state.settings_db.get_setting(SITE_NAVIGATION_SETTING) {
        Ok(Some(raw)) => serde_json::from_str::<Value>(&raw).unwrap_or_else(|_| json!({})),
        Ok(None) => json!({}),
        Err(e) => {
            tracing::error!("get_site_elements navigation: {}", e);
            return Err(StatusCode::INTERNAL_SERVER_ERROR);
        }
    };

    let footer = match state.settings_db.get_setting(SITE_FOOTER_SETTING) {
        Ok(Some(raw)) => serde_json::from_str::<Value>(&raw).unwrap_or_else(|_| json!({})),
        Ok(None) => json!({}),
        Err(e) => {
            tracing::error!("get_site_elements footer: {}", e);
            return Err(StatusCode::INTERNAL_SERVER_ERROR);
        }
    };

    Ok(Json(
        json!({ "navigation": navigation, "footer": footer, "palette_revision": palette_revision }),
    ))
}

pub async fn put_site_elements(
    State(state): State<AppState>,
    Json(payload): Json<Value>,
) -> Result<StatusCode, StatusCode> {
    let only_if_missing = match payload.get("only_if_missing") {
        None => false,
        Some(Value::Bool(value)) => *value,
        Some(_) => return Err(StatusCode::BAD_REQUEST),
    };
    let revision = request_palette_revision(&payload)?;
    let mut elements = Vec::new();
    for (field, key) in [
        ("navigation", SITE_NAVIGATION_SETTING),
        ("footer", SITE_FOOTER_SETTING),
    ] {
        if let Some(value) = payload.get(field) {
            elements.push((
                key.to_string(),
                serde_json::to_string(value).map_err(|_| StatusCode::BAD_REQUEST)?,
            ));
        }
    }
    state
        .settings_db
        .save_site_elements(&elements, only_if_missing, revision)
        .map_err(|error| {
            if error.is::<crate::settings_repository::PaletteChanged>() {
                StatusCode::CONFLICT
            } else {
                tracing::error!(%error, "Could not save site elements");
                StatusCode::INTERNAL_SERVER_ERROR
            }
        })?;

    state.renderer.invalidate_cache();
    Ok(StatusCode::NO_CONTENT)
}

/// Template defaults must never replace site settings, even if another editor
/// saves them between the browser's read and this request. A saved empty object
/// is still authored state and must also be retained.
pub(crate) fn save_site_element(
    settings: &dyn crate::settings_repository::SettingsRepository,
    key: &str,
    value: &Value,
    only_if_missing: bool,
) -> anyhow::Result<()> {
    let raw = serde_json::to_string(value)?;
    if only_if_missing {
        settings.compare_and_set_setting(key, None, &raw)?;
    } else {
        settings.set_setting(key, &raw)?;
    }
    Ok(())
}

// Collection endpoints
pub async fn list_collections(State(state): State<AppState>) -> Result<Json<Value>, StatusCode> {
    match state.content_db.list_collections() {
        Ok(collections) => Ok(Json(json!(collections))),
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

pub async fn create_collection(
    State(state): State<AppState>,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    let name = payload
        .get("name")
        .and_then(|value| value.as_str())
        .filter(|name| {
            !name.is_empty()
                && name.chars().all(|character| {
                    character.is_ascii_lowercase() || character.is_ascii_digit() || character == '_'
                })
        })
        .ok_or(StatusCode::BAD_REQUEST)?;
    let schema = payload.get("schema").ok_or(StatusCode::BAD_REQUEST)?;

    if state
        .content_db
        .get_collection(name)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
        .is_some()
        || state
            .plugin_db
            .get_table_owner(name)
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?
            .is_some()
    {
        return Err(StatusCode::CONFLICT);
    }

    state.content_db.create_collection(name, schema).map_err(|error| {
        tracing::error!("Failed to create collection {}: {}", name, error);
        StatusCode::INTERNAL_SERVER_ERROR
    })?;

    Ok(Json(json!({ "name": name, "schema": schema })))
}

pub async fn get_collection(
    State(state): State<AppState>,
    Path(name): Path<String>,
) -> Result<Json<Value>, StatusCode> {
    match state.content_db.get_collection(&name) {
        Ok(Some(schema)) => Ok(Json(json!({ "name": name, "schema": schema }))),
        Ok(None) => Err(StatusCode::NOT_FOUND),
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

pub async fn list_collection_items(
    State(state): State<AppState>,
    Path(name): Path<String>,
    Query(params): Query<PaginationParams>,
) -> Result<Json<Value>, StatusCode> {
    // Check if this is a plugin-owned table
    match state.plugin_db.get_table_owner(&name) {
        Ok(Some(_)) => {
            // It's a plugin table - now with pagination support
            let items = state
                .plugin_db
                .list_plugin_table_items_paginated(&name, params.limit, params.offset)
                .map_err(|e| {
                    tracing::error!("Failed to list plugin table items: {}", e);
                    StatusCode::INTERNAL_SERVER_ERROR
                })?;

            let total = state
                .plugin_db
                .count_plugin_table_items(&name)
                .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

            let result: Vec<Value> = items
                .into_iter()
                .map(|(id, data)| {
                    json!({
                        "id": id,
                        "data": data,
                    })
                })
                .collect();

            Ok(Json(json!({
                "items": result,
                "total": total,
                "limit": params.limit,
                "offset": params.offset.unwrap_or(0),
            })))
        }
        Ok(None) => {
            // It's a regular collection with pagination
            let items = state
                .content_db
                .list_collection_items_paginated(&name, params.limit, params.offset)
                .map_err(|e| {
                    tracing::error!("Failed to list collection items: {}", e);
                    StatusCode::INTERNAL_SERVER_ERROR
                })?;

            let total = state
                .content_db
                .count_collection_items(&name)
                .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

            let result: Vec<Value> = items
                .into_iter()
                .map(|(id, data)| {
                    json!({
                        "id": id,
                        "data": data,
                    })
                })
                .collect();

            Ok(Json(json!({
                "items": result,
                "total": total,
                "limit": params.limit,
                "offset": params.offset.unwrap_or(0),
            })))
        }
        Err(e) => {
            tracing::error!("Failed to check table owner: {}", e);
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
    }
}

pub async fn get_collection_item(
    State(state): State<AppState>,
    Path((name, id)): Path<(String, String)>,
) -> Result<Json<Value>, StatusCode> {
    match state.content_db.get_collection_item(&name, &id) {
        Ok(Some(data)) => Ok(Json(json!({ "id": id, "data": data }))),
        Ok(None) => Err(StatusCode::NOT_FOUND),
        Err(_) => Err(StatusCode::INTERNAL_SERVER_ERROR),
    }
}

pub async fn create_collection_item(
    State(state): State<AppState>,
    Path(name): Path<String>,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    let id = payload
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or(StatusCode::BAD_REQUEST)?;
    let data = payload.get("data").ok_or(StatusCode::BAD_REQUEST)?;

    // Check if this is a plugin-owned table
    match state.plugin_db.get_table_owner(&name) {
        Ok(Some(plugin_id)) => {
            // It's a plugin table - use insert_plugin_table
            match state
                .plugin_db
                .insert_plugin_table(&plugin_id, &name, id, data)
            {
                Ok(_) => {
                    state.global_extensions.invalidate_public_route_cache();
                    Ok(Json(json!({ "id": id })))
                }
                Err(e) => {
                    tracing::error!("Failed to insert into plugin table {}: {}", name, e);
                    Err(StatusCode::INTERNAL_SERVER_ERROR)
                }
            }
        }
        Ok(None) => {
            // It's a regular collection
            match state.content_db.create_collection_item(id, &name, data) {
                Ok(_) => {
                    state.global_extensions.invalidate_public_route_cache();
                    Ok(Json(json!({ "id": id })))
                }
                Err(e) => {
                    tracing::error!("Failed to create collection item: {}", e);
                    Err(StatusCode::INTERNAL_SERVER_ERROR)
                }
            }
        }
        Err(e) => {
            tracing::error!("Failed to check table owner: {}", e);
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
    }
}

pub async fn update_collection_item(
    State(state): State<AppState>,
    Path((name, id)): Path<(String, String)>,
    Json(payload): Json<Value>,
) -> Result<Json<Value>, StatusCode> {
    let data = payload.get("data").ok_or(StatusCode::BAD_REQUEST)?;

    // Check if this is a plugin-owned table
    match state.plugin_db.get_table_owner(&name) {
        Ok(Some(plugin_id)) => {
            // It's a plugin table - use update_plugin_table
            match state
                .plugin_db
                .update_plugin_table(&plugin_id, &name, &id, data)
            {
                Ok(_) => {
                    state.global_extensions.invalidate_public_route_cache();
                    Ok(Json(json!({ "id": id })))
                }
                Err(e) => {
                    tracing::error!("Failed to update plugin table {}: {}", name, e);
                    Err(StatusCode::INTERNAL_SERVER_ERROR)
                }
            }
        }
        Ok(None) => {
            // It's a regular collection
            match state.content_db.update_collection_item(&name, &id, data) {
                Ok(_) => {
                    state.global_extensions.invalidate_public_route_cache();
                    Ok(Json(json!({ "id": id })))
                }
                Err(e) => {
                    tracing::error!("Failed to update collection item: {}", e);
                    Err(StatusCode::INTERNAL_SERVER_ERROR)
                }
            }
        }
        Err(e) => {
            tracing::error!("Failed to check table owner: {}", e);
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
    }
}

pub async fn delete_collection_item(
    State(state): State<AppState>,
    Path((name, id)): Path<(String, String)>,
) -> Result<StatusCode, StatusCode> {
    // Check if this is a plugin-owned table
    match state.plugin_db.get_table_owner(&name) {
        Ok(Some(plugin_id)) => {
            // It's a plugin table - use delete_plugin_table
            match state
                .plugin_db
                .delete_plugin_table(&plugin_id, &name, &id)
            {
                Ok(_) => {
                    state.global_extensions.invalidate_public_route_cache();
                    Ok(StatusCode::NO_CONTENT)
                }
                Err(e) => {
                    tracing::error!("Failed to delete from plugin table {}: {}", name, e);
                    Err(StatusCode::INTERNAL_SERVER_ERROR)
                }
            }
        }
        Ok(None) => {
            // It's a regular collection
            match state.content_db.delete_collection_item(&name, &id) {
                Ok(_) => {
                    state.global_extensions.invalidate_public_route_cache();
                    Ok(StatusCode::NO_CONTENT)
                }
                Err(e) => {
                    tracing::error!("Failed to delete collection item: {}", e);
                    Err(StatusCode::INTERNAL_SERVER_ERROR)
                }
            }
        }
        Err(e) => {
            tracing::error!("Failed to check table owner: {}", e);
            Err(StatusCode::INTERNAL_SERVER_ERROR)
        }
    }
}

/// Serve theme static assets with CSS minification
pub async fn serve_theme_asset(
    State(state): State<AppState>,
    Path(path): Path<String>,
) -> Result<Response, StatusCode> {
    // Get themes directory from registry
    let themes_dir = state.theme_registry.themes_dir().to_path_buf();
    let file_path = themes_dir.join(&path);

    // Security: prevent path traversal (use async canonicalize)
    let canonical = tokio::fs::canonicalize(&file_path)
        .await
        .map_err(|_| StatusCode::NOT_FOUND)?;
    let themes_canonical = tokio::fs::canonicalize(&themes_dir)
        .await
        .map_err(|_| StatusCode::NOT_FOUND)?;
    if !canonical.starts_with(&themes_canonical) {
        return Err(StatusCode::FORBIDDEN);
    }

    // Check if file exists (metadata is async)
    let metadata = tokio::fs::metadata(&canonical)
        .await
        .map_err(|_| StatusCode::NOT_FOUND)?;
    if !metadata.is_file() {
        return Err(StatusCode::NOT_FOUND);
    }

    // Determine content type
    let extension = canonical.extension().and_then(|e| e.to_str()).unwrap_or("");
    let content_type = match extension {
        "css" => "text/css; charset=utf-8",
        "js" => "application/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "eot" => "application/vnd.ms-fontobject",
        _ => "application/octet-stream",
    };

    // For CSS files, minify and cache
    if extension == "css" {
        let cache_key = canonical.to_string_lossy().to_string();

        // Try cache first
        if let Ok(cache) = CSS_FILE_CACHE.read() {
            if let Some(cached) = cache.get(&cache_key) {
                return Ok(Response::builder()
                    .status(StatusCode::OK)
                    .header(header::CONTENT_TYPE, content_type)
                    .header(header::CACHE_CONTROL, "public, max-age=31536000")
                    .body(Body::from(cached.clone()))
                    .unwrap());
            }
        }

        // Read and minify (async I/O)
        let content = tokio::fs::read_to_string(&canonical)
            .await
            .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        let minified = CSS_MINIFIER
            .minify_css(&content)
            .map(|r| r.code)
            .unwrap_or(content);

        // Cache the result
        if let Ok(mut cache) = CSS_FILE_CACHE.write() {
            cache.insert(cache_key, minified.clone());
        }

        return Ok(Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, content_type)
            .header(header::CACHE_CONTROL, "public, max-age=31536000")
            .body(Body::from(minified))
            .unwrap());
    }

    // For other files, serve as-is (async I/O)
    let content = tokio::fs::read(&canonical)
        .await
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;

    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::CACHE_CONTROL, "public, max-age=31536000")
        .body(Body::from(content))
        .unwrap())
}

#[cfg(test)]
mod cookie_consent_tests {
    use super::{
        cookie_consent_defaults, seo_defaults, valid_consent_integrations,
        valid_cookie_consent_settings, valid_page_seo, valid_seo_settings,
        valid_seo_settings_for_environment,
    };
    use serde_json::json;

    #[test]
    fn ico_upload_detection_and_media_serving_use_icon_mime() {
        let mut bytes = vec![0_u8; 22];
        bytes[..6].copy_from_slice(&[0, 0, 1, 0, 1, 0]);
        assert_eq!(super::detect_image_type(&bytes), Some(("ico", "image/x-icon")));
        assert_eq!(super::content_type_for_filename("favicon.ico"), Some("image/x-icon"));
        assert_eq!(super::detect_image_type(&bytes[..6]), None);
        bytes[4] = 0;
        assert_eq!(super::detect_image_type(&bytes), None);
    }

    #[test]
    fn default_cookie_consent_settings_are_valid() {
        assert!(valid_cookie_consent_settings(&cookie_consent_defaults()));
    }

    #[test]
    fn cookie_consent_settings_reject_scriptable_colors_and_urls() {
        let mut settings = cookie_consent_defaults();
        settings["primary_color"] = json!("red;display:none");
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["policy_url"] = json!("javascript:alert(1)");
        assert!(!valid_cookie_consent_settings(&settings));
    }

    #[test]
    fn cookie_consent_settings_reject_unknown_fields_and_invalid_bounds() {
        let mut settings = cookie_consent_defaults();
        settings["arbitrary_html"] = json!("<script></script>");
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["expiry_days"] = json!(0);
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["cookie_name"] = json!("bad cookie; path=/");
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["same_site"] = json!("Invalid");
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["same_site"] = json!("None");
        settings["secure_policy"] = json!("never");
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["cookie_domain"] = json!("-invalid.example.com");
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["overlay_opacity"] = json!(91);
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["max_width"] = json!(279);
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["shadow_strength"] = json!(101);
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["z_index"] = json!(999);
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["custom_class"] = json!("safe-class\"><script>");
        assert!(!valid_cookie_consent_settings(&settings));

        let mut settings = cookie_consent_defaults();
        settings["unclassified_script_policy"] = json!("allow");
        assert!(!valid_cookie_consent_settings(&settings));
    }

    #[test]
    fn consent_integrations_require_unique_safe_external_scripts() {
        assert!(valid_consent_integrations(&json!([{
            "id": "site-runtime", "label": "Site runtime", "category": "necessary",
            "placement": "head", "src": "https://cdn.example.com/runtime.js", "enabled": true
        }])));
        assert!(!valid_consent_integrations(&json!([{
            "id": "bad", "label": "Bad", "category": "analytics",
            "src": "javascript:alert(1)", "enabled": true
        }])));
        assert!(!valid_consent_integrations(&json!([{
            "id": "bad-placement", "label": "Bad placement", "category": "analytics",
            "placement": "sidebar", "src": "https://cdn.example.com/analytics.js", "enabled": true
        }])));
        assert!(valid_consent_integrations(&json!([{
            "id": "ga4", "label": "Google Analytics 4", "provider": "google_analytics",
            "measurement_id": "G-ABC12345", "category": "analytics",
            "placement": "head", "enabled": true
        }])));
        assert!(!valid_consent_integrations(&json!([{
            "id": "ga4", "label": "Google Analytics 4", "provider": "google_analytics",
            "measurement_id": "UA-12345-1", "category": "analytics",
            "placement": "head", "enabled": true
        }])));
        assert!(!valid_consent_integrations(&json!([{
            "id": "ga4", "label": "Google Analytics 4", "provider": "google_analytics",
            "measurement_id": "G-ABC12345", "category": "marketing",
            "placement": "head", "enabled": true
        }])));
    }

    #[test]
    fn default_seo_settings_are_valid() {
        assert!(valid_seo_settings(&seo_defaults()));
        let mut production = seo_defaults();
        production["site_url"] = json!("http://example.com");
        assert!(!valid_seo_settings_for_environment(&production, true));
        production["site_url"] = json!("https://example.com");
        assert!(valid_seo_settings_for_environment(&production, true));
    }

    #[test]
    fn seo_settings_reject_untrusted_origins_and_template_tokens() {
        let mut settings = seo_defaults();
        settings["site_url"] = json!("https://user@example.com");
        assert!(!valid_seo_settings(&settings));

        let mut settings = seo_defaults();
        settings["title_template"] = json!("%page% | %unknown%");
        assert!(!valid_seo_settings(&settings));

        let mut settings = seo_defaults();
        settings["default_social_image"] = json!("javascript:alert(1)");
        assert!(!valid_seo_settings(&settings));

        let mut settings = seo_defaults();
        settings["default_social_image"] = json!("//evil.example/card.jpg");
        assert!(!valid_seo_settings(&settings));

        let mut settings = seo_defaults();
        settings["default_social_image"] = json!("https://user:secret@example.com/card.jpg");
        assert!(!valid_seo_settings(&settings));

        let mut settings = seo_defaults();
        settings["site_url"] = json!("https://example.com/subdirectory");
        assert!(!valid_seo_settings(&settings));

        let mut settings = seo_defaults();
        settings["robots_extra"] = json!("Sitemap: https://evil.example/sitemap.xml");
        assert!(!valid_seo_settings(&settings));

        let mut settings = seo_defaults();
        settings["robots_extra"] = json!("User-agent: *\nDisallow: private\n<script>");
        assert!(!valid_seo_settings(&settings));

        let mut settings = seo_defaults();
        settings["robots_extra"] = json!("User-agent: ExampleBot\nAllow: /public/\nDisallow: /private/");
        assert!(valid_seo_settings(&settings));
    }

    #[test]
    fn page_seo_validates_bounds_and_public_urls() {
        assert!(valid_page_seo(&json!({
            "seo": {
                "title": "A useful title",
                "social_image": "/uploads/card.jpg",
                "sitemap_priority": 0.7,
                "change_frequency": "weekly"
            }
        })));
        assert!(!valid_page_seo(&json!({
            "seo": { "social_image": "javascript:alert(1)" }
        })));
        assert!(!valid_page_seo(&json!({
            "seo": { "sitemap_priority": 2.0 }
        })));
    }
}

#[cfg(test)]
mod page_site_elements_tests {
    use super::*;

    #[test]
    fn editors_can_preserve_but_not_substitute_page_site_elements() {
        let plain = json!({"root": {}});
        let original = json!({"root": {}, "localization": {"site_elements": {"navigation": {"logo_text": "Legacy"}}}});
        let changed = json!({"root": {}, "localization": {"site_elements": {"navigation": {"logo_text": "Replacement"}}}});
        assert!(can_write_page_site_elements("editor", &plain, None));
        assert!(!can_write_page_site_elements("editor", &original, None));
        assert!(can_write_page_site_elements(
            "editor",
            &original,
            Some(&original)
        ));
        assert!(!can_write_page_site_elements(
            "editor",
            &changed,
            Some(&original)
        ));
        assert!(!can_write_page_site_elements(
            "editor",
            &plain,
            Some(&original)
        ));
        assert!(can_write_page_site_elements(
            "admin",
            &changed,
            Some(&original)
        ));
    }
}

#[cfg(test)]
mod page_write_result_tests {
    use super::*;

    #[test]
    fn save_success_requires_an_affected_row_and_conflicts_are_distinct() {
        assert_eq!(page_write_result(Ok(1)), Ok(()));
        assert_eq!(page_write_result(Ok(0)), Err(StatusCode::NOT_FOUND));
        assert_eq!(page_write_result(Err(crate::content_repository::ProtectedSiteElementsChanged.into())), Err(StatusCode::CONFLICT));
        assert_eq!(page_write_result(Err(anyhow::anyhow!("database unavailable"))), Err(StatusCode::INTERNAL_SERVER_ERROR));
    }
}

#[cfg(test)]
mod palette_revision_tests {
    use super::*;

    #[test]
    fn revisions_default_legacy_requests_to_zero_and_reject_invalid_values() {
        assert_eq!(request_palette_revision(&json!({})), Ok(0));
        assert_eq!(request_palette_revision(&json!({"palette_revision": 7})), Ok(7));
        for value in [json!(-1), json!(1.5), json!("7"), Value::Null] {
            assert_eq!(request_palette_revision(&json!({"palette_revision": value})), Err(StatusCode::BAD_REQUEST));
        }
        assert_eq!(page_write_result(Err(crate::settings_repository::PaletteChanged.into())), Err(StatusCode::CONFLICT));
    }
}
