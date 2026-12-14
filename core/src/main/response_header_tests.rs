use super::{build_extension_response, build_not_found_response, requires_noindex_header};
use crate::global_extensions::PublicRouteResponse;
use axum::http::{StatusCode, header};

#[test]
fn admin_and_preview_surfaces_are_never_indexable() {
    assert!(requires_noindex_header("/api/preview/page-one"));
    assert!(requires_noindex_header("/api/pages"));
    assert!(requires_noindex_header("/admin"));
    assert!(requires_noindex_header("/admin/settings"));
    assert!(!requires_noindex_header("/about"));
}

#[tokio::test]
async fn designed_and_default_missing_pages_keep_error_status_without_redirects() {
    for html in [Some("<h1>Our missing page design</h1>".to_string()), None] {
        let expected_body = html.clone().unwrap_or_else(|| "Page not found".to_string());
        let is_html = html.is_some();
        let response = build_not_found_response(html);
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
        assert!(response.headers().get(header::LOCATION).is_none());
        assert_eq!(response.headers()["x-robots-tag"], "noindex, nofollow");
        assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
        if is_html {
            assert_eq!(response.headers()[header::CONTENT_TYPE], "text/html; charset=utf-8");
        }
        let body = axum::body::to_bytes(response.into_body(), 1024).await.unwrap();
        assert_eq!(body.as_ref(), expected_body.as_bytes());
    }
}

#[tokio::test]
async fn extension_responses_emit_cache_headers_and_honor_etags() {
    let response = build_extension_response(
        PublicRouteResponse {
            status: StatusCode::OK,
            content_type: "application/xml; charset=utf-8",
            cache_control: "public, max-age=300",
            etag: Some("\"sitemap-v1\"".to_string()),
            body: "<urlset/>".to_string(),
        },
        Some("\"other\", \"sitemap-v1\""),
    );
    assert_eq!(response.status(), StatusCode::NOT_MODIFIED);
    assert_eq!(response.headers()[header::CONTENT_TYPE], "application/xml; charset=utf-8");
    assert_eq!(response.headers()[header::CACHE_CONTROL], "public, max-age=300");
    assert_eq!(response.headers()[header::ETAG], "\"sitemap-v1\"");
    let body = axum::body::to_bytes(response.into_body(), 1024).await.unwrap();
    assert!(body.is_empty());
}
