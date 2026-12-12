//! Non-destructive responsive delivery for local uploaded raster images.
//! ImageMagick is isolated to explicit JPEG/PNG/WebP coders with bounded resources.
use axum::{
    body::Body,
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use std::{
    path::{Path, PathBuf},
    sync::LazyLock,
    time::Duration,
};
use tokio::{
    io::{AsyncReadExt, AsyncSeekExt},
    process::Command,
    sync::Semaphore,
};

pub const WIDTHS: &[u32] = &[160, 320, 480, 640, 960, 1280, 1920, 2560];
static WORKERS: LazyLock<Semaphore> = LazyLock::new(|| Semaphore::new(2));
static DIMENSIONS: LazyLock<quick_cache::sync::Cache<PathBuf, Option<(u32, u32)>>> =
    LazyLock::new(|| quick_cache::sync::Cache::new(1024));

#[derive(Default, Deserialize)]
pub struct ImageQuery {
    pub width: Option<u32>,
}

fn coder(filename: &str) -> Option<&'static str> {
    match filename.rsplit('.').next()?.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => Some("jpeg"),
        "png" => Some("png"),
        "webp" => Some("webp"),
        _ => None,
    }
}

async fn source(root: &Path, filename: &str) -> Option<PathBuf> {
    if !crate::media::valid_image_filename(filename) || coder(filename).is_none() {
        return None;
    }
    let path = root.join(filename);
    let meta = tokio::fs::symlink_metadata(&path).await.ok()?;
    if !meta.is_file() || meta.len() > 20 * 1024 * 1024 {
        return None;
    }
    tokio::fs::canonicalize(path).await.ok()
}

fn limits(command: &mut Command) {
    command.args([
        "-limit", "thread", "1", "-limit", "memory", "256MiB", "-limit", "map", "0", "-limit",
        "disk", "0", "-limit", "time", "12",
    ]);
    command.kill_on_drop(true);
}

/// APNG's animation control is before IDAT; WebP's VP8X flag marks animation.
/// Inspect headers without decoding or trusting a file extension alone.
async fn animated(path: &Path) -> Option<bool> {
    let mut file = tokio::fs::File::open(path).await.ok()?;
    let mut header = [0u8; 21];
    let read = file.read(&mut header).await.ok()?;
    if read >= 21 && &header[..4] == b"RIFF" && &header[8..16] == b"WEBPVP8X" {
        return Some(header[20] & 2 != 0);
    }
    if read >= 8 && &header[..8] == b"\x89PNG\r\n\x1a\n" {
        file.seek(std::io::SeekFrom::Start(8)).await.ok()?;
        let mut offset = 8u64;
        loop {
            let mut chunk = [0u8; 8];
            file.read_exact(&mut chunk).await.ok()?;
            if &chunk[4..] == b"acTL" {
                return Some(true);
            }
            if &chunk[4..] == b"IDAT" || &chunk[4..] == b"IEND" {
                break;
            }
            offset += 12 + u64::from(u32::from_be_bytes(chunk[..4].try_into().ok()?));
            if offset > 20 * 1024 * 1024 {
                return None;
            }
            file.seek(std::io::SeekFrom::Start(offset)).await.ok()?;
        }
    }
    Some(false)
}

async fn probe(path: &Path) -> Option<(u32, u32)> {
    if let Some(value) = DIMENSIONS.get(path) {
        return value;
    }
    if animated(path).await? {
        DIMENSIONS.insert(path.to_path_buf(), None);
        return None;
    }
    let _permit = tokio::time::timeout(Duration::from_secs(3), WORKERS.acquire())
        .await
        .ok()?
        .ok()?;
    let mut command = Command::new("identify");
    limits(&mut command);
    let input = format!("{}:{}[0]", coder(path.to_str()?)?, path.display());
    command.args(["-ping", "-format", "%w %h %[orientation]", &input]);
    let output = tokio::time::timeout(Duration::from_secs(4), command.output())
        .await
        .ok()?
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = std::str::from_utf8(&output.stdout).ok()?;
    let mut parts = text.split_whitespace();
    let mut width: u32 = parts.next()?.parse().ok()?;
    let mut height: u32 = parts.next()?.parse().ok()?;
    if matches!(
        parts.next(),
        Some("LeftTop" | "RightTop" | "RightBottom" | "LeftBottom")
    ) {
        std::mem::swap(&mut width, &mut height);
    }
    let result = if width > 0 && height > 0 && u64::from(width) * u64::from(height) <= 40_000_000 {
        Some((width, height))
    } else {
        None
    };
    DIMENSIONS.insert(path.to_path_buf(), result);
    result
}

pub async fn dimensions(root: &Path, filename: &str) -> Option<(u32, u32)> {
    probe(&source(root, filename).await?).await
}

/// Derived files live outside the media listing and never replace the original.
pub async fn variant(root: &Path, filename: &str, width: u32) -> Option<Vec<u8>> {
    if !WIDTHS.contains(&width) {
        return None;
    }
    let path = source(root, filename).await?;
    probe(&path).await?;
    let cache_dir = root.join(".variants-v1");
    tokio::fs::create_dir_all(&cache_dir).await.ok()?;
    if !tokio::fs::symlink_metadata(&cache_dir)
        .await
        .ok()?
        .file_type()
        .is_dir()
    {
        return None;
    }
    let cached = cache_dir.join(format!("{filename}-{width}.webp"));
    if let Ok(bytes) = tokio::fs::read(&cached).await {
        return Some(bytes);
    }
    let _permit = tokio::time::timeout(Duration::from_secs(3), WORKERS.acquire())
        .await
        .ok()?
        .ok()?;
    if let Ok(bytes) = tokio::fs::read(&cached).await {
        return Some(bytes);
    }
    let mut command = Command::new("convert");
    limits(&mut command);
    let input = format!("{}:{}[0]", coder(filename)?, path.display());
    command.args([
        &input,
        "-auto-orient",
        "-resize",
        &format!("{width}x>"),
        "+profile",
        "!icc,*",
        "-quality",
        "82",
        "webp:-",
    ]);
    let output = tokio::time::timeout(Duration::from_secs(15), command.output())
        .await
        .ok()?
        .ok()?;
    if !output.status.success() || !output.stdout.starts_with(b"RIFF") {
        return None;
    }
    let temp = cache_dir.join(format!("{}.tmp", uuid::Uuid::new_v4()));
    if tokio::fs::write(&temp, &output.stdout).await.is_ok() {
        if tokio::fs::rename(&temp, &cached).await.is_err() {
            let _ = tokio::fs::remove_file(temp).await;
        }
    }
    Some(output.stdout)
}

pub async fn response(
    root: &Path,
    filename: &str,
    query: &ImageQuery,
) -> Result<Option<Response>, StatusCode> {
    let Some(width) = query.width else {
        return Ok(None);
    };
    if !WIDTHS.contains(&width) {
        return Err(StatusCode::BAD_REQUEST);
    }
    if !crate::media::valid_image_filename(filename) {
        return Err(StatusCode::BAD_REQUEST);
    }
    if let Some(bytes) = variant(root, filename, width).await {
        return Ok(Some(
            (
                [
                    (header::CONTENT_TYPE, "image/webp"),
                    (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
                    (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
                ],
                Body::from(bytes),
            )
                .into_response(),
        ));
    }
    // Never cache a transient encoder failure as a full-size immutable variant.
    let mut fallback =
        axum::response::Redirect::temporary(&format!("/uploads/{filename}")).into_response();
    fallback
        .headers_mut()
        .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    Ok(Some(fallback))
}

pub async fn delete_variants(root: &Path, filename: &str) {
    DIMENSIONS.remove(&root.join(filename));
    for width in WIDTHS {
        let _ = tokio::fs::remove_file(
            root.join(".variants-v1")
                .join(format!("{filename}-{width}.webp")),
        )
        .await;
    }
}

fn css_length(style: &str, variable: &str) -> Option<String> {
    let value = style
        .split(';')
        .filter_map(|rule| rule.trim().split_once(':'))
        .find(|(property, _)| property.trim() == variable)?
        .1
        .trim();
    for unit in ["rem", "px", "vw", "vh"] {
        if let Some(number) = value
            .strip_suffix(unit)
            .and_then(|value| value.parse::<f64>().ok())
        {
            if number.is_finite() && number > 0.0 && number <= 10_000.0 {
                return Some(format!("{number}{unit}"));
            }
        }
    }
    None
}

fn logo_sizes(style: &str, width: u32, height: u32) -> String {
    let display_height =
        css_length(style, "--navbar-logo-image-height").unwrap_or_else(|| "2.5rem".into());
    let size = format!(
        "calc({display_height} * {:.6})",
        f64::from(width) / f64::from(height)
    );
    if let Some(max_width) = css_length(style, "--navbar-logo-image-width") {
        format!("min({size}, {max_width})")
    } else {
        size
    }
}

/// Enhance rendered output rather than saved content, covering native/WASM blocks,
/// rich text, raw HTML and already-published pages through the same pipeline.
pub async fn enhance_html(html: &str, root: &Path) -> String {
    let mut edits = Vec::new();
    let mut known = std::collections::HashMap::new();
    let mut logo_style = "";
    for tag in crate::html_tags::start_tags(html) {
        if tag.attribute("class").is_some_and(|attr| {
            attr.value
                .split_whitespace()
                .any(|name| name == "navbar__logo")
        }) {
            logo_style = tag.attribute("style").map_or("", |attr| attr.value);
        }
        if !tag.name.eq_ignore_ascii_case("img")
            || tag.attribute("data-no-optimize").is_some()
            || tag.attribute("srcset").is_some()
        {
            continue;
        }
        let Some(src) = tag.attribute("src") else {
            continue;
        };
        let filename = if let Some(filename) = src.value.strip_prefix("/uploads/") {
            filename.to_string()
        } else {
            let Ok(url) = url::Url::parse(src.value) else {
                continue;
            };
            let Some(public) = std::env::var("CMS_PUBLIC_URL")
                .ok()
                .and_then(|value| url::Url::parse(&value).ok())
            else {
                continue;
            };
            if url.origin() != public.origin() || url.query().is_some() || url.fragment().is_some()
            {
                continue;
            }
            let Some(filename) = url.path().strip_prefix("/uploads/") else {
                continue;
            };
            filename.to_string()
        };
        let dimensions = if let Some(value) = known.get(&filename) {
            *value
        } else {
            let value = dimensions(root, &filename).await;
            known.insert(filename.clone(), value);
            value
        };
        let Some((width, height)) = dimensions else {
            continue;
        };
        if width < WIDTHS[0] {
            continue;
        }
        let candidates = WIDTHS
            .iter()
            .copied()
            .take_while(|candidate| {
                *candidate < width
                    || WIDTHS.iter().copied().find(|step| *step >= width) == Some(*candidate)
            })
            .map(|candidate| {
                format!(
                    "/uploads/{filename}?width={candidate} {}w",
                    candidate.min(width)
                )
            })
            .collect::<Vec<_>>();
        let default_width = WIDTHS
            .iter()
            .copied()
            .find(|candidate| *candidate >= width.min(1280))
            .unwrap();
        edits.push((
            src.range.clone(),
            format!("src=\"/uploads/{filename}?width={default_width}\""),
        ));
        let mut attributes = format!(" srcset=\"{}\"", candidates.join(", "));
        if tag.attribute("sizes").is_none() {
            let sizes = if tag
                .attribute("loading")
                .is_some_and(|attr| attr.value.eq_ignore_ascii_case("lazy"))
            {
                "auto, 100vw".to_string()
            } else if tag.attribute("class").is_some_and(|attr| {
                attr.value
                    .split_whitespace()
                    .any(|name| name == "navbar__logo-image")
            }) {
                logo_sizes(logo_style, width, height)
            } else if let Some(width) = tag
                .attribute("width")
                .and_then(|attr| attr.value.parse::<u32>().ok())
            {
                format!("{width}px")
            } else {
                "100vw".to_string()
            };
            attributes.push_str(&format!(" sizes=\"{sizes}\""));
        }
        // Existing display dimensions may intentionally specify a crop or aspect ratio.
        if tag.attribute("width").is_none() && tag.attribute("height").is_none() {
            attributes.push_str(&format!(" width=\"{width}\" height=\"{height}\""));
        }
        if tag.attribute("decoding").is_none() {
            attributes.push_str(" decoding=\"async\"");
        }
        let point = tag.insertion_point(html);
        edits.push((point..point, attributes));
    }
    let mut result = html.to_string();
    edits.sort_by_key(|(range, _)| std::cmp::Reverse(range.start));
    for (range, value) in edits {
        result.replace_range(range, &value);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn converts_real_upload_to_smaller_webp_and_preserves_original() {
        let root = std::env::temp_dir().join(format!("benri-media-{}", uuid::Uuid::new_v4()));
        tokio::fs::create_dir_all(&root).await.unwrap();
        // A non-square PNG fixture exposes accidental stretching or width descriptor errors.
        let path = root.join("photo.png");
        let output = Command::new("convert")
            .args([
                "-size",
                "1200x800",
                "gradient:red-blue",
                path.to_str().unwrap(),
            ])
            .output()
            .await
            .expect("ImageMagick runtime dependency");
        assert!(output.status.success());
        let original = tokio::fs::read(&path).await.unwrap();
        assert_eq!(dimensions(&root, "photo.png").await, Some((1200, 800)));
        let bytes = variant(&root, "photo.png", 640).await.unwrap();
        assert!(bytes.starts_with(b"RIFF"));
        assert!(bytes.len() < original.len());
        let encoded = root.join("variant.webp");
        tokio::fs::write(&encoded, &bytes).await.unwrap();
        assert_eq!(dimensions(&root, "variant.webp").await, Some((640, 427)));
        assert_eq!(tokio::fs::read(path).await.unwrap(), original);
        assert_eq!(variant(&root, "photo.png", 640).await.unwrap(), bytes);
        assert!(variant(&root, "../photo.png", 640).await.is_none());
        assert!(variant(&root, "photo.png", 641).await.is_none());
        assert!(variant(&root, "photo.svg", 640).await.is_none());
        delete_variants(&root, "photo.png").await;
        assert!(!root.join(".variants-v1/photo.png-640.webp").exists());
        tokio::fs::remove_dir_all(root).await.unwrap();
    }
    #[tokio::test]
    async fn rewrites_existing_content_without_touching_scripts_or_authored_sources() {
        let root = std::env::temp_dir().join(format!("benri-media-{}", uuid::Uuid::new_v4()));
        tokio::fs::create_dir_all(&root).await.unwrap();
        let path = root.join("photo.png");
        assert!(
            Command::new("convert")
                .args(["-size", "1200x800", "xc:blue", path.to_str().unwrap()])
                .output()
                .await
                .unwrap()
                .status
                .success()
        );
        let html = "<!-- <img src='/uploads/photo.png'> --><script>var x=\"<img src='/uploads/photo.png'>\"</script><img src='/uploads/photo.png' class='cta' loading='lazy'><img src='/uploads/photo.png' srcset='/authored.png 1x'><img src='https://external.test/photo.png'>";
        let result = enhance_html(html, &root).await;
        assert!(result.contains("src=\"/uploads/photo.png?width=1280\""));
        assert!(result.contains("width=\"1200\" height=\"800\""));
        assert!(result.contains("sizes=\"auto, 100vw\""));
        assert!(result.contains("?width=640 640w"));
        assert!(result.contains("?width=1280 1200w"));
        assert!(result.contains("<script>var x=\"<img src='/uploads/photo.png'>\"</script>"));
        assert!(result.contains("<img src='/uploads/photo.png' srcset='/authored.png 1x'>"));
        assert!(result.contains("<img src='https://external.test/photo.png'>"));
        assert_eq!(enhance_html(&result, &root).await, result);
        assert_eq!(
            enhance_html("<img src='/uploads/missing.png'>", &root).await,
            "<img src='/uploads/missing.png'>"
        );
        tokio::fs::remove_dir_all(root).await.unwrap();
    }

    #[tokio::test]
    async fn leaves_animation_intact_and_does_not_cache_fallbacks() {
        let root = std::env::temp_dir().join(format!("benri-media-{}", uuid::Uuid::new_v4()));
        tokio::fs::create_dir_all(&root).await.unwrap();
        let path = root.join("animated.webp");
        assert!(
            Command::new("convert")
                .args([
                    "-size",
                    "160x100",
                    "xc:red",
                    "-size",
                    "160x100",
                    "xc:blue",
                    "-delay",
                    "10",
                    "-loop",
                    "0",
                    path.to_str().unwrap()
                ])
                .output()
                .await
                .unwrap()
                .status
                .success()
        );
        assert_eq!(animated(&path).await, Some(true));
        assert!(dimensions(&root, "animated.webp").await.is_none());
        let html = "<img src='/uploads/animated.webp'>";
        assert_eq!(enhance_html(html, &root).await, html);
        let fallback = response(&root, "missing.png", &ImageQuery { width: Some(640) })
            .await
            .unwrap()
            .unwrap();
        assert_eq!(fallback.status(), StatusCode::TEMPORARY_REDIRECT);
        assert_eq!(fallback.headers()[header::CACHE_CONTROL], "no-store");
        assert_eq!(fallback.headers()[header::LOCATION], "/uploads/missing.png");
        let apng = root.join("animated.png");
        tokio::fs::write(&apng, b"\x89PNG\r\n\x1a\n\x00\x00\x00\x08acTL12345678")
            .await
            .unwrap();
        assert_eq!(animated(&apng).await, Some(true));
        tokio::fs::remove_dir_all(root).await.unwrap();
    }

    #[test]
    fn navigation_slot_uses_configured_height_and_intrinsic_aspect_ratio() {
        assert_eq!(
            logo_sizes(
                "--navbar-logo-image-height:80px;--navbar-logo-image-width:160px",
                540,
                270
            ),
            "min(calc(80px * 2.000000), 160px)"
        );
        assert_eq!(logo_sizes("", 540, 540), "calc(2.5rem * 1.000000)");
    }

    #[tokio::test]
    async fn rejects_disguised_files_and_symlinks() {
        let root = std::env::temp_dir().join(format!("benri-media-{}", uuid::Uuid::new_v4()));
        tokio::fs::create_dir_all(&root).await.unwrap();
        tokio::fs::write(
            root.join("fake.png"),
            b"<svg xmlns='http://www.w3.org/2000/svg' />",
        )
        .await
        .unwrap();
        assert!(dimensions(&root, "fake.png").await.is_none());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(root.join("fake.png"), root.join("link.png")).unwrap();
            assert!(source(&root, "link.png").await.is_none());
        }
        tokio::fs::remove_dir_all(root).await.unwrap();
    }
}
