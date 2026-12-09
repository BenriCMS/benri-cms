//! Serve a generated documentation starter without requiring a CMS database.
//! This is an explicit CLI mode: it never changes the installation's page routes.
use anyhow::{Context, Result, bail};
use axum::{
    Router,
    extract::{Request, State},
    http::{StatusCode, header},
    middleware,
    response::Response,
};
use serde::Deserialize;
use std::{
    net::SocketAddr,
    path::{Path, PathBuf},
};
use tower_http::services::ServeDir;

#[derive(Deserialize)]
struct Manifest {
    version: u32,
    base_path: String,
}

fn validate_tree(directory: &Path) -> Result<()> {
    for entry in std::fs::read_dir(directory)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        if kind.is_symlink() || (!kind.is_dir() && !kind.is_file()) {
            bail!(
                "Documentation output must contain only regular files/directories: {}",
                entry.path().display()
            );
        }
        if kind.is_dir() {
            validate_tree(&entry.path())?;
        }
    }
    Ok(())
}

fn load_site(directory: &Path) -> Result<(PathBuf, Manifest)> {
    let directory = directory
        .canonicalize()
        .context("Documentation directory does not exist")?;
    validate_tree(&directory)?;
    let manifest: Manifest =
        serde_json::from_slice(&std::fs::read(directory.join("benri-docs.json")).context(
            "Not a generated documentation site: missing benri-docs.json; run npm run docs:build",
        )?)?;
    let base = manifest.base_path.as_str();
    if manifest.version != 1
        || !(base == "/"
            || (base.starts_with('/')
                && !base.ends_with('/')
                && base[1..].split('/').all(|segment| {
                    !segment.is_empty()
                        && segment
                            .bytes()
                            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
                })))
    {
        bail!("Unsupported documentation manifest version or base_path");
    }
    if !directory.join("index.html").is_file() {
        bail!("Documentation output has no index.html");
    }
    Ok((directory, manifest))
}

fn router(directory: PathBuf, manifest: &Manifest) -> Router {
    let files = ServeDir::new(directory).append_index_html_on_directories(true);
    let router = if manifest.base_path == "/" {
        Router::new().fallback_service(files)
    } else {
        Router::new().nest_service(&manifest.base_path, files)
    };
    router.layer(middleware::from_fn_with_state(
        manifest.base_path.clone(),
        response_headers,
    ))
}

async fn response_headers(
    State(base_path): State<String>,
    request: Request,
    next: middleware::Next,
) -> Response {
    let original_uri = request.uri().clone();
    let mut response = next.run(request).await;
    // ServeDir sees the URI after nest_service strips the mount. Its directory
    // redirects must point back into the public mount rather than the root.
    if base_path != "/" && response.status().is_redirection() {
        if let Some(location) = response
            .headers()
            .get(header::LOCATION)
            .and_then(|v| v.to_str().ok())
        {
            if location.starts_with('/') {
                let mut destination = format!("{}/", original_uri.path().trim_end_matches('/'));
                if let Some(query) = original_uri.query() {
                    destination.push('?');
                    destination.push_str(query);
                }
                if let Ok(value) = header::HeaderValue::from_str(&destination) {
                    response.headers_mut().insert(header::LOCATION, value);
                }
            }
        }
    }
    let headers = response.headers_mut();
    // Asset and search-index URLs are stable across rebuilds. Revalidate rather
    // than allowing heuristic browser caches to keep an old documentation set.
    headers.insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-cache"),
    );
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        header::HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        header::REFERRER_POLICY,
        header::HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    headers.insert(header::CONTENT_SECURITY_POLICY, header::HeaderValue::from_static(
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    ));
    if response.status() == StatusCode::NOT_FOUND {
        response.headers_mut().insert(
            header::CACHE_CONTROL,
            header::HeaderValue::from_static("no-store"),
        );
        response.headers_mut().insert(
            header::HeaderName::from_static("x-robots-tag"),
            header::HeaderValue::from_static("noindex, nofollow"),
        );
    }
    response
}

pub async fn serve(arguments: &[String]) -> Result<()> {
    if arguments.is_empty() || arguments.len() > 2 {
        bail!("Usage: benri-core serve-docs <directory> [127.0.0.1:8081]");
    }
    let (directory, manifest) = load_site(Path::new(&arguments[0]))?;
    let address: SocketAddr = arguments
        .get(1)
        .map(String::as_str)
        .unwrap_or("127.0.0.1:8081")
        .parse()
        .context("Invalid documentation bind address")?;
    let app = router(directory, &manifest);
    let listener = tokio::net::TcpListener::bind(address).await?;
    tracing::info!(%address, base_path = manifest.base_path, "Documentation server listening");
    axum::serve(listener, app).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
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
}
