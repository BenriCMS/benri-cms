use axum::{
    Json,
    extract::{Query, State},
    http::{HeaderMap, Method, StatusCode},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{AppState, auth::AuthUser};

#[derive(Deserialize)]
pub struct AuditQuery {
    action: Option<String>,
    outcome: Option<String>,
    actor: Option<String>,
    before_id: Option<i64>,
    limit: Option<u32>,
}

pub async fn list(
    State(state): State<AppState>,
    Query(query): Query<AuditQuery>,
) -> Response {
    if query
        .outcome
        .as_deref()
        .is_some_and(|value| !matches!(value, "success" | "failure"))
    {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Outcome must be success or failure" })),
        )
            .into_response();
    }
    let limit = query.limit.unwrap_or(50).clamp(1, 100);
    match state.security_db.list_audit_entries(
        nonempty(query.action.as_deref()),
        nonempty(query.outcome.as_deref()),
        nonempty(query.actor.as_deref()),
        query.before_id,
        limit,
    ) {
        Ok(entries) => Json(entries).into_response(),
        Err(error) => {
            tracing::error!("Could not list audit entries: {error}");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": "Could not load audit log" })),
            )
                .into_response()
        }
    }
}

pub fn record_request(
    state: &AppState,
    actor: Option<&AuthUser>,
    method: &Method,
    path: &str,
    status: StatusCode,
    headers: &HeaderMap,
) {
    let (action, target_type, target_id) = classify(method, path);
    record(
        state,
        actor,
        &action,
        target_type.as_deref(),
        target_id.as_deref(),
        if status.is_success() {
            "success"
        } else {
            "failure"
        },
        headers,
        json!({ "method": method.as_str(), "path": path, "status": status.as_u16() }),
    );
}

#[allow(clippy::too_many_arguments)]
pub fn record(
    state: &AppState,
    actor: Option<&AuthUser>,
    action: &str,
    target_type: Option<&str>,
    target_id: Option<&str>,
    outcome: &str,
    headers: &HeaderMap,
    metadata: Value,
) {
    let ip = client_ip(state, headers);
    let user_agent = headers
        .get("user-agent")
        .and_then(|value| value.to_str().ok())
        .map(|value| truncate(value, 512));
    if let Err(error) = state.security_db.append_audit_entry(
        actor.map(|value| value.id.as_str()),
        actor.map(|value| value.email.as_str()),
        action,
        target_type,
        target_id,
        outcome,
        ip.as_deref(),
        user_agent.as_deref(),
        &metadata,
    ) {
        tracing::error!("Could not append audit entry: {error}");
    }
}

pub fn record_login_failure(
    state: &AppState,
    email: &str,
    target_id: Option<&str>,
    reason: &str,
    headers: &HeaderMap,
) {
    let ip = client_ip(state, headers);
    let user_agent = headers
        .get("user-agent")
        .and_then(|value| value.to_str().ok())
        .map(|value| truncate(value, 512));
    if let Err(error) = state.security_db.append_audit_entry(
        None,
        Some(email),
        "auth.login",
        Some("user"),
        target_id,
        "failure",
        ip.as_deref(),
        user_agent.as_deref(),
        &json!({ "reason": reason }),
    ) {
        tracing::error!("Could not append failed-login audit entry: {error}");
    }
}

fn classify(method: &Method, path: &str) -> (String, Option<String>, Option<String>) {
    let segments = path
        .trim_matches('/')
        .split('/')
        .map(str::to_string)
        .collect::<Vec<_>>();
    let verb = match *method {
        Method::POST => "create",
        Method::PUT | Method::PATCH => "update",
        Method::DELETE => "delete",
        _ => "access",
    };
    let auth_resource = segments.get(1).is_some_and(|value| value == "auth");
    let resource_index = if auth_resource { 2 } else { 1 };
    let resource = segments
        .get(resource_index)
        .cloned()
        .unwrap_or_else(|| "api".to_string());
    let target_id = segments.get(resource_index + 1).cloned();
    (format!("{resource}.{verb}"), Some(resource), target_id)
}

fn client_ip(state: &AppState, headers: &HeaderMap) -> Option<String> {
    if !state.http_security.trust_proxy {
        return None;
    }
    headers
        .get("x-forwarded-for")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(',').next())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| truncate(value, 64))
}

fn truncate(value: &str, max: usize) -> String {
    value.chars().take(max).collect()
}

fn nonempty(value: Option<&str>) -> Option<&str> {
    value.map(str::trim).filter(|value| !value.is_empty())
}

#[cfg(test)]
#[path = "audit_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "audit_handler_tests.rs"]
mod handler_tests;
