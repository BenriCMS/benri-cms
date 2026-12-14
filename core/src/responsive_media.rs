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
#[path = "responsive_media/tests.rs"]
mod tests;
