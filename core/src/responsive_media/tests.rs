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
