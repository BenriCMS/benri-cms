use super::*;
use crate::{
    builtin_tests::Fixture,
    models::StoredSession,
    test_support::{TestSecurity, state},
};
use axum::{
    Router,
    extract::{Extension, Path},
    middleware,
    routing::any,
};
use std::sync::{Arc, atomic::Ordering};
use tower::Service;

fn user(role: &str) -> StoredUser {
    StoredUser {
        id: "user-1".into(),
        email: "user@example.test".into(),
        password_hash: "!invited".into(),
        role: role.into(),
        disabled: false,
        created_at: 10,
    }
}
fn add_session(db: &TestSecurity, user: StoredUser) {
    db.users.lock().unwrap().push(user.clone());
    db.sessions.lock().unwrap().insert(
        hash_token("secret"),
        StoredSession {
            user,
            id: "session-1".into(),
            csrf_token: "csrf-secret".into(),
            expires_at: chrono::Utc::now().timestamp() + 600,
        },
    );
}
fn headers() -> HeaderMap {
    let mut headers = HeaderMap::new();
    headers.insert(COOKIE, "cms_session=secret".parse().unwrap());
    headers
}
async fn body(response: Response) -> serde_json::Value {
    let bytes = axum::body::to_bytes(response.into_body(), 1024 * 1024)
        .await
        .unwrap();
    serde_json::from_slice(&bytes).unwrap()
}
async fn request(
    state: AppState,
    method: Method,
    path: &str,
    cookie: bool,
    csrf: Option<&str>,
) -> Response {
    let mut app = Router::new()
        .fallback(any(me))
        .layer(middleware::from_fn_with_state(state, require_auth));
    let mut request = Request::builder().method(method).uri(path);
    if cookie {
        request = request.header(COOKIE, "cms_session=secret");
    }
    if let Some(token) = csrf {
        request = request.header("x-csrf-token", token);
    }
    app.call(request.body(Body::empty()).unwrap())
        .await
        .unwrap()
}

#[tokio::test]
async fn middleware_requires_session_and_attaches_only_public_user_and_csrf_fields() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    assert_eq!(
        request(state.clone(), Method::GET, "/api/pages", false, None)
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        request(state.clone(), Method::GET, "/api/pages", true, None)
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );
    add_session(&db, user("editor"));
    let response = request(state, Method::GET, "/api/pages", true, None).await;
    assert_eq!(response.status(), StatusCode::OK);
    let json = body(response).await;
    assert_eq!(json["user"]["email"], "user@example.test");
    assert_eq!(json["csrf_token"], "csrf-secret");
    assert!(json["user"].get("password_hash").is_none());
}

#[tokio::test]
async fn middleware_rejects_bad_csrf_before_authorization_and_records_the_failure() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    add_session(&db, user("editor"));
    for csrf in [None, Some("wrong")] {
        assert_eq!(
            request(state.clone(), Method::POST, "/api/pages", true, csrf)
                .await
                .status(),
            StatusCode::FORBIDDEN
        );
    }
    assert_eq!(
        request(
            state.clone(),
            Method::POST,
            "/api/pages",
            true,
            Some("csrf-secret")
        )
        .await
        .status(),
        StatusCode::OK
    );
    let entries = db.audit.lock().unwrap();
    assert_eq!(entries.len(), 3);
    assert_eq!(entries[0].outcome, "failure");
    assert_eq!(entries[2].outcome, "success");
    assert_eq!(entries[2].actor_id.as_deref(), Some("user-1"));
}

#[tokio::test]
async fn middleware_enforces_administrator_access_and_removes_disabled_sessions() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    add_session(&db, user("editor"));
    assert_eq!(
        request(state.clone(), Method::GET, "/api/auth/users", true, None)
            .await
            .status(),
        StatusCode::FORBIDDEN
    );
    db.sessions
        .lock()
        .unwrap()
        .get_mut(&hash_token("secret"))
        .unwrap()
        .user
        .role = "admin".into();
    assert_eq!(
        request(state.clone(), Method::GET, "/api/auth/users", true, None)
            .await
            .status(),
        StatusCode::OK
    );
    db.sessions
        .lock()
        .unwrap()
        .get_mut(&hash_token("secret"))
        .unwrap()
        .user
        .disabled = true;
    assert_eq!(
        request(state.clone(), Method::GET, "/api/pages", true, None)
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );
    assert!(db.sessions.lock().unwrap().is_empty());
    db.fail.store(true, Ordering::Relaxed);
    assert_eq!(
        request(state, Method::GET, "/api/pages", true, None)
            .await
            .status(),
        StatusCode::INTERNAL_SERVER_ERROR
    );
}

#[tokio::test]
async fn status_returns_setup_and_session_state_without_exposing_hashes() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    let initial = body(status(State(state.clone()), HeaderMap::new()).await).await;
    assert_eq!(initial["setup_required"], true);
    assert_eq!(initial["authenticated"], false);
    add_session(&db, user("admin"));
    let signed_in = body(status(State(state.clone()), headers()).await).await;
    assert_eq!(signed_in["setup_required"], false);
    assert_eq!(signed_in["authenticated"], true);
    assert!(signed_in["user"].get("password_hash").is_none());
    db.fail.store(true, Ordering::Relaxed);
    assert_eq!(
        status(State(state), HeaderMap::new()).await.status(),
        StatusCode::INTERNAL_SERVER_ERROR
    );
}

#[tokio::test]
async fn login_failure_is_generic_for_unknown_disabled_invited_and_wrong_password_accounts() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    for variant in ["missing", "disabled", "invited", "incorrect"] {
        db.users.lock().unwrap().clear();
        if variant != "missing" {
            let mut account = user("editor");
            account.disabled = variant == "disabled";
            if variant == "incorrect" {
                account.password_hash = hash_password("Original-Password42").unwrap();
            }
            db.users.lock().unwrap().push(account);
        }
        let response = login(
            State(state.clone()),
            HeaderMap::new(),
            Json(Credentials {
                email: " USER@example.test ".into(),
                password: "incorrect".into(),
                setup_token: None,
            }),
        )
        .await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
        assert_eq!(body(response).await["error"], "Invalid email or password");
    }
    assert_eq!(db.audit.lock().unwrap().len(), 4);
    *db.locked_until.lock().unwrap() = Some(chrono::Utc::now().timestamp() + 120);
    let response = login(
        State(state),
        HeaderMap::new(),
        Json(Credentials {
            email: "user@example.test".into(),
            password: "ignored".into(),
            setup_token: None,
        }),
    )
    .await;
    assert_eq!(response.status(), StatusCode::TOO_MANY_REQUESTS);
    assert!(body(response).await["retry_after"].as_i64().unwrap() > 0);
}

#[tokio::test]
async fn successful_login_creates_hashed_session_cookie_and_records_success() {
    let fixture = Fixture::new(json!({})).await;
    let (mut state, db) = state(&fixture);
    Arc::make_mut(&mut state.http_security).secure_cookie = true;
    let mut account = user("admin");
    account.password_hash = hash_password("Original-Password42").unwrap();
    db.users.lock().unwrap().push(account);
    let response = login(
        State(state.clone()),
        HeaderMap::new(),
        Json(Credentials {
            email: "USER@example.test".into(),
            password: "Original-Password42".into(),
            setup_token: None,
        }),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let cookie = response.headers()[SET_COOKIE].to_str().unwrap();
    assert!(cookie.contains("HttpOnly; SameSite=Strict"));
    assert!(cookie.ends_with("; Secure"));
    let raw = cookie
        .strip_prefix("cms_session=")
        .unwrap()
        .split(';')
        .next()
        .unwrap();
    assert!(db.sessions.lock().unwrap().contains_key(&hash_token(raw)));
    assert!(!db.sessions.lock().unwrap().contains_key(raw));
    assert_eq!(db.audit.lock().unwrap()[0].outcome, "success");
    let output = body(response).await;
    assert_eq!(output["user"]["role"], "admin");
    assert!(output["csrf_token"].as_str().is_some_and(|s| !s.is_empty()));
}

#[tokio::test]
async fn session_lists_mark_current_and_revocation_is_user_scoped() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    let account = user("editor");
    add_session(&db, account.clone());
    let actor = AuthUser::from(account);
    let sessions =
        body(list_sessions(State(state.clone()), headers(), Extension(actor.clone())).await).await;
    assert_eq!(sessions[0]["current"], true);
    assert_eq!(
        revoke_session(
            State(state.clone()),
            Path("unknown".into()),
            Extension(actor.clone())
        )
        .await
        .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        revoke_session(
            State(state.clone()),
            Path("session-1".into()),
            Extension(actor.clone())
        )
        .await
        .status(),
        StatusCode::NO_CONTENT
    );
    assert!(db.sessions.lock().unwrap().is_empty());
    add_session(&db, user("editor"));
    let response = logout_all_devices(State(state.clone()), Extension(actor)).await;
    assert_eq!(response.status(), StatusCode::NO_CONTENT);
    assert!(
        response.headers()[SET_COOKIE]
            .to_str()
            .unwrap()
            .contains("Max-Age=0")
    );
    assert!(db.sessions.lock().unwrap().is_empty());
    let response = logout(State(state), headers()).await;
    assert_eq!(response.status(), StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn administrators_cannot_delete_disable_or_demote_themselves() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    let account = user("admin");
    db.users.lock().unwrap().push(account.clone());
    let actor = AuthUser::from(account);
    for (role, disabled) in [("editor", false), ("admin", true)] {
        assert_eq!(
            update_user_access(
                State(state.clone()),
                Path(actor.id.clone()),
                Extension(actor.clone()),
                Json(UpdateUserAccess {
                    role: role.into(),
                    disabled
                })
            )
            .await
            .status(),
            StatusCode::CONFLICT
        );
    }
    assert_eq!(
        delete_user(
            State(state.clone()),
            Path(actor.id.clone()),
            Extension(actor.clone())
        )
        .await
        .status(),
        StatusCode::CONFLICT
    );
    assert_eq!(
        update_user_access(
            State(state.clone()),
            Path("missing".into()),
            Extension(actor.clone()),
            Json(UpdateUserAccess {
                role: "viewer".into(),
                disabled: false
            })
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        delete_user(State(state), Path("missing".into()), Extension(actor))
            .await
            .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(db.users.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn password_recovery_does_not_disclose_account_existence_when_mail_is_disabled() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    let missing = body(
        request_password_recovery(
            State(state.clone()),
            Json(RequestPasswordRecovery {
                email: "missing@example.test".into(),
            }),
        )
        .await,
    )
    .await;
    db.users.lock().unwrap().push(user("admin"));
    let exists = body(
        request_password_recovery(
            State(state.clone()),
            Json(RequestPasswordRecovery {
                email: "user@example.test".into(),
            }),
        )
        .await,
    )
    .await;
    assert_eq!(missing, exists);
    assert!(db.recoveries.lock().unwrap().is_empty());
    let response = complete_password_recovery(
        State(state),
        Path("unknown-token".into()),
        Json(CompletePasswordRecovery {
            password: "New-Password-2026".into(),
        }),
    )
    .await;
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}
