use super::*;
use axum::{
    body::{Body, to_bytes},
    http::Request,
};
use tower::Service;

fn fixture(base: &str) -> PathBuf {
    let directory = std::env::temp_dir().join(format!("benri-docs-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(directory.join("getting-started")).unwrap();
    std::fs::create_dir_all(directory.join("docs")).unwrap();
    std::fs::write(directory.join("docs/index.html"), "Nested article").unwrap();
    std::fs::write(
        directory.join("index.html"),
        "<h1>Project documentation</h1>",
    )
    .unwrap();
    std::fs::write(
        directory.join("getting-started/index.html"),
        "<h1>Install</h1>",
    )
    .unwrap();
    std::fs::write(
        directory.join("benri-docs.json"),
        serde_json::json!({"version":1,"base_path":base}).to_string(),
    )
    .unwrap();
    directory
}

#[tokio::test]
async fn serves_articles_and_keeps_missing_pages_as_404() {
    for base in ["/", "/docs"] {
        let directory = fixture(base);
        let (_, manifest) = load_site(&directory).unwrap();
        let mut app = router(directory.clone(), &manifest);
        let prefix = base.trim_end_matches('/');
        for (suffix, status, text) in [
            ("/", 200, "Project documentation"),
            ("/getting-started/", 200, "Install"),
            ("/missing/", 404, ""),
        ] {
            let response = app
                .call(
                    Request::builder()
                        .uri(format!("{prefix}{suffix}"))
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(response.status().as_u16(), status);
            assert_eq!(
                response.headers()[header::X_CONTENT_TYPE_OPTIONS],
                "nosniff"
            );
            assert!(
                response.headers()[header::CONTENT_SECURITY_POLICY]
                    .to_str()
                    .unwrap()
                    .contains("script-src 'self'")
            );
            if status == 404 {
                assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
                assert_eq!(response.headers()["x-robots-tag"], "noindex, nofollow");
            } else {
                assert_eq!(response.headers()[header::CACHE_CONTROL], "no-cache");
            }
            let body = to_bytes(response.into_body(), 4096).await.unwrap();
            assert!(std::str::from_utf8(&body).unwrap().contains(text));
        }
        std::fs::remove_dir_all(directory).unwrap();
    }
}

#[tokio::test]
async fn directory_redirects_keep_mount_and_query() {
    let directory = fixture("/docs");
    let (_, manifest) = load_site(&directory).unwrap();
    let mut app = router(directory.clone(), &manifest);
    for (path, expected) in [
        ("/docs/docs", "/docs/docs/"),
        (
            "/docs/getting-started?from=nav",
            "/docs/getting-started/?from=nav",
        ),
    ] {
        let response = app
            .call(Request::builder().uri(path).body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert!(
            response.status().is_redirection(),
            "{path}: {}",
            response.status()
        );
        assert_eq!(response.headers()[header::LOCATION], expected);
    }
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn rejects_invalid_manifest_and_non_generated_directories() {
    for base in [
        "//docs",
        "/../private",
        "/docs/",
        "/docs?x",
        "/docs/:slug",
        "docs",
    ] {
        let directory = fixture(base);
        assert!(load_site(&directory).is_err());
        std::fs::remove_dir_all(directory).unwrap();
    }
    let directory = fixture("/");
    std::fs::remove_file(directory.join("benri-docs.json")).unwrap();
    assert!(load_site(&directory).is_err());
    std::fs::remove_dir_all(directory).unwrap();
}

#[cfg(unix)]
#[test]
fn rejects_symlinks_to_private_files() {
    let directory = fixture("/");
    std::os::unix::fs::symlink("/etc/passwd", directory.join("leak.txt")).unwrap();
    assert!(load_site(&directory).is_err());
    std::fs::remove_dir_all(directory).unwrap();
}
