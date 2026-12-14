use super::*;
use crate::{builtin_tests::Fixture, test_support::state};
use std::{sync::Arc, sync::atomic::Ordering};

async fn body(response: Response) -> Value {
    serde_json::from_slice(
        &axum::body::to_bytes(response.into_body(), 1024 * 1024)
            .await
            .unwrap(),
    )
    .unwrap()
}

#[tokio::test]
async fn records_request_outcomes_and_only_trusts_forwarded_ip_when_configured() {
    let fixture = Fixture::new(json!({})).await;
    let (mut state, db) = state(&fixture);
    let actor = AuthUser {
        id: "actor".into(),
        email: "actor@example.test".into(),
        role: "admin".into(),
    };
    let mut headers = HeaderMap::new();
    headers.insert(
        "x-forwarded-for",
        " 192.0.2.1, 198.51.100.2".parse().unwrap(),
    );
    headers.insert("user-agent", "x".repeat(600).parse().unwrap());
    record_request(
        &state,
        Some(&actor),
        &Method::PUT,
        "/api/pages/home",
        StatusCode::NO_CONTENT,
        &headers,
    );
    assert_eq!(db.audit.lock().unwrap()[0].ip_address, None);
    Arc::make_mut(&mut state.http_security).trust_proxy = true;
    record_login_failure(
        &state,
        &actor.email,
        Some("actor"),
        "invalid_credentials",
        &headers,
    );
    let entries = db.audit.lock().unwrap();
    assert_eq!(entries[0].action, "pages.update");
    assert_eq!(entries[0].outcome, "success");
    assert_eq!(entries[0].target_id.as_deref(), Some("home"));
    assert_eq!(entries[0].user_agent.as_ref().unwrap().len(), 512);
    assert_eq!(entries[0].metadata["status"], 204);
    assert_eq!(entries[1].ip_address.as_deref(), Some("192.0.2.1"));
    assert_eq!(entries[1].outcome, "failure");
    assert_eq!(entries[1].metadata["reason"], "invalid_credentials");
}

#[tokio::test]
async fn list_validates_filters_limits_and_reports_repository_errors() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    let query = |outcome: Option<&str>, limit| {
        Query(AuditQuery {
            action: None,
            outcome: outcome.map(str::to_string),
            actor: None,
            before_id: None,
            limit,
        })
    };
    assert_eq!(
        list(State(state.clone()), query(Some("invalid"), None))
            .await
            .status(),
        StatusCode::BAD_REQUEST
    );
    for path in ["/api/pages/a", "/api/pages/b"] {
        record_request(
            &state,
            None,
            &Method::DELETE,
            path,
            StatusCode::NO_CONTENT,
            &HeaderMap::new(),
        );
    }
    let entries = body(list(State(state.clone()), query(Some("success"), Some(0))).await).await;
    assert_eq!(entries.as_array().unwrap().len(), 1);
    assert_eq!(entries[0]["target_id"], "b");
    db.fail.store(true, Ordering::Relaxed);
    assert_eq!(
        list(State(state.clone()), query(None, None)).await.status(),
        StatusCode::INTERNAL_SERVER_ERROR
    );
    // Failure to append audit evidence must not turn a completed request into a panic.
    record_request(
        &state,
        None,
        &Method::POST,
        "/api/pages",
        StatusCode::BAD_REQUEST,
        &HeaderMap::new(),
    );
    record_login_failure(
        &state,
        "unknown@example.test",
        None,
        "invalid_credentials",
        &HeaderMap::new(),
    );
}
