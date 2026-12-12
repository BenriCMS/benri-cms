//! Non-destructive responsive delivery for local uploaded raster images.
//! Decoders have a process privilege boundary: root Core drops decoder identity
//! and capabilities, non-root Core requires namespace isolation. No same-identity
//! fallback decodes untrusted images with Core's ambient credentials.
use axum::{
    body::Body,
    http::{StatusCode, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use std::{
    io,
    path::{Path, PathBuf},
    sync::{Arc, LazyLock, Mutex, Weak},
    time::Duration,
};
use tokio::{
    io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt},
    process::Command,
    sync::{OwnedMutexGuard, Semaphore},
    time::{Instant, timeout, timeout_at},
};

pub const WIDTHS: &[u32] = &[160, 320, 480, 640, 960, 1280, 1920, 2560];
static WORKERS: LazyLock<Semaphore> = LazyLock::new(|| Semaphore::new(2));
// Metadata inspection has its own capacity: long-running encoders do not occupy it.
static PROBES: LazyLock<Semaphore> = LazyLock::new(|| Semaphore::new(1));
const ENHANCEMENT_BUDGET: Duration = Duration::from_millis(150);
const HEADER_SCAN_BUDGET: Duration = Duration::from_millis(50);
const MAX_PNG_CHUNKS: usize = 128;
type OriginalMutex = tokio::sync::Mutex<()>;
static ORIGINALS: LazyLock<Mutex<std::collections::HashMap<PathBuf, Weak<OriginalMutex>>>> =
    LazyLock::new(|| Mutex::new(std::collections::HashMap::new()));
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

/// Serialises publication and deletion for one original. Hold the returned guard
/// across original removal AND delete_variants, including cleanup-only retries.
pub async fn lock_original(root: &Path, filename: &str) -> io::Result<OwnedMutexGuard<()>> {
    if !crate::media::valid_image_filename(filename) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Invalid image filename",
        ));
    }
    let key = tokio::fs::canonicalize(root).await?.join(filename);
    let mutex = {
        let mut locks = ORIGINALS.lock().unwrap_or_else(|error| error.into_inner());
        if let Some(lock) = locks.get(&key).and_then(Weak::upgrade) {
            lock
        } else {
            // Weak slots never evict a live guard, so distinct locks for the same
            // original cannot arise under cache pressure.
            locks.retain(|_, value| value.strong_count() > 0);
            let lock = Arc::new(OriginalMutex::new(()));
            locks.insert(key, Arc::downgrade(&lock));
            lock
        }
    };
    Ok(mutex.lock_owned().await)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum DecoderBoundary {
    SeparateUid,
    Namespaces,
}

// Read kernel-reported credentials, never USER/HOME or another caller-controlled
// environment variable. Missing /proc means the stricter namespace path.
fn decoder_boundary() -> DecoderBoundary {
    static BOUNDARY: LazyLock<DecoderBoundary> = LazyLock::new(|| {
        let root = std::fs::read_to_string("/proc/self/status")
            .ok()
            .is_some_and(|status| {
                status
                    .lines()
                    .find(|line| line.starts_with("Uid:"))
                    .and_then(|line| line.split_whitespace().nth(2))
                    == Some("0")
            });
        if root {
            DecoderBoundary::SeparateUid
        } else {
            DecoderBoundary::Namespaces
        }
    });
    *BOUNDARY
}

fn decoder_input(path: &Path) -> PathBuf {
    match decoder_boundary() {
        DecoderBoundary::SeparateUid => path.to_path_buf(),
        DecoderBoundary::Namespaces => PathBuf::from("/input"),
    }
}

fn isolated_decoder(tool: &str, path: &Path) -> Command {
    decoder_command(tool, path, decoder_boundary())
}

fn decoder_command(tool: &str, path: &Path, boundary: DecoderBoundary) -> Command {
    if boundary == DecoderBoundary::SeparateUid {
        // Stock Docker runs Core as root. The decoder gets a distinct UID/GID,
        // no supplementary groups/capabilities and no environment credentials.
        // This is a process-credential boundary, NOT filesystem/network isolation.
        let mut command = Command::new("/usr/bin/setpriv");
        command.env_clear();
        command.args([
            "--reuid=65534",
            "--regid=65534",
            "--clear-groups",
            "--no-new-privs",
            "--bounding-set=-all",
            "--inh-caps=-all",
            "--ambient-caps=-all",
        ]);
        command.arg(format!("/usr/bin/{tool}"));
        command.kill_on_drop(true);
        return command;
    }
    // An unprivileged Core cannot create a separate UID. Require namespaces:
    // private process/network trees, system libraries, one read-only input and
    // private scratch space; no CMS application directory or upload volume.
    let mut command = Command::new("/usr/bin/bwrap");
    command.env_clear();
    command.args([
        "--unshare-all",
        "--die-with-parent",
        "--new-session",
        "--cap-drop",
        "ALL",
        "--clearenv",
        "--setenv",
        "PATH",
        "/usr/bin:/bin",
        "--ro-bind",
        "/usr",
        "/usr",
    ]);
    for directory in ["/lib", "/lib64", "/etc/ImageMagick-6"] {
        if Path::new(directory).exists() {
            command.args(["--ro-bind", directory, directory]);
        }
    }
    if Path::new("/etc/ld.so.cache").exists() {
        command.args(["--ro-bind", "/etc/ld.so.cache", "/etc/ld.so.cache"]);
    }
    command.args(["--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"]);
    command.arg("--ro-bind").arg(path).arg("/input");
    command.arg("--chdir").arg("/tmp");
    command.arg(format!("/usr/bin/{tool}"));
    command.kill_on_drop(true);
    command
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
    // Start the deadline before the first open/read, not just inside the loop.
    let deadline = Instant::now() + HEADER_SCAN_BUDGET;
    timeout_at(deadline, async {
        let mut file = tokio::fs::File::open(path).await.ok()?;
        let mut header = [0u8; 21];
        let read = file.read(&mut header).await.ok()?;
        if read >= 21 && &header[..4] == b"RIFF" && &header[8..16] == b"WEBPVP8X" {
            return Some(header[20] & 2 != 0);
        }
        if read >= 8 && &header[..8] == b"\x89PNG\r\n\x1a\n" {
            file.seek(std::io::SeekFrom::Start(8)).await.ok()?;
            let mut offset = 8u64;
            for _ in 0..MAX_PNG_CHUNKS {
                let mut chunk = [0u8; 8];
                file.read_exact(&mut chunk).await.ok()?;
                if &chunk[4..] == b"acTL" {
                    return Some(true);
                }
                if &chunk[4..] == b"IDAT" || &chunk[4..] == b"IEND" {
                    return Some(false);
                }
                offset += 12 + u64::from(u32::from_be_bytes(chunk[..4].try_into().ok()?));
                if offset > 20 * 1024 * 1024 {
                    return None;
                }
                file.seek(std::io::SeekFrom::Start(offset)).await.ok()?;
            }
            // Excessive ancillary chunks are left unoptimised, never guessed static.
            return None;
        }
        Some(false)
    })
    .await
    .ok()
    .flatten()
}

async fn probe(path: &Path) -> Option<(u32, u32)> {
    if let Some(value) = DIMENSIONS.get(path) {
        return value;
    }
    let _permit = timeout(Duration::from_secs(3), PROBES.acquire())
        .await
        .ok()?
        .ok()?;
    if animated(path).await? {
        DIMENSIONS.insert(path.to_path_buf(), None);
        return None;
    }
    let mut command = isolated_decoder("identify", path);
    limits(&mut command);
    let input = format!(
        "{}:{}[0]",
        coder(path.to_str()?)?,
        decoder_input(path).display()
    );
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
    let _original = timeout(Duration::from_secs(3), lock_original(root, filename))
        .await
        .ok()?
        .ok()?;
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
    let mut command = isolated_decoder("convert", &path);
    limits(&mut command);
    let input = format!("{}:{}[0]", coder(filename)?, decoder_input(&path).display());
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
    // Deletion holds the same per-original guard. Recheck for external removals
    // before publication as well; an encoder must not resurrect deleted media.
    if source(root, filename).await.as_ref() != Some(&path) {
        return None;
    }
    publish(&cache_dir, &cached, &output.stdout).await;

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

/// The caller must hold lock_original across original removal and this cleanup.
/// Missing originals/variants are successful; other failures propagate for retry.
pub async fn delete_variants(root: &Path, filename: &str) -> io::Result<()> {
    if !crate::media::valid_image_filename(filename) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Invalid image filename",
        ));
    }
    let canonical_root = tokio::fs::canonicalize(root).await?;
    DIMENSIONS.remove(&canonical_root.join(filename));
    let mut failure = None;
    for width in WIDTHS {
        if let Err(error) = tokio::fs::remove_file(
            canonical_root
                .join(".variants-v1")
                .join(format!("{filename}-{width}.webp")),
        )
        .await
        {
            if error.kind() != io::ErrorKind::NotFound && failure.is_none() {
                failure = Some(error);
            }
        }
    }
    match failure {
        Some(error) => Err(error),
        None => Ok(()),
    }
}

/// Drop also runs when the request is cancelled while writing. Open synchronously
/// first: a cancelled background create must not leave a file after guard cleanup.
struct TemporaryVariant(PathBuf);
impl Drop for TemporaryVariant {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

async fn publish(directory: &Path, destination: &Path, bytes: &[u8]) {
    let temp = TemporaryVariant(directory.join(format!("{}.tmp", uuid::Uuid::new_v4())));
    let Ok(file) = std::fs::OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&temp.0)
    else {
        return;
    };
    write_and_publish(temp, tokio::fs::File::from_std(file), destination, bytes).await;
}

async fn write_and_publish(
    temp: TemporaryVariant,
    mut file: impl tokio::io::AsyncWrite + Unpin,
    destination: &Path,
    bytes: &[u8],
) {
    if file.write_all(bytes).await.is_err() || file.flush().await.is_err() {
        return;
    }
    drop(file);
    // Complete publication before dropping the per-original guard. A detached
    // async rename could otherwise finish after deletion has cleaned the cache.
    let _ = std::fs::rename(&temp.0, destination);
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
    let deadline = Instant::now() + ENHANCEMENT_BUDGET;
    let Ok(Ok(root)) = timeout_at(deadline, tokio::fs::canonicalize(root)).await else {
        return html.to_string();
    };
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
            let value =
                if !crate::media::valid_image_filename(&filename) || coder(&filename).is_none() {
                    None
                } else if let Some(cached) = DIMENSIONS.get(&root.join(&filename)) {
                    // Complete warm hits even after cold work exhausts the page budget.
                    cached
                } else {
                    timeout_at(deadline, dimensions(&root, &filename))
                        .await
                        .ok()
                        .flatten()
                };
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

    async fn sandbox_available() -> bool {
        let mut command = isolated_decoder("identify", Path::new("/dev/null"));
        command.arg("-version");
        let available = timeout(Duration::from_secs(2), command.output())
            .await
            .is_ok_and(|result| result.is_ok_and(|output| output.status.success()));
        if decoder_boundary() == DecoderBoundary::SeparateUid {
            assert!(
                available,
                "root acceptance requires working setpriv AND ImageMagick; real conversion tests must not be skipped"
            );
        }
        available
    }

    fn root() -> PathBuf {
        std::env::temp_dir().join(format!("benri-media-{}", uuid::Uuid::new_v4()))
    }

    #[tokio::test]
    async fn responsive_width_boundaries_preserve_authored_display_attributes() {
        let root = root();
        tokio::fs::create_dir_all(&root).await.unwrap();
        let root = tokio::fs::canonicalize(root).await.unwrap();
        // Seed metadata so rendering is independent of the decoder runtime.
        DIMENSIONS.insert(root.join("tiny.png"), Some((159, 100)));
        DIMENSIONS.insert(root.join("exact.png"), Some((160, 100)));
        DIMENSIONS.insert(root.join("between.png"), Some((161, 100)));
        let tiny = "<img src='/uploads/tiny.png'>";
        let opt_out = "<img src='/uploads/exact.png' data-no-optimize>";
        let html = format!(
            "{tiny}{opt_out}<img src='/uploads/exact.png' width='80'>\
             <img src='/uploads/between.png' sizes='50vw' height='50' decoding='sync' style='object-fit:cover'>"
        );
        let result = enhance_html(&html, &root).await;
        for filename in ["tiny.png", "exact.png", "between.png"] {
            DIMENSIONS.remove(&root.join(filename));
        }
        tokio::fs::remove_dir_all(root).await.unwrap();

        assert!(result.starts_with(&format!("{tiny}{opt_out}")));
        let tags = crate::html_tags::start_tags(&result);
        let exact = &tags[2];
        assert_eq!(
            exact.attribute("src").unwrap().value,
            "/uploads/exact.png?width=160"
        );
        assert_eq!(
            exact.attribute("srcset").unwrap().value,
            "/uploads/exact.png?width=160 160w"
        );
        assert_eq!(exact.attribute("width").unwrap().value, "80");
        assert_eq!(exact.attribute("sizes").unwrap().value, "80px");
        assert!(exact.attribute("height").is_none());

        let between = &tags[3];
        assert_eq!(
            between.attribute("src").unwrap().value,
            "/uploads/between.png?width=320"
        );
        assert_eq!(
            between.attribute("srcset").unwrap().value,
            "/uploads/between.png?width=160 160w, /uploads/between.png?width=320 161w"
        );
        assert_eq!(between.attribute("sizes").unwrap().value, "50vw");
        assert_eq!(between.attribute("height").unwrap().value, "50");
        assert_eq!(between.attribute("decoding").unwrap().value, "sync");
        assert_eq!(between.attribute("style").unwrap().value, "object-fit:cover");
        assert!(between.attribute("width").is_none());
    }

    #[tokio::test]
    async fn image_response_distinguishes_original_invalid_query_and_cached_variant() {
        let root = root();
        tokio::fs::create_dir_all(root.join(".variants-v1"))
            .await
            .unwrap();
        let root = tokio::fs::canonicalize(root).await.unwrap();
        let filename = "photo.png";
        let original = root.join(filename);
        let cached = b"cached WebP fixture";
        tokio::fs::write(&original, b"original upload")
            .await
            .unwrap();
        tokio::fs::write(root.join(".variants-v1/photo.png-320.webp"), cached)
            .await
            .unwrap();
        DIMENSIONS.insert(original.clone(), Some((640, 480)));

        let original_request = response(&root, filename, &ImageQuery::default()).await;
        let invalid_width = response(&root, filename, &ImageQuery { width: Some(321) }).await;
        let invalid_filename =
            response(&root, "folder/photo.png", &ImageQuery { width: Some(320) }).await;
        let derivative = response(&root, filename, &ImageQuery { width: Some(320) }).await;
        DIMENSIONS.remove(&original);
        tokio::fs::remove_dir_all(root).await.unwrap();

        assert!(matches!(original_request, Ok(None)));
        assert!(matches!(invalid_width, Err(StatusCode::BAD_REQUEST)));
        assert!(matches!(invalid_filename, Err(StatusCode::BAD_REQUEST)));
        let derivative = derivative.unwrap().unwrap();
        assert_eq!(derivative.status(), StatusCode::OK);
        assert_eq!(derivative.headers()[header::CONTENT_TYPE], "image/webp");
        assert_eq!(
            derivative.headers()[header::CACHE_CONTROL],
            "public, max-age=31536000, immutable"
        );
        assert_eq!(
            derivative.headers()[header::X_CONTENT_TYPE_OPTIONS],
            "nosniff"
        );
        let body = axum::body::to_bytes(derivative.into_body(), 1024)
            .await
            .unwrap();
        assert_eq!(&body[..], cached);
    }

    #[tokio::test]
    async fn cleaning_variants_evicts_only_the_target_original_and_its_widths() {
        let root = root();
        tokio::fs::create_dir_all(root.join(".variants-v1"))
            .await
            .unwrap();
        let root = tokio::fs::canonicalize(root).await.unwrap();
        let cache = root.join(".variants-v1");
        let name = "photo.png";
        let similar_name = "other-photo.png";
        let original = root.join(name);
        let other = root.join(similar_name);
        for path in [&original, &other] {
            tokio::fs::write(path, b"original upload").await.unwrap();
            DIMENSIONS.insert(path.to_path_buf(), Some((320, 240)));
        }
        let small = cache.join("photo.png-160.webp");
        let large = cache.join("photo.png-2560.webp");
        let unrelated = cache.join("other-photo.png-160.webp");
        for path in [&small, &large, &unrelated] {
            tokio::fs::write(path, b"variant fixture").await.unwrap();
        }

        let guard = lock_original(&root, name).await.unwrap();
        let cleanup = delete_variants(&root, name).await;
        drop(guard);
        let target_variants = (small.exists(), large.exists());
        let unrelated_variant = tokio::fs::read(unrelated).await;
        let original_bytes = tokio::fs::read(&original).await;
        let target_dimensions = DIMENSIONS.get(&original);
        let unrelated_dimensions = DIMENSIONS.get(&other);
        DIMENSIONS.remove(&original);
        DIMENSIONS.remove(&other);
        tokio::fs::remove_dir_all(root).await.unwrap();

        cleanup.unwrap();
        assert_eq!(target_variants, (false, false));
        assert_eq!(unrelated_variant.unwrap().as_slice(), b"variant fixture");
        assert_eq!(original_bytes.unwrap().as_slice(), b"original upload");
        assert_eq!(target_dimensions, None);
        assert_eq!(unrelated_dimensions, Some(Some((320, 240))));
    }

    #[tokio::test]
    async fn converts_real_upload_to_smaller_webp_and_preserves_original() {
        if !sandbox_available().await {
            eprintln!(
                "SKIP real conversion: decoder privilege isolation is unavailable; production correctly falls back to original images"
            );
            return;
        }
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
        let _guard = lock_original(&root, "photo.png").await.unwrap();
        delete_variants(&root, "photo.png").await.unwrap();
        assert!(!root.join(".variants-v1/photo.png-640.webp").exists());
        tokio::fs::remove_dir_all(root).await.unwrap();
    }
    #[tokio::test]
    async fn rewrites_existing_content_without_touching_scripts_or_authored_sources() {
        if !sandbox_available().await {
            eprintln!("SKIP real metadata inspection: decoder privilege isolation is unavailable");
            return;
        }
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

    #[test]
    fn decoder_command_enforces_isolation_and_never_inherits_secrets() {
        let command = decoder_command(
            "convert",
            Path::new("/private/photo.png"),
            DecoderBoundary::Namespaces,
        );
        let std = command.as_std();
        assert_eq!(std.get_program(), "/usr/bin/bwrap");
        let args = std
            .get_args()
            .map(|arg| arg.to_string_lossy())
            .collect::<Vec<_>>();
        for required in [
            "--unshare-all",
            "--clearenv",
            "--die-with-parent",
            "--cap-drop",
        ] {
            assert!(args.contains(&required.into()));
        }
        assert!(
            args.windows(3)
                .any(|window| window == ["--ro-bind", "/private/photo.png", "/input"])
        );
        assert!(
            !args
                .iter()
                .any(|arg| arg.as_ref() == "/app" || arg.as_ref() == "/home")
        );
        assert_eq!(std.get_envs().count(), 0);
    }

    #[test]
    fn root_decoder_drops_identity_groups_capabilities_and_inherited_environment() {
        let command = decoder_command(
            "identify",
            Path::new("/input.png"),
            DecoderBoundary::SeparateUid,
        );
        let std = command.as_std();
        assert_eq!(std.get_program(), "/usr/bin/setpriv");
        let args = std
            .get_args()
            .map(|arg| arg.to_string_lossy())
            .collect::<Vec<_>>();
        for required in [
            "--reuid=65534",
            "--regid=65534",
            "--clear-groups",
            "--no-new-privs",
            "--bounding-set=-all",
            "--inh-caps=-all",
            "--ambient-caps=-all",
            "/usr/bin/identify",
        ] {
            assert!(args.contains(&required.into()));
        }
        assert_eq!(std.get_envs().count(), 0);
        // Command's Debug marks an explicitly cleared environment; no actual
        // environment secrets are printed or copied into a fixture.
        assert!(format!("{std:?}").contains("env -i"));
    }

    #[tokio::test]
    #[ignore = "requires root with setpriv; exercised explicitly by CI"]
    async fn root_decoder_runtime_has_distinct_uid_and_no_environment() {
        assert!(
            decoder_boundary() == DecoderBoundary::SeparateUid,
            "run this acceptance check as root"
        );
        let mut identity = isolated_decoder("id", Path::new("/dev/null"));
        identity.arg("-u");
        let output = identity.output().await.unwrap();
        assert!(
            output.status.success(),
            "setpriv must enforce the decoder boundary"
        );
        assert_eq!(String::from_utf8_lossy(&output.stdout).trim(), "65534");
        let mut status = isolated_decoder("cat", Path::new("/dev/null"));
        status.arg("/proc/self/status");
        let output = status.output().await.unwrap();
        assert!(output.status.success());
        let status = String::from_utf8(output.stdout).unwrap();
        for field in ["CapInh:", "CapPrm:", "CapEff:", "CapBnd:", "CapAmb:"] {
            let value = status
                .lines()
                .find(|line| line.starts_with(field))
                .and_then(|line| line.split_whitespace().nth(1))
                .unwrap();
            assert!(
                value.bytes().all(|byte| byte == b'0'),
                "decoder capability field {field} must be empty"
            );
        }
        assert_eq!(
            status
                .lines()
                .find(|line| line.starts_with("NoNewPrivs:"))
                .and_then(|line| line.split_whitespace().nth(1)),
            Some("1")
        );
        assert!(
            status
                .lines()
                .find(|line| line.starts_with("Groups:"))
                .unwrap()
                .trim()
                == "Groups:"
        );
        let output = isolated_decoder("env", Path::new("/dev/null"))
            .output()
            .await
            .unwrap();
        assert!(output.status.success());
        assert!(
            output.stdout.is_empty(),
            "decoder must not inherit Core environment credentials"
        );
    }

    #[tokio::test]
    async fn unavailable_decoder_boundary_fails_back_to_original_without_decoding() {
        if sandbox_available().await {
            return;
        }
        let root = root();
        tokio::fs::create_dir_all(&root).await.unwrap();
        tokio::fs::write(root.join("photo.png"), b"not an executable decoder fixture")
            .await
            .unwrap();
        let original = tokio::fs::read(root.join("photo.png")).await.unwrap();
        assert!(dimensions(&root, "photo.png").await.is_none());
        assert!(variant(&root, "photo.png", 640).await.is_none());
        let fallback = response(&root, "photo.png", &ImageQuery { width: Some(640) })
            .await
            .unwrap()
            .unwrap();
        assert_eq!(fallback.status(), StatusCode::TEMPORARY_REDIRECT);
        assert_eq!(fallback.headers()[header::CACHE_CONTROL], "no-store");
        assert_eq!(
            tokio::fs::read(root.join("photo.png")).await.unwrap(),
            original
        );
        tokio::fs::remove_dir_all(root).await.unwrap();
    }

    #[tokio::test]
    async fn png_header_scan_has_a_chunk_work_limit() {
        let root = root();
        tokio::fs::create_dir_all(&root).await.unwrap();
        let path = root.join("chunks.png");
        let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
        for _ in 0..MAX_PNG_CHUNKS + 1 {
            bytes.extend_from_slice(b"\0\0\0\0tEXt\0\0\0\0");
        }
        bytes.extend_from_slice(b"\0\0\0\0IDAT\0\0\0\0");
        tokio::fs::write(&path, bytes).await.unwrap();
        assert_eq!(animated(&path).await, None);
        tokio::fs::remove_dir_all(root).await.unwrap();
    }

    #[tokio::test]
    async fn page_probe_budget_keeps_warm_images_after_distinct_cold_misses() {
        let root = root();
        tokio::fs::create_dir_all(&root).await.unwrap();
        let root = tokio::fs::canonicalize(root).await.unwrap();
        tokio::fs::write(root.join("warm.png"), b"not decoded because cached")
            .await
            .unwrap();
        DIMENSIONS.insert(root.join("warm.png"), Some((640, 480)));
        let html = format!(
            "{}<img src='/uploads/warm.png'>",
            (0..100)
                .map(|index| format!("<img src='/uploads/cold-{index}.png'>"))
                .collect::<String>()
        );
        let start = Instant::now();
        // Force cold probes to wait. The shared page deadline must stop waiting
        // for distinct names, but a later warm cached image must still be enhanced.
        let permit = PROBES.acquire().await.unwrap();
        for index in 0..100 {
            tokio::fs::write(root.join(format!("cold-{index}.png")), b"fake")
                .await
                .unwrap();
        }
        let result = enhance_html(&html, &root).await;
        assert!(
            start.elapsed() < Duration::from_secs(1),
            "a page must not pay one probe timeout per image"
        );
        assert!(result.contains("src=\"/uploads/warm.png?width=640\""));
        assert!(!result.contains("cold-0.png?width"));
        drop(permit);
        DIMENSIONS.remove(&root.join("warm.png"));
        tokio::fs::remove_dir_all(root).await.unwrap();
    }

    #[tokio::test]
    async fn publication_cleans_failed_rename_and_delete_cleanup_is_retryable() {
        let root = root();
        tokio::fs::create_dir_all(root.join(".variants-v1"))
            .await
            .unwrap();
        let cache = root.join(".variants-v1");
        let destination = cache.join("photo.png-640.webp");
        tokio::fs::create_dir(&destination).await.unwrap();
        publish(&cache, &destination, b"variant").await;
        let mut entries = tokio::fs::read_dir(&cache).await.unwrap();
        while let Some(entry) = entries.next_entry().await.unwrap() {
            assert!(!entry.file_name().to_string_lossy().ends_with(".tmp"));
        }
        let _guard = lock_original(&root, "photo.png").await.unwrap();
        // Original is already absent; cleanup errors must be visible to the API.
        assert!(delete_variants(&root, "photo.png").await.is_err());
        tokio::fs::remove_dir(&destination).await.unwrap();
        tokio::fs::write(&destination, b"variant").await.unwrap();
        delete_variants(&root, "photo.png").await.unwrap();
        assert!(!destination.exists());
        tokio::fs::remove_dir_all(root).await.unwrap();
    }

    #[tokio::test]
    async fn failed_write_and_cancelled_write_remove_temporary_files() {
        use std::{
            pin::Pin,
            task::{Context, Poll},
        };
        struct TestWriter {
            fail: bool,
        }
        impl tokio::io::AsyncWrite for TestWriter {
            fn poll_write(
                self: Pin<&mut Self>,
                _: &mut Context<'_>,
                _: &[u8],
            ) -> Poll<io::Result<usize>> {
                if self.fail {
                    Poll::Ready(Err(io::Error::other("fixture write failed")))
                } else {
                    Poll::Pending
                }
            }
            fn poll_flush(self: Pin<&mut Self>, _: &mut Context<'_>) -> Poll<io::Result<()>> {
                Poll::Ready(Ok(()))
            }
            fn poll_shutdown(self: Pin<&mut Self>, _: &mut Context<'_>) -> Poll<io::Result<()>> {
                Poll::Ready(Ok(()))
            }
        }
        let root = root();
        tokio::fs::create_dir_all(&root).await.unwrap();
        let destination = root.join("target.webp");
        for fail in [true, false] {
            let path = root.join(if fail { "failed.tmp" } else { "cancelled.tmp" });
            tokio::fs::write(&path, b"partial output").await.unwrap();
            let future = write_and_publish(
                TemporaryVariant(path.clone()),
                TestWriter { fail },
                &destination,
                b"content",
            );
            let _ = timeout(Duration::from_millis(10), future).await;
            assert!(!path.exists());
            assert!(!root.join("target.webp").exists());
        }
        tokio::fs::remove_dir_all(root).await.unwrap();
    }

    #[tokio::test]
    async fn per_original_guard_prevents_deletion_publication_overlap() {
        let root = root();
        tokio::fs::create_dir_all(&root).await.unwrap();
        let guard = lock_original(&root, "photo.png").await.unwrap();
        assert!(
            timeout(Duration::from_millis(20), lock_original(&root, "photo.png"))
                .await
                .is_err()
        );
        // Other images remain independent.
        let other = lock_original(&root, "other.png").await.unwrap();
        drop(other);
        drop(guard);
        assert!(
            timeout(
                Duration::from_millis(100),
                lock_original(&root, "photo.png")
            )
            .await
            .unwrap()
            .is_ok()
        );
        tokio::fs::remove_dir_all(root).await.unwrap();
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
