//! Opt-in, one-use browser handoff for isolated trial installations.
use super::{AuthUser, error, hash_token, load_session, session_cookie, session_token};
use crate::AppState;
use axum::{
    Json, Router,
    extract::{Extension, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{Html, IntoResponse, Response},
    routing::{get, post},
};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    sync::{LazyLock, Mutex},
};
use uuid::Uuid;

const LIFETIME: i64 = 30;
const LIMIT: usize = 64;
static TICKETS: LazyLock<Mutex<HashMap<String, Ticket>>> = LazyLock::new(Default::default);

struct Ticket {
    session: String,
    destination: String,
    expires: i64,
}

#[derive(Deserialize)]
pub struct MintInput {
    page_id: String,
}

#[derive(Deserialize)]
pub struct RedeemInput {
    ticket: String,
}

pub(crate) fn enabled() -> bool {
    std::env::var("CMS_TRIAL_MODE").as_deref() == Ok("true")
}

pub fn ui_config() -> Option<Value> {
    if !enabled() {
        return None;
    }
    let configured =
        std::env::var("CMS_TRIAL_HOME_URL").unwrap_or_else(|_| "https://benri.com".into());
    let home_url = url::Url::parse(&configured)
        .ok()
        .filter(|url| {
            matches!(url.scheme(), "http" | "https")
                && url.host_str().is_some()
                && url.username().is_empty()
                && url.password().is_none()
        })
        .map(|url| url.to_string())
        .unwrap_or_else(|| "https://benri.com/".into());
    let signup = std::env::var("CMS_TRIAL_SIGNUP_URL")
        .unwrap_or_else(|_| "https://app.benri.com/api/waitlist".into());
    let signup_url = url::Url::parse(&signup)
        .ok()
        .filter(|url| {
            matches!(url.scheme(), "http" | "https")
                && url.host_str().is_some()
                && url.username().is_empty()
                && url.password().is_none()
        })
        .map(|url| url.to_string());
    let cloud_name = std::env::var("CMS_TRIAL_CLOUD_NAME").unwrap_or_else(|_| "BenriCMS Cloud".into());
    Some(json!({"home_url": home_url, "signup_url": signup_url, "cloud_name": cloud_name}))
}

pub fn restrict_request(
    state: &AppState,
    method: &axum::http::Method,
    path: &str,
    headers: &HeaderMap,
) -> bool {
    if !enabled() {
        return false;
    }
    let control = headers
        .get("x-benri-control-token")
        .and_then(|value| value.to_str().ok());
    if state.http_security.setup_token_required()
        && control.is_some()
        && state.http_security.setup_token_valid(control)
    {
        return false;
    }
    restricted_demo_route(method, path)
}

fn restricted_demo_route(method: &axum::http::Method, path: &str) -> bool {
    let write = !matches!(
        *method,
        axum::http::Method::GET | axum::http::Method::HEAD | axum::http::Method::OPTIONS
    );
    (*method == axum::http::Method::POST
        && (path == "/api/auth/users"
            || (path.starts_with("/api/auth/users/") && path.ends_with("/invitation"))))
        || (write
            && (path == "/api/pages"
                || path.starts_with("/api/pages/")
                || path == "/api/site-elements"
                || path == "/api/admin/page-order"
                || path == "/api/site/not-found-page"))
        || (matches!(*method, axum::http::Method::GET | axum::http::Method::HEAD)
            && path.starts_with("/api/preview/"))
}

#[derive(Deserialize)]
pub struct PreviewInput {
    page_id: String,
    path: String,
    layout: Value,
    site_elements: Option<Value>,
}

pub async fn preview(State(state): State<AppState>, Json(input): Json<PreviewInput>) -> Response {
    if !enabled() {
        return StatusCode::NOT_FOUND.into_response();
    }
    if !input.path.starts_with('/')
        || !input.layout.get("root").is_some_and(Value::is_object)
        || !crate::site_identity::valid_browser_title(&input.layout)
        || input
            .site_elements
            .as_ref()
            .is_some_and(|value| !value.is_object())
    {
        return error(StatusCode::BAD_REQUEST, "Invalid preview layout");
    }
    match state
        .renderer
        .render_unsaved_preview(
            &input.page_id,
            &input.path,
            &input.layout,
            input.site_elements.as_ref(),
        )
        .await
    {
        Ok(html) => private(Html(html).into_response()),
        Err(_) => error(StatusCode::BAD_REQUEST, "Could not preview this page"),
    }
}

pub fn routes() -> Router<AppState> {
    if !enabled() {
        return Router::new();
    }
    Router::new()
        .route("/api/auth/trial-ticket", post(mint))
        .route("/api/trial/preview", post(preview))
        .route("/api/auth/trial-entry", post(redeem))
        .route("/trial/enter", get(entry))
        .route("/trial/enter.js", get(script))
}

fn private(mut response: Response) -> Response {
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("no-referrer"),
    );
    response
}

pub async fn mint(
    headers: HeaderMap,
    Extension(_actor): Extension<AuthUser>,
    Json(input): Json<MintInput>,
) -> Response {
    if !enabled() {
        return StatusCode::NOT_FOUND.into_response();
    }
    if input.page_id.is_empty()
        || input.page_id.len() > 128
        || !input
            .page_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return error(StatusCode::BAD_REQUEST, "Invalid page identifier");
    }
    let Some(session) = session_token(&headers) else {
        return error(StatusCode::UNAUTHORIZED, "Authentication required");
    };
    let now = chrono::Utc::now().timestamp();
    let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let mut tickets = TICKETS.lock().unwrap();
    tickets.retain(|_, ticket| ticket.expires > now);
    if tickets.len() >= LIMIT {
        return error(StatusCode::TOO_MANY_REQUESTS, "Please try again");
    }
    tickets.insert(
        hash_token(&token),
        Ticket {
            session: session.to_owned(),
            destination: format!("/admin/pages/{}", input.page_id),
            expires: now + LIFETIME,
        },
    );
    private(Json(json!({"ticket": token})).into_response())
}

fn take(tickets: &mut HashMap<String, Ticket>, token: &str, now: i64) -> Option<Ticket> {
    tickets
        .remove(&hash_token(token))
        .filter(|ticket| ticket.expires > now)
}

pub async fn redeem(State(state): State<AppState>, Json(input): Json<RedeemInput>) -> Response {
    if !enabled() {
        return StatusCode::NOT_FOUND.into_response();
    }
    let ticket = take(
        &mut TICKETS.lock().unwrap(),
        &input.ticket,
        chrono::Utc::now().timestamp(),
    );
    let Some(ticket) = ticket else {
        return private(error(
            StatusCode::UNAUTHORIZED,
            "Return to Try BenriCMS to continue",
        ));
    };
    // Revoked/expired sessions and disabled users cannot be resurrected by a ticket.
    match load_session(&state, &ticket.session) {
        Ok(Some(session)) if !session.user.disabled => {}
        _ => {
            return private(error(
                StatusCode::UNAUTHORIZED,
                "Return to Try BenriCMS to continue",
            ));
        }
    }
    let mut response = Json(json!({"destination": ticket.destination})).into_response();
    response.headers_mut().insert(
        header::SET_COOKIE,
        HeaderValue::from_str(&session_cookie(&state, &ticket.session))
            .expect("generated session cookie"),
    );
    private(response)
}

pub async fn entry() -> Response {
    if !enabled() {
        return StatusCode::NOT_FOUND.into_response();
    }
    private(Html(include_str!("trial-entry.html")).into_response())
}

pub async fn script() -> Response {
    if !enabled() {
        return StatusCode::NOT_FOUND.into_response();
    }
    private(
        (
            [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
            include_str!("trial-entry.js"),
        )
            .into_response(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn demo_blocks_saved_page_changes_and_url_previews_but_allows_rendering() {
        use axum::http::Method;
        for (method, path) in [
            (Method::POST, "/api/pages"),
            (Method::PUT, "/api/pages/home"),
            (Method::DELETE, "/api/pages/home"),
            (Method::PUT, "/api/site-elements"),
            (Method::GET, "/api/preview/home"),
            (Method::HEAD, "/api/preview/home"),
        ] {
            assert!(restricted_demo_route(&method, path), "{method} {path}");
        }
        for (method, path) in [
            (Method::GET, "/api/pages/home"),
            (Method::POST, "/api/render-block"),
            (Method::POST, "/api/trial/preview"),
            (Method::POST, "/api/auth/trial-ticket"),
        ] {
            assert!(!restricted_demo_route(&method, path), "{method} {path}");
        }
    }

    #[test]
    fn demo_blocks_new_accounts_and_invites_but_keeps_user_listing() {
        use axum::http::Method;
        assert!(restricted_demo_route(&Method::POST, "/api/auth/users"));
        assert!(restricted_demo_route(
            &Method::POST,
            "/api/auth/users/pending/invitation"
        ));
        assert!(!restricted_demo_route(&Method::GET, "/api/auth/users"));
    }

    #[test]
    fn tickets_are_single_use_expire_and_do_not_contain_plaintext_keys() {
        let token = "fixture-token";
        let mut tickets = HashMap::new();
        tickets.insert(
            hash_token(token),
            Ticket {
                session: "fixture-session".into(),
                destination: "/admin/pages/home".into(),
                expires: 200,
            },
        );
        assert!(!tickets.contains_key(token));
        assert!(take(&mut tickets, "wrong-token", 100).is_none());
        assert!(take(&mut tickets, token, 100).is_some());
        assert!(take(&mut tickets, token, 100).is_none());
        tickets.insert(
            hash_token(token),
            Ticket {
                session: "fixture-session".into(),
                destination: "/admin/pages/home".into(),
                expires: 200,
            },
        );
        assert!(take(&mut tickets, token, 200).is_none());
    }
}
