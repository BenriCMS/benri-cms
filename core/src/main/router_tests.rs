use super::*;
use crate::{
    builtin_tests::Fixture,
    models::{StoredSession, StoredUser},
    settings_repository::SettingsRepository,
    test_support::{self, TestSecurity},
};
use axum::{
    body::{Body, to_bytes},
    http::{Method, Request as HttpRequest},
};
use serde_json::json;
use sha2::{Digest, Sha256};
use tower::Service;

async fn setup() -> (Fixture, AppState, Arc<TestSecurity>, Router) {
    let fixture=Fixture::new(json!({"title":"Fixture", "root":{"type":"container","id":"root","flex":{},"children":[{"type":"block","id":"text","plugin":"raw-html","data":{"html":"<h1>Saved public content</h1>"}}]}})).await;
    let (state, security) = test_support::state(&fixture);
    let admin_dir = fixture.directory.join("admin");
    tokio::fs::create_dir_all(&admin_dir).await.unwrap();
    tokio::fs::write(
        admin_dir.join("index.html"),
        "<!doctype html><h1>Builder fixture</h1>",
    )
    .await
    .unwrap();
    let router = build_router(state.clone(), admin_dir);
    (fixture, state, security, router)
}
fn session(security: &TestSecurity, role: &str) {
    let user = StoredUser {
        id: "fixture-user".into(),
        email: "fixture@example.test".into(),
        password_hash: "unused".into(),
        role: role.into(),
        disabled: false,
        created_at: 0,
    };
    security.users.lock().unwrap().push(user.clone());
    security.sessions.lock().unwrap().insert(
        format!("{:x}", Sha256::digest(b"fixture-session")),
        StoredSession {
            user,
            id: "fixture-session-id".into(),
            csrf_token: "fixture-csrf".into(),
            expires_at: chrono::Utc::now().timestamp() + 3600,
        },
    );
}
async fn send(
    app: &mut Router,
    method: Method,
    path: &str,
    authenticated: bool,
    csrf: bool,
    body: &str,
) -> Response {
    let mut request = HttpRequest::builder()
        .method(method)
        .uri(path)
        .header(header::CONTENT_TYPE, "application/json");
    if authenticated {
        request = request.header(header::COOKIE, "cms_session=fixture-session");
    }
    if csrf {
        request = request.header("x-csrf-token", "fixture-csrf");
    }
    app.call(request.body(Body::from(body.to_string())).unwrap())
        .await
        .unwrap()
}
async fn text(response: Response) -> String {
    String::from_utf8(
        to_bytes(response.into_body(), 1024 * 1024)
            .await
            .unwrap()
            .to_vec(),
    )
    .unwrap()
}

#[tokio::test]
async fn health_routes_are_public_and_include_security_and_noindex_headers() {
    let (_fixture, _state, _security, mut app) = setup().await;
    for (path, status) in [("/api/health/live", "ok"), ("/api/health/ready", "ready")] {
        let response = send(&mut app, Method::GET, path, false, false, "").await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()["x-robots-tag"], "noindex, nofollow");
        assert_eq!(response.headers()["x-content-type-options"], "nosniff");
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&text(response).await).unwrap()["status"],
            status
        );
    }
}

#[tokio::test]
async fn router_requires_authentication_and_rejects_bad_csrf_before_mutating_settings() {
    let (fixture, _state, security, mut app) = setup().await;
    let response = send(
        &mut app,
        Method::GET,
        "/api/site/identity",
        false,
        false,
        "",
    )
    .await;
    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(response.headers()["x-content-type-options"], "nosniff");
    session(&security, "admin");
    let response = send(
        &mut app,
        Method::PUT,
        "/api/site/identity",
        true,
        false,
        r#"{"title":"New name","favicon_url":""}"#,
    )
    .await;
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    assert!(
        fixture
            .settings
            .get_setting(crate::site_identity::SETTING_KEY)
            .unwrap()
            .is_none()
    );
    let response = send(
        &mut app,
        Method::PUT,
        "/api/site/identity",
        true,
        true,
        r#"{"title":"New name","favicon_url":""}"#,
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let response = send(&mut app, Method::GET, "/api/site/identity", true, false, "").await;
    assert_eq!(response.headers()["x-robots-tag"], "noindex, nofollow");
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&text(response).await).unwrap()["title"],
        "New name"
    );
}

#[tokio::test]
async fn editor_permissions_hold_when_handlers_are_wired_into_the_real_router() {
    let (_fixture, _state, security, mut app) = setup().await;
    session(&security, "editor");
    for (method, path, body) in [
        (Method::POST, "/api/plugins/seo/install", ""),
        (
            Method::PUT,
            "/api/site/identity",
            r#"{"title":"Forbidden","favicon_url":""}"#,
        ),
        (
            Method::POST,
            "/api/auth/users",
            r#"{"email":"new@example.test","role":"admin"}"#,
        ),
    ] {
        let response = send(&mut app, method, path, true, true, body).await;
        assert_eq!(response.status(), StatusCode::FORBIDDEN, "{path}");
    }
}

#[tokio::test]
async fn admin_spa_fallback_keeps_noindex_and_public_pages_render_through_the_fallback() {
    let (_fixture, _state, _security, mut app) = setup().await;
    let response = send(&mut app, Method::GET, "/admin/settings", false, false, "").await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()["x-robots-tag"], "noindex, nofollow");
    assert!(text(response).await.contains("Builder fixture"));
    let response = send(
        &mut app,
        Method::GET,
        "/builtin-fixture?tag=one+two",
        false,
        false,
        "",
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(!response.headers().contains_key("x-robots-tag"));
    assert!(text(response).await.contains("Saved public content"));
}

#[tokio::test]
async fn missing_public_paths_keep_404_and_render_the_selected_design_without_redirects() {
    let (fixture, _state, _security, mut app) = setup().await;
    let response = send(&mut app, Method::GET, "/missing", false, false, "").await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
    assert_eq!(text(response).await, "Page not found");
    fixture
        .settings
        .set_setting(api::NOT_FOUND_PAGE_SETTING, "fixture")
        .unwrap();
    let response = send(
        &mut app,
        Method::GET,
        "/missing?from=link",
        false,
        false,
        "",
    )
    .await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert!(!response.headers().contains_key(header::LOCATION));
    assert_eq!(response.headers()["x-robots-tag"], "noindex, nofollow");
    assert!(text(response).await.contains("Saved public content"));
    fixture
        .settings
        .set_setting(api::NOT_FOUND_PAGE_SETTING, "deleted")
        .unwrap();
    let response = send(&mut app, Method::GET, "/missing", false, false, "").await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(text(response).await, "Page not found");
}

#[tokio::test]
async fn api_misses_do_not_render_the_public_404_design() {
    let (fixture, _state, security, mut app) = setup().await;
    fixture
        .settings
        .set_setting(api::NOT_FOUND_PAGE_SETTING, "fixture")
        .unwrap();
    session(&security, "admin");
    let response = send(&mut app, Method::GET, "/api/unknown", true, false, "").await;
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
    assert_eq!(response.headers()["x-robots-tag"], "noindex, nofollow");
    assert!(!text(response).await.contains("Saved public content"));
}

#[tokio::test]
async fn login_response_is_never_cached_and_json_validation_reaches_the_handler() {
    let (_fixture, _state, _security, mut app) = setup().await;
    let response = send(
        &mut app,
        Method::POST,
        "/api/auth/login",
        false,
        false,
        "{}",
    )
    .await;
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        response.headers()[header::CACHE_CONTROL],
        "no-store, max-age=0"
    );
    assert_eq!(response.headers()["x-content-type-options"], "nosniff");
}

#[tokio::test]
async fn cors_preflight_is_handled_before_protected_routes() {
    let (_fixture, _state, _security, mut app) = setup().await;
    let request = HttpRequest::builder()
        .method(Method::OPTIONS)
        .uri("/api/site/identity")
        .header(header::ORIGIN, "https://example.test")
        .header(header::ACCESS_CONTROL_REQUEST_METHOD, "PUT")
        .header(
            header::ACCESS_CONTROL_REQUEST_HEADERS,
            "content-type,x-csrf-token",
        )
        .body(Body::empty())
        .unwrap();
    let response = app.call(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers()[header::ACCESS_CONTROL_ALLOW_ORIGIN],
        "https://example.test"
    );
    assert_eq!(
        response.headers()[header::ACCESS_CONTROL_ALLOW_CREDENTIALS],
        "true"
    );
}

#[test]
fn query_parameters_keep_equals_empty_values_and_decode_ascii_escapes() {
    let parsed = parse_query_string(
        "q=one+two&token=a%3Db&empty=&flag&=ignored&q=last&literal=%25&bad=%xx&short=%A",
    );
    assert_eq!(parsed.get("q").map(String::as_str), Some("last"));
    assert_eq!(parsed.get("token").map(String::as_str), Some("a=b"));
    assert_eq!(parsed.get("empty").map(String::as_str), Some(""));
    assert_eq!(parsed.get("flag").map(String::as_str), Some(""));
    assert_eq!(parsed.get("literal").map(String::as_str), Some("%"));
    assert_eq!(parsed.get("bad").map(String::as_str), Some("%xx"));
    assert_eq!(parsed.get("short").map(String::as_str), Some("%A"));
    assert!(!parsed.contains_key(""));
}

#[test]
fn query_parameters_decode_polish_and_emoji_utf8_without_corrupting_separators() {
    let params = parse_query_string(
        "imi%C4%99=Za%C5%BC%C3%B3%C5%82%C4%87&emoji=%F0%9F%8C%99&value=a%26b%3Dc%2Bd",
    );
    assert_eq!(params.get("imię").map(String::as_str), Some("Zażółć"));
    assert_eq!(params.get("emoji").map(String::as_str), Some("🌙"));
    assert_eq!(params.get("value").map(String::as_str), Some("a&b=c+d"));
}

#[tokio::test]
async fn readiness_reports_database_failure_without_exposing_internal_errors() {
    struct Unavailable;
    impl SettingsRepository for Unavailable {
        fn get_setting(&self, _: &str) -> anyhow::Result<Option<String>> {
            anyhow::bail!("private database credentials")
        }
        fn set_setting(&self, _: &str, _: &str) -> anyhow::Result<()> {
            unreachable!()
        }
        fn compare_and_set_setting(
            &self,
            _: &str,
            _: Option<&str>,
            _: &str,
        ) -> anyhow::Result<bool> {
            unreachable!()
        }
        fn delete_setting(&self, _: &str) -> anyhow::Result<()> {
            unreachable!()
        }
        fn list_settings(&self) -> anyhow::Result<Vec<(String, String)>> {
            unreachable!()
        }
    }
    let (fixture, mut state, _, _) = setup().await;
    state.settings_db = Arc::new(Unavailable);
    let mut app = build_router(state, fixture.directory.join("admin"));
    let response = send(&mut app, Method::GET, "/api/health/ready", false, false, "").await;
    assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(
        serde_json::from_str::<serde_json::Value>(&text(response).await).unwrap(),
        json!({"status":"unavailable"})
    );
    assert_eq!(
        send(&mut app, Method::GET, "/api/health/live", false, false, "")
            .await
            .status(),
        StatusCode::OK
    );
}

#[tokio::test]
async fn session_cleanup_removes_expired_sessions_on_its_first_tick() {
    let security = Arc::new(TestSecurity::default());
    session(&security, "admin");
    let mut expired = security
        .sessions
        .lock()
        .unwrap()
        .values()
        .next()
        .unwrap()
        .clone();
    expired.expires_at = 0;
    security
        .sessions
        .lock()
        .unwrap()
        .insert("expired".into(), expired);
    start_session_cleanup(security.clone(), 3600);
    tokio::time::timeout(std::time::Duration::from_secs(2), async {
        loop {
            if !security.sessions.lock().unwrap().contains_key("expired") {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("first cleanup tick should run immediately");
    assert_eq!(security.sessions.lock().unwrap().len(), 1);
}
