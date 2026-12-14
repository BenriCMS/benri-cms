pub(crate) fn test_config() -> HttpSecurityConfig {
    HttpSecurityConfig {
        production: false,
        secure_cookie: false,
        trust_proxy: false,
        session_seconds: 604800,
        session_idle_seconds: 3600,
        setup_token_hash: None,
        allowed_origins: vec![HeaderValue::from_static("https://example.test")],
    }
}

use super::*;
use crate::{builtin_tests::Fixture, test_support::state};
use axum::{Router, middleware, routing::get};
use std::sync::Arc;
use tower::Service;

#[test]
fn setup_token_matches_the_hash_and_missing_or_wrong_tokens_are_rejected() {
    let mut config = test_config();
    assert!(!config.setup_token_required());
    assert!(config.setup_token_valid(None));
    config.setup_token_hash = Some(Sha256::digest(b"configured-secret").into());
    assert!(config.setup_token_required());
    assert!(config.setup_token_valid(Some("configured-secret")));
    assert!(!config.setup_token_valid(None));
    assert!(!config.setup_token_valid(Some("configured-secret ")));
    assert!(!config.setup_token_valid(Some("wrong")));
}

#[tokio::test]
async fn middleware_adds_security_headers_and_authentication_responses_are_not_cacheable() {
    let fixture = Fixture::new(serde_json::json!({})).await;
    let (state, _) = state(&fixture);
    let mut app = Router::new()
        .route("/api/auth/status", get(|| async { "ok" }))
        .route("/page", get(|| async { "public" }))
        .layer(middleware::from_fn_with_state(state, enforce));
    let response = app
        .call(
            Request::builder()
                .uri("/api/auth/status")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let headers = response.headers();
    assert_eq!(headers["x-content-type-options"], "nosniff");
    assert_eq!(headers["x-frame-options"], "SAMEORIGIN");
    assert!(
        headers["content-security-policy"]
            .to_str()
            .unwrap()
            .contains("frame-ancestors 'self'")
    );
    assert_eq!(headers["cache-control"], "no-store, max-age=0");
    assert!(!headers.contains_key("strict-transport-security"));
    let response = app
        .call(Request::builder().uri("/page").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert!(!response.headers().contains_key("cache-control"));
}

#[tokio::test]
async fn trusted_proxy_requires_forwarded_https_and_production_sets_hsts() {
    let fixture = Fixture::new(serde_json::json!({})).await;
    let (mut state, _) = state(&fixture);
    let config = Arc::make_mut(&mut state.http_security);
    config.production = true;
    config.trust_proxy = true;
    let mut app = Router::new()
        .route("/", get(|| async { "ok" }))
        .layer(middleware::from_fn_with_state(state, enforce));
    for forwarded in [None, Some("http"), Some("http, https")] {
        let mut request = Request::builder().uri("/");
        if let Some(value) = forwarded {
            request = request.header("x-forwarded-proto", value);
        }
        assert_eq!(
            app.call(request.body(Body::empty()).unwrap())
                .await
                .unwrap()
                .status(),
            StatusCode::BAD_REQUEST
        );
    }
    let response = app
        .call(
            Request::builder()
                .uri("/")
                .header("x-forwarded-proto", " HTTPS , http")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()["strict-transport-security"],
        "max-age=31536000; includeSubDomains"
    );
}

#[tokio::test]
async fn cors_preflight_allows_only_configured_origins_with_csrf_headers() {
    let mut app = Router::new()
        .route("/api/pages", get(|| async { "ok" }))
        .layer(test_config().cors_layer());
    let response = app
        .call(
            Request::builder()
                .method(Method::OPTIONS)
                .uri("/api/pages")
                .header("origin", "https://example.test")
                .header("access-control-request-method", "PUT")
                .header(
                    "access-control-request-headers",
                    "x-csrf-token,content-type",
                )
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(
        response.headers()["access-control-allow-origin"],
        "https://example.test"
    );
    assert_eq!(
        response.headers()["access-control-allow-credentials"],
        "true"
    );
    assert!(
        response.headers()["access-control-allow-headers"]
            .to_str()
            .unwrap()
            .contains("x-csrf-token")
    );
    let response = app
        .call(
            Request::builder()
                .uri("/api/pages")
                .header("origin", "https://untrusted.test")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert!(
        !response
            .headers()
            .contains_key("access-control-allow-origin")
    );
}

#[test]
fn environment_configuration_is_validated_without_mutating_the_parent_environment() {
    if let Ok(case) = std::env::var("BENRI_HTTP_TEST_CASE") {
        match case.as_str() {
            "default" => {
                let config = HttpSecurityConfig::from_env().unwrap();
                assert!(!config.production);
                assert!(!config.secure_cookie);
                assert_eq!(config.allowed_origins.len(), 2);
                assert_eq!(config.session_seconds, 604800);
            }
            "production" => {
                let config = HttpSecurityConfig::from_env().unwrap();
                assert!(config.production);
                assert!(config.secure_cookie);
                assert!(config.trust_proxy);
                assert!(config.setup_token_valid(Some("12345678901234567890123456789012")));
            }
            "secure" => assert!(HttpSecurityConfig::from_env().unwrap().secure_cookie),
            "missing-public" => assert!(
                HttpSecurityConfig::from_env()
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("CMS_PUBLIC_URL")
            ),
            "http-public" => assert!(
                HttpSecurityConfig::from_env()
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("https://")
            ),
            "no-proxy" => assert!(
                HttpSecurityConfig::from_env()
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("CMS_TRUST_PROXY")
            ),
            "no-origins" => assert!(
                HttpSecurityConfig::from_env()
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("CMS_ALLOWED_ORIGINS")
            ),
            "empty-origins" => assert!(
                HttpSecurityConfig::from_env()
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("At least one")
            ),
            "bad-origins" => assert!(
                HttpSecurityConfig::from_env()
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("Invalid CORS origin")
            ),
            "short-token" => assert!(
                HttpSecurityConfig::from_env()
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("at least 32")
            ),
            "bad-number" | "zero-number" | "negative-number" => assert!(
                HttpSecurityConfig::from_env()
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("positive integer")
            ),
            "idle-exceeds" => assert!(
                HttpSecurityConfig::from_env()
                    .err()
                    .unwrap()
                    .to_string()
                    .contains("cannot exceed")
            ),
            _ => panic!("Unknown fixture"),
        }
        return;
    }
    let cases: Vec<(&str, Vec<(&str, &str)>)> = vec![
        ("default", vec![]),
        ("secure", vec![("CMS_AUTH_SECURE_COOKIE", "YES")]),
        (
            "production",
            vec![
                ("CMS_ENV", "PRODUCTION"),
                ("CMS_PUBLIC_URL", "https://example.test"),
                ("CMS_TRUST_PROXY", "true"),
                ("CMS_ALLOWED_ORIGINS", "https://example.test"),
                ("CMS_SETUP_TOKEN", "12345678901234567890123456789012"),
            ],
        ),
        ("missing-public", vec![("CMS_ENV", "production")]),
        (
            "http-public",
            vec![
                ("CMS_ENV", "production"),
                ("CMS_PUBLIC_URL", "http://example.test"),
            ],
        ),
        (
            "no-proxy",
            vec![
                ("CMS_ENV", "production"),
                ("CMS_PUBLIC_URL", "https://example.test"),
            ],
        ),
        (
            "no-origins",
            vec![
                ("CMS_ENV", "production"),
                ("CMS_PUBLIC_URL", "https://example.test"),
                ("CMS_TRUST_PROXY", "true"),
            ],
        ),
        ("empty-origins", vec![("CMS_ALLOWED_ORIGINS", ", ,")]),
        ("bad-origins", vec![("CMS_ALLOWED_ORIGINS", "bad\norigin")]),
        ("short-token", vec![("CMS_SETUP_TOKEN", "short")]),
        ("bad-number", vec![("CMS_SESSION_DAYS", "text")]),
        ("zero-number", vec![("CMS_SESSION_DAYS", "0")]),
        ("negative-number", vec![("CMS_SESSION_IDLE_MINUTES", "-1")]),
        (
            "idle-exceeds",
            vec![
                ("CMS_SESSION_DAYS", "1"),
                ("CMS_SESSION_IDLE_MINUTES", "1441"),
            ],
        ),
    ];
    for (case, variables) in cases {
        let mut command = std::process::Command::new(std::env::current_exe().unwrap());
        command.args(["--exact","http_security::request_tests::environment_configuration_is_validated_without_mutating_the_parent_environment","--nocapture"]);
        for variable in [
            "CMS_ENV",
            "CMS_TRUST_PROXY",
            "CMS_AUTH_SECURE_COOKIE",
            "CMS_SESSION_DAYS",
            "CMS_SESSION_IDLE_MINUTES",
            "CMS_ALLOWED_ORIGINS",
            "CMS_PUBLIC_URL",
            "CMS_SETUP_TOKEN",
            "CMS_TRIAL_MODE",
        ] {
            command.env_remove(variable);
        }
        command.env("BENRI_HTTP_TEST_CASE", case);
        for (key, value) in variables {
            command.env(key, value);
        }
        let output = command.output().unwrap();
        assert!(
            output.status.success(),
            "{case}: {} {}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }
}
