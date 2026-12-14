use super::*;
use axum::{
    body::{Body, to_bytes},
    http::Request,
};
use tower::Service;

struct Fixture(PathBuf);
impl Fixture {
    fn new(base: &str) -> Self {
        let path =
            std::env::temp_dir().join(format!("benri-docs-contract-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(path.join("nested/assets")).unwrap();
        std::fs::write(path.join("index.html"), "Documentation").unwrap();
        std::fs::write(path.join("nested/assets/search.json"), "{\"articles\":[]}").unwrap();
        std::fs::write(
            path.join("benri-docs.json"),
            serde_json::json!({"version":1,"base_path":base}).to_string(),
        )
        .unwrap();
        Self(path)
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn generated_output_requires_supported_manifest_a_regular_index_and_a_valid_mount() {
    let fixture = Fixture::new("/project_1/docs-v2");
    let (directory, manifest) = load_site(&fixture.0).unwrap();
    assert_eq!(directory, fixture.0.canonicalize().unwrap());
    assert_eq!(manifest.base_path, "/project_1/docs-v2");
    for value in [
        serde_json::json!({"version":2,"base_path":"/"}),
        serde_json::json!({"version":1,"base_path":"/docs//nested"}),
        serde_json::json!({"version":1,"base_path":"/żółć"}),
        serde_json::json!({"version":1,"base_path":""}),
        serde_json::json!({"version":"one","base_path":"/"}),
    ] {
        std::fs::write(fixture.0.join("benri-docs.json"), value.to_string()).unwrap();
        assert!(load_site(&fixture.0).is_err());
    }
    std::fs::write(
        fixture.0.join("benri-docs.json"),
        "{\"version\":1,\"base_path\":\"/\"}",
    )
    .unwrap();
    std::fs::remove_file(fixture.0.join("index.html")).unwrap();
    assert!(
        load_site(&fixture.0)
            .err()
            .unwrap()
            .to_string()
            .contains("no index.html")
    );
    assert!(load_site(&fixture.0.join("missing")).is_err());
}

#[cfg(unix)]
#[test]
fn rejects_nested_directory_symlinks_even_when_their_target_is_inside_generated_output() {
    let fixture = Fixture::new("/");
    std::os::unix::fs::symlink(
        fixture.0.join("nested/assets"),
        fixture.0.join("nested/link"),
    )
    .unwrap();
    assert!(
        validate_tree(&fixture.0)
            .unwrap_err()
            .to_string()
            .contains("regular files/directories")
    );
}

#[tokio::test]
async fn assets_and_head_requests_revalidate_without_serving_paths_outside_the_mount() {
    let fixture = Fixture::new("/project/docs");
    let (_, manifest) = load_site(&fixture.0).unwrap();
    let mut app = router(fixture.0.clone(), &manifest);
    for (method, path, status) in [
        ("GET", "/project/docs/nested/assets/search.json", 200),
        ("HEAD", "/project/docs/", 200),
        ("GET", "/nested/assets/search.json", 404),
        ("GET", "/project/docs/../benri-docs.json", 404),
    ] {
        let response = app
            .call(
                Request::builder()
                    .method(method)
                    .uri(path)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status().as_u16(), status, "{method} {path}");
        assert_eq!(
            response.headers()[header::REFERRER_POLICY],
            "strict-origin-when-cross-origin"
        );
        assert_eq!(
            response.headers()[header::X_CONTENT_TYPE_OPTIONS],
            "nosniff"
        );
        let csp = response.headers()[header::CONTENT_SECURITY_POLICY]
            .to_str()
            .unwrap();
        assert!(csp.contains("object-src 'none'"));
        assert!(csp.contains("frame-ancestors 'none'"));
        assert_eq!(
            response.headers()[header::CACHE_CONTROL],
            if status == 404 {
                "no-store"
            } else {
                "no-cache"
            }
        );
        let body = to_bytes(response.into_body(), 4096).await.unwrap();
        if method == "HEAD" {
            assert!(body.is_empty());
        }
        if path.ends_with("search.json") && status == 200 {
            assert_eq!(body.as_ref(), b"{\"articles\":[]}");
        }
    }
}

#[tokio::test]
async fn cli_rejects_missing_extra_and_invalid_bind_arguments_before_starting_a_server() {
    assert!(serve(&[]).await.unwrap_err().to_string().contains("Usage"));
    assert!(
        serve(&["one".into(), "two".into(), "three".into()])
            .await
            .unwrap_err()
            .to_string()
            .contains("Usage")
    );
    let fixture = Fixture::new("/");
    assert!(
        serve(&[
            fixture.0.to_string_lossy().into_owned(),
            "invalid-address".into()
        ])
        .await
        .unwrap_err()
        .to_string()
        .contains("Invalid documentation bind address")
    );
}
