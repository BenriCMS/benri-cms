pub mod trial;

use argon2::{
    Argon2, PasswordHash, PasswordHasher, PasswordVerifier,
    password_hash::{SaltString, rand_core::OsRng},
};
use axum::{
    Json,
    body::Body,
    extract::{Request, State},
    http::{
        HeaderMap, HeaderValue, Method, StatusCode,
        header::{COOKIE, SET_COOKIE},
    },
    middleware::Next,
    response::{IntoResponse, Response},
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::{AppState, models::StoredUser};

const SESSION_COOKIE: &str = "cms_session";
const INVITATION_SECONDS: i64 = 60 * 60 * 48;
const PASSWORD_RECOVERY_SECONDS: i64 = 60 * 60;

#[derive(Clone, Debug, Serialize)]
pub struct AuthUser {
    pub id: String,
    pub email: String,
    pub role: String,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum AccessLevel {
    Public,
    Authenticated,
    Administrator,
}

#[derive(Serialize)]
pub struct ManagedUser {
    pub id: String,
    pub email: String,
    pub role: String,
    pub disabled: bool,
    pub invited: bool,
    pub created_at: i64,
}

impl From<StoredUser> for ManagedUser {
    fn from(user: StoredUser) -> Self {
        Self {
            id: user.id,
            email: user.email,
            role: user.role,
            disabled: user.disabled,
            invited: user.password_hash == "!invited",
            created_at: user.created_at,
        }
    }
}

impl From<StoredUser> for AuthUser {
    fn from(user: StoredUser) -> Self {
        Self {
            id: user.id,
            email: user.email,
            role: user.role,
        }
    }
}

#[derive(Deserialize)]
pub struct Credentials {
    email: String,
    password: String,
    setup_token: Option<String>,
}

#[derive(Deserialize)]
pub struct CreateUser {
    email: String,
    role: String,
}

#[derive(Deserialize)]
pub struct AcceptInvitation {
    password: String,
}

#[derive(Deserialize)]
pub struct UpdateUserAccess {
    role: String,
    disabled: bool,
}

#[derive(Deserialize)]
pub struct ResetUserPassword {
    password: String,
}

#[derive(Deserialize)]
pub struct ChangePassword {
    current_password: String,
    new_password: String,
}

#[derive(Deserialize)]
pub struct RequestPasswordRecovery {
    email: String,
}

#[derive(Deserialize)]
pub struct CompletePasswordRecovery {
    password: String,
}

#[derive(Serialize)]
pub struct SessionView {
    id: String,
    user_agent: String,
    created_at: i64,
    expires_at: i64,
    current: bool,
}

pub async fn status(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let setup_required = match state.security_db.setup_required() {
        Ok(required) => required,
        Err(error_value) => {
            tracing::error!("Could not determine setup status: {error_value}");
            return error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not determine setup status",
            );
        }
    };
    let session =
        session_token(&headers).and_then(|token| load_session(&state, token).ok().flatten());

    Json(json!({
        "setup_required": setup_required,
        "setup_token_required": setup_required && state.http_security.setup_token_required(),
        "authenticated": session.is_some(),
        "demo": trial::ui_config(),
        "user": session.map(|session| AuthUser::from(session.user)),
    }))
    .into_response()
}

pub async fn setup(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(credentials): Json<Credentials>,
) -> Response {
    match state.security_db.setup_required() {
        Ok(true) => {}
        Ok(false) => return error(StatusCode::CONFLICT, "CMS setup is already complete"),
        Err(error_value) => {
            tracing::error!("Could not check setup state: {error_value}");
            return error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not complete setup",
            );
        }
    }
    if !state
        .http_security
        .setup_token_valid(credentials.setup_token.as_deref())
    {
        return error(StatusCode::FORBIDDEN, "Invalid setup token");
    }

    let (email, password_hash) = match validate_and_hash(credentials) {
        Ok(result) => result,
        Err(response) => return response,
    };
    let user_id = Uuid::new_v4().to_string();
    match state
        .security_db
        .create_initial_admin(&user_id, &email, &password_hash)
    {
        Ok(true) => {}
        Ok(false) => return error(StatusCode::CONFLICT, "CMS setup is already complete"),
        Err(error_value) => {
            tracing::error!("Could not create initial administrator: {error_value}");
            return error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not create administrator",
            );
        }
    }

    let user = StoredUser {
        id: user_id,
        email,
        password_hash,
        role: "admin".to_string(),
        disabled: false,
        created_at: chrono::Utc::now().timestamp(),
    };
    let actor = AuthUser::from(user.clone());
    crate::audit::record(
        &state,
        Some(&actor),
        "auth.setup_completed",
        Some("user"),
        Some(&actor.id),
        "success",
        &headers,
        json!({}),
    );
    create_authenticated_response(&state, user, user_agent(&headers))
}

pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(credentials): Json<Credentials>,
) -> Response {
    let email = credentials.email.trim().to_lowercase();
    let now = chrono::Utc::now().timestamp();
    if let Ok(Some(locked_until)) = state.security_db.login_locked_until(&email, now) {
        crate::audit::record_login_failure(&state, &email, None, "locked", &headers);
        return (
            StatusCode::TOO_MANY_REQUESTS,
            Json(json!({
                "error": "Too many failed attempts. Try again later.",
                "retry_after": locked_until - now,
            })),
        )
            .into_response();
    }
    let user = match state.security_db.get_user_by_email(&email) {
        Ok(Some(user)) => user,
        Ok(None) => {
            let _ = state.security_db.record_failed_login(&email, now);
            crate::audit::record_login_failure(
                &state,
                &email,
                None,
                "invalid_credentials",
                &headers,
            );
            return invalid_credentials();
        }
        Err(error_value) => {
            tracing::error!("Could not load user for login: {error_value}");
            return error(StatusCode::INTERNAL_SERVER_ERROR, "Could not sign in");
        }
    };

    if user.disabled {
        let _ = state.security_db.record_failed_login(&email, now);
        crate::audit::record_login_failure(
            &state,
            &email,
            Some(&user.id),
            "invalid_credentials",
            &headers,
        );
        return invalid_credentials();
    }

    let verified = PasswordHash::new(&user.password_hash)
        .ok()
        .and_then(|hash| {
            Argon2::default()
                .verify_password(credentials.password.as_bytes(), &hash)
                .ok()
        })
        .is_some();
    if !verified {
        let locked_until = state.security_db.record_failed_login(&email, now).ok().flatten();
        crate::audit::record_login_failure(
            &state,
            &email,
            Some(&user.id),
            if locked_until.is_some() {
                "locked"
            } else {
                "invalid_credentials"
            },
            &headers,
        );
        if let Some(locked_until) = locked_until {
            return (
                StatusCode::TOO_MANY_REQUESTS,
                Json(json!({
                    "error": "Too many failed attempts. Try again later.",
                    "retry_after": locked_until - now,
                })),
            )
                .into_response();
        }
        return invalid_credentials();
    }

    let _ = state.security_db.clear_failed_logins(&email);
    let actor = AuthUser::from(user.clone());
    crate::audit::record(
        &state,
        Some(&actor),
        "auth.login",
        Some("user"),
        Some(&actor.id),
        "success",
        &headers,
        json!({}),
    );
    create_authenticated_response(&state, user, user_agent(&headers))
}

pub async fn request_password_recovery(
    State(state): State<AppState>,
    Json(input): Json<RequestPasswordRecovery>,
) -> Response {
    let email = input.email.trim().to_lowercase();
    let generic = (
        StatusCode::ACCEPTED,
        Json(json!({
            "message": "If an eligible account exists, password reset instructions will be sent."
        })),
    )
        .into_response();
    if !state.mailer.status().configured {
        return generic;
    }
    let user = match state.security_db.get_user_by_email(&email) {
        Ok(Some(user))
            if !user.disabled && user.password_hash != "!invited" => user,
        Ok(_) => return generic,
        Err(error_value) => {
            tracing::error!("Could not process password recovery request: {error_value}");
            return generic;
        }
    };
    let (token, token_hash, expires_at) = new_password_recovery();
    match state.security_db.create_password_recovery(
        &user.id,
        &token_hash,
        expires_at,
        chrono::Utc::now().timestamp(),
    ) {
        Ok(true) => {
            if let Err(error_value) = state.mailer.send_password_recovery(&user.email, &token).await
            {
                tracing::error!("Could not deliver password recovery email: {error_value}");
            }
        }
        Ok(false) => {}
        Err(error_value) => {
            tracing::error!("Could not create password recovery: {error_value}");
        }
    }
    generic
}

pub fn create_host_password_recovery(
    db: &dyn crate::security_repository::SecurityRepository,
    mailer: &crate::mailer::Mailer,
    email: &str,
) -> anyhow::Result<String> {
    let email = email.trim().to_lowercase();
    let user = db
        .get_user_by_email(&email)?
        .filter(|user| !user.disabled && user.password_hash != "!invited")
        .ok_or_else(|| anyhow::anyhow!("No eligible active account found for {email}"))?;
    let (token, token_hash, expires_at) = new_password_recovery();
    db.replace_password_recovery(
        &user.id,
        &token_hash,
        expires_at,
        chrono::Utc::now().timestamp(),
    )?;
    Ok(mailer.password_recovery_url(&token))
}

pub async fn complete_password_recovery(
    State(state): State<AppState>,
    axum::extract::Path(token): axum::extract::Path<String>,
    Json(input): Json<CompletePasswordRecovery>,
) -> Response {
    let password_hash = match hash_password(&input.password) {
        Ok(hash) => hash,
        Err(response) => return response,
    };
    match state.security_db.consume_password_recovery(
        &hash_token(&token),
        &password_hash,
        chrono::Utc::now().timestamp(),
    ) {
        Ok(true) => Json(json!({
            "message": "Password updated. Sign in with your new password."
        }))
        .into_response(),
        Ok(false) => error(
            StatusCode::BAD_REQUEST,
            "This password reset link is invalid or has expired",
        ),
        Err(error_value) => {
            tracing::error!("Could not complete password recovery: {error_value}");
            error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not reset password",
            )
        }
    }
}

pub async fn logout(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(token) = session_token(&headers) {
        if let Err(error_value) = state.security_db.delete_session(&hash_token(token)) {
            tracing::error!("Could not delete session: {error_value}");
        }
    }
    let mut response = StatusCode::NO_CONTENT.into_response();
    response.headers_mut().insert(
        SET_COOKIE,
        HeaderValue::from_str(&expired_cookie(&state)).expect("valid cookie header"),
    );
    response
}

pub async fn me(request: Request) -> Response {
    let Some(user) = request.extensions().get::<AuthUser>() else {
        return error(StatusCode::UNAUTHORIZED, "Authentication required");
    };
    let csrf_token = request
        .extensions()
        .get::<CsrfToken>()
        .map(|token| token.0.as_str());
    Json(json!({ "user": user, "csrf_token": csrf_token })).into_response()
}

pub async fn change_password(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Extension(actor): axum::extract::Extension<AuthUser>,
    Json(input): Json<ChangePassword>,
) -> Response {
    let user = match state.security_db.get_user_by_email(&actor.email) {
        Ok(Some(user)) => user,
        _ => return error(StatusCode::NOT_FOUND, "User not found"),
    };
    let current_valid = PasswordHash::new(&user.password_hash)
        .ok()
        .is_some_and(|hash| {
            Argon2::default()
                .verify_password(input.current_password.as_bytes(), &hash)
                .is_ok()
        });
    if !current_valid {
        return error(StatusCode::BAD_REQUEST, "Current password is incorrect");
    }
    let new_hash = match hash_password(&input.new_password) {
        Ok(hash) => hash,
        Err(response) => return response,
    };
    match state.security_db.change_user_password(&actor.id, &new_hash) {
        Ok(true) => {
            let mut rotated_user = user;
            rotated_user.password_hash = new_hash;
            create_authenticated_response(&state, rotated_user, user_agent(&headers))
        }
        Ok(false) => error(StatusCode::CONFLICT, "Could not change password"),
        Err(error_value) => {
            tracing::error!("Could not change password: {error_value}");
            error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not change password",
            )
        }
    }
}

pub async fn list_sessions(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Extension(actor): axum::extract::Extension<AuthUser>,
) -> Response {
    let current_id = session_token(&headers)
        .and_then(|token| load_session(&state, token).ok().flatten())
        .map(|session| session.id);
    let idle_cutoff = chrono::Utc::now().timestamp() - state.http_security.session_idle_seconds;
    match state.security_db.list_user_sessions(&actor.id, idle_cutoff) {
        Ok(sessions) => Json(
            sessions
                .into_iter()
                .map(|session| SessionView {
                    current: current_id.as_deref() == Some(session.id.as_str()),
                    id: session.id,
                    user_agent: session.user_agent,
                    created_at: session.created_at,
                    expires_at: session.expires_at,
                })
                .collect::<Vec<_>>(),
        )
        .into_response(),
        Err(error_value) => {
            tracing::error!("Could not list sessions: {error_value}");
            error(StatusCode::INTERNAL_SERVER_ERROR, "Could not load sessions")
        }
    }
}

pub async fn revoke_session(
    State(state): State<AppState>,
    axum::extract::Path(id): axum::extract::Path<String>,
    axum::extract::Extension(actor): axum::extract::Extension<AuthUser>,
) -> Response {
    match state.security_db.delete_user_session(&actor.id, &id) {
        Ok(true) => StatusCode::NO_CONTENT.into_response(),
        Ok(false) => error(StatusCode::NOT_FOUND, "Session not found"),
        Err(error_value) => {
            tracing::error!("Could not revoke session: {error_value}");
            error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not revoke session",
            )
        }
    }
}

pub async fn logout_all_devices(
    State(state): State<AppState>,
    axum::extract::Extension(actor): axum::extract::Extension<AuthUser>,
) -> Response {
    if let Err(error_value) = state.security_db.delete_user_sessions(&actor.id) {
        tracing::error!("Could not revoke all sessions: {error_value}");
        return error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not revoke sessions",
        );
    }
    let mut response = StatusCode::NO_CONTENT.into_response();
    response.headers_mut().insert(
        SET_COOKIE,
        HeaderValue::from_str(&expired_cookie(&state)).expect("valid cookie header"),
    );
    response
}

pub async fn list_users(State(state): State<AppState>) -> Response {
    match state.security_db.list_users() {
        Ok(users) => {
            Json(users.into_iter().map(ManagedUser::from).collect::<Vec<_>>()).into_response()
        }
        Err(error_value) => {
            tracing::error!("Could not list users: {error_value}");
            error(StatusCode::INTERNAL_SERVER_ERROR, "Could not load users")
        }
    }
}

pub async fn create_user(State(state): State<AppState>, Json(input): Json<CreateUser>) -> Response {
    if !valid_role(&input.role) {
        return error(StatusCode::BAD_REQUEST, "Role must be admin or editor");
    }
    let email = match validate_email(&input.email) {
        Ok(email) => email,
        Err(response) => return response,
    };
    let user_id = Uuid::new_v4().to_string();
    let (invitation_token, token_hash, expires_at) = new_invitation();
    match state
        .security_db
        .create_invited_user(&user_id, &email, &input.role, &token_hash, expires_at)
    {
        Ok(()) => {
            let delivery = match state
                .mailer
                .send_invitation(&email, &invitation_token)
                .await
            {
                Ok(()) if state.mailer.status().automatic_delivery => "sent",
                Ok(()) => "preview",
                Err(error_value) => {
                    tracing::warn!("Invitation email was not delivered: {error_value}");
                    "manual"
                }
            };
            (
                StatusCode::CREATED,
                Json(json!({
                    "id": user_id,
                    "email": email,
                    "role": input.role,
                    "disabled": false,
                    "invited": true,
                    "created_at": chrono::Utc::now().timestamp(),
                    "invitation_token": invitation_token,
                    "invitation_url": state.mailer.invitation_url(&invitation_token),
                    "invitation_expires_at": expires_at,
                    "delivery": delivery,
                })),
            )
                .into_response()
        }
        Err(error_value) => {
            tracing::warn!("Could not create managed user: {error_value}");
            error(
                StatusCode::CONFLICT,
                "An account with this email already exists",
            )
        }
    }
}

pub async fn resend_invitation(
    State(state): State<AppState>,
    axum::extract::Path(id): axum::extract::Path<String>,
) -> Response {
    let (invitation_token, token_hash, expires_at) = new_invitation();
    match state
        .security_db
        .replace_user_invitation(&id, &token_hash, expires_at)
    {
        Ok(true) => {
            let recipient = state
                .security_db
                .list_users()
                .ok()
                .and_then(|users| users.into_iter().find(|user| user.id == id))
                .map(|user| user.email);
            let delivery = match recipient.as_deref() {
                Some(email) => match state.mailer.send_invitation(email, &invitation_token).await {
                    Ok(()) if state.mailer.status().automatic_delivery => "sent",
                    Ok(()) => "preview",
                    Err(error_value) => {
                        tracing::warn!("Invitation email was not delivered: {error_value}");
                        "manual"
                    }
                },
                None => "manual",
            };
            Json(json!({
                "invitation_token": invitation_token,
                "invitation_url": state.mailer.invitation_url(&invitation_token),
                "invitation_expires_at": expires_at,
                "delivery": delivery,
            }))
            .into_response()
        }
        Ok(false) => error(
            StatusCode::CONFLICT,
            "Only pending invitations can be reissued",
        ),
        Err(error_value) => {
            tracing::error!("Could not reissue invitation: {error_value}");
            error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not reissue invitation",
            )
        }
    }
}

pub async fn mail_status(State(state): State<AppState>) -> Response {
    Json(state.mailer.status()).into_response()
}

pub async fn send_test_email(
    State(state): State<AppState>,
    axum::extract::Extension(actor): axum::extract::Extension<AuthUser>,
) -> Response {
    match state.mailer.send_test(&actor.email).await {
        Ok(()) => Json(json!({ "sent_to": actor.email })).into_response(),
        Err(error_value) => {
            tracing::warn!("Test email failed: {error_value}");
            error(
                StatusCode::SERVICE_UNAVAILABLE,
                "Email delivery failed. Check the server mail configuration.",
            )
        }
    }
}

pub async fn accept_invitation(
    State(state): State<AppState>,
    axum::extract::Path(token): axum::extract::Path<String>,
    headers: HeaderMap,
    Json(input): Json<AcceptInvitation>,
) -> Response {
    let password_hash = match hash_password(&input.password) {
        Ok(hash) => hash,
        Err(response) => return response,
    };
    match state.security_db.accept_user_invitation(
        &hash_token(&token),
        &password_hash,
        chrono::Utc::now().timestamp(),
    ) {
        Ok(Some(user)) if !user.disabled => {
            create_authenticated_response(&state, user, user_agent(&headers))
        }
        Ok(Some(_)) => error(StatusCode::FORBIDDEN, "This account is disabled"),
        Ok(None) => error(
            StatusCode::GONE,
            "This invitation is invalid or has expired",
        ),
        Err(error_value) => {
            tracing::error!("Could not accept invitation: {error_value}");
            error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not accept invitation",
            )
        }
    }
}

pub async fn invitation_details(
    State(state): State<AppState>,
    axum::extract::Path(token): axum::extract::Path<String>,
) -> Response {
    match state
        .security_db
        .get_user_invitation_email(&hash_token(&token), chrono::Utc::now().timestamp())
    {
        Ok(Some(email)) => Json(json!({ "email": email })).into_response(),
        Ok(None) => error(
            StatusCode::GONE,
            "This invitation is invalid or has expired",
        ),
        Err(error_value) => {
            tracing::error!("Could not load invitation: {error_value}");
            error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not load invitation",
            )
        }
    }
}

pub async fn update_user_access(
    State(state): State<AppState>,
    axum::extract::Path(id): axum::extract::Path<String>,
    axum::extract::Extension(actor): axum::extract::Extension<AuthUser>,
    Json(input): Json<UpdateUserAccess>,
) -> Response {
    if !valid_role(&input.role) {
        return error(StatusCode::BAD_REQUEST, "Role must be admin or editor");
    }
    if actor.id == id && (input.role != "admin" || input.disabled) {
        return error(
            StatusCode::CONFLICT,
            "You cannot disable or demote your own account",
        );
    }
    match state
        .security_db
        .update_user_access(&id, &input.role, input.disabled)
    {
        Ok(true) => StatusCode::NO_CONTENT.into_response(),
        Ok(false) => error(StatusCode::NOT_FOUND, "User not found"),
        Err(error_value) => {
            tracing::warn!("Could not update user access: {error_value}");
            error(StatusCode::CONFLICT, &error_value.to_string())
        }
    }
}

pub async fn reset_user_password(
    State(state): State<AppState>,
    axum::extract::Path(id): axum::extract::Path<String>,
    Json(input): Json<ResetUserPassword>,
) -> Response {
    let password_hash = match hash_password(&input.password) {
        Ok(hash) => hash,
        Err(response) => return response,
    };
    match state.security_db.update_user_password(&id, &password_hash) {
        Ok(true) => StatusCode::NO_CONTENT.into_response(),
        Ok(false) => error(StatusCode::NOT_FOUND, "User not found"),
        Err(error_value) => {
            tracing::error!("Could not reset user password: {error_value}");
            error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not reset password",
            )
        }
    }
}

pub async fn delete_user(
    State(state): State<AppState>,
    axum::extract::Path(id): axum::extract::Path<String>,
    axum::extract::Extension(actor): axum::extract::Extension<AuthUser>,
) -> Response {
    if actor.id == id {
        return error(StatusCode::CONFLICT, "You cannot delete your own account");
    }
    match state.security_db.delete_user(&id) {
        Ok(true) => StatusCode::NO_CONTENT.into_response(),
        Ok(false) => error(StatusCode::NOT_FOUND, "User not found"),
        Err(error_value) => {
            tracing::warn!("Could not delete user: {error_value}");
            error(StatusCode::CONFLICT, &error_value.to_string())
        }
    }
}

#[derive(Clone)]
struct CsrfToken(String);

pub async fn require_auth(
    State(state): State<AppState>,
    mut request: Request<Body>,
    next: Next,
) -> Response {
    let path = request.uri().path().to_string();
    let method = request.method().clone();
    let headers = request.headers().clone();
    if access_level(&method, &path) == AccessLevel::Public {
        return next.run(request).await;
    }

    let token = match session_token(request.headers()) {
        Some(token) => token.to_string(),
        None => return error(StatusCode::UNAUTHORIZED, "Authentication required"),
    };
    let session = match load_session(&state, &token) {
        Ok(Some(session)) => session,
        Ok(None) => return error(StatusCode::UNAUTHORIZED, "Session expired"),
        Err(error_value) => {
            tracing::error!("Could not validate session: {error_value}");
            return error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not validate session",
            );
        }
    };
    if session.user.disabled {
        let _ = state.security_db.delete_session(&hash_token(&token));
        return error(StatusCode::UNAUTHORIZED, "Account is disabled");
    }

    let actor = AuthUser::from(session.user.clone());
    if is_unsafe(&method) {
        let csrf_header = request
            .headers()
            .get("x-csrf-token")
            .and_then(|value| value.to_str().ok());
        if csrf_header != Some(session.csrf_token.as_str()) {
            let response = error(StatusCode::FORBIDDEN, "Invalid CSRF token");
            crate::audit::record_request(
                &state,
                Some(&actor),
                &method,
                &path,
                response.status(),
                &headers,
            );
            return response;
        }
    }

    if access_level(&method, &path) == AccessLevel::Administrator
        && session.user.role != "admin"
    {
        let response = error(StatusCode::FORBIDDEN, "Administrator access required");
        crate::audit::record_request(
            &state,
            Some(&actor),
            &method,
            &path,
            response.status(),
            &headers,
        );
        return response;
    }

    if trial::restrict_request(&state, &method, &path, &headers) {
        return error(
            StatusCode::FORBIDDEN,
            "This action is unavailable in the demo.",
        );
    }

    request.extensions_mut().insert(actor.clone());
    request
        .extensions_mut()
        .insert(CsrfToken(session.csrf_token));
    let response = next.run(request).await;
    if is_unsafe(&method) {
        crate::audit::record_request(
            &state,
            Some(&actor),
            &method,
            &path,
            response.status(),
            &headers,
        );
    }
    response
}

fn access_level(method: &Method, path: &str) -> AccessLevel {
    if *method == Method::OPTIONS
        || !path.starts_with("/api/")
        || matches!(
            path,
            "/api/health/live"
                | "/api/health/ready"
                | "/api/auth/status"
                | "/api/auth/setup"
                | "/api/auth/login"
                | "/api/auth/password-recovery"
        )
        || (*method == Method::POST && path == "/api/auth/trial-entry")
        || (*method == Method::POST && path.starts_with("/api/auth/password-recovery/"))
        || (*method == Method::GET && path.starts_with("/api/auth/invitations/"))
        || (*method == Method::POST
            && path.starts_with("/api/auth/invitations/")
            && path.ends_with("/accept"))
        || (*method == Method::GET
            && matches!(
                path,
                "/api/theme/css" | "/api/theme/config" | "/api/page/plugin-css"
            ))
    {
        return AccessLevel::Public;
    }

    if path == "/api/auth/trial-ticket"
        || path.starts_with("/api/auth/users")
        || path.starts_with("/api/auth/mail")
        || path.starts_with("/api/auth/audit-log")
        || (path.starts_with("/api/plugins") && is_unsafe(method))
        || (is_unsafe(method)
            && (path.starts_with("/api/themes")
                || path.starts_with("/api/theme/")
                || path == "/api/site-elements"
                || path == "/api/site/identity"
                || path == "/api/site/not-found-page"))
    {
        return AccessLevel::Administrator;
    }

    AccessLevel::Authenticated
}

fn is_unsafe(method: &Method) -> bool {
    !matches!(*method, Method::GET | Method::HEAD | Method::OPTIONS)
}

fn validate_and_hash(credentials: Credentials) -> Result<(String, String), Response> {
    let email = validate_email(&credentials.email)?;
    let password_hash = hash_password(&credentials.password)?;
    Ok((email, password_hash))
}

fn validate_email(value: &str) -> Result<String, Response> {
    let email = value.trim().to_lowercase();
    if email.len() > 254 || !email.contains('@') || email.starts_with('@') || email.ends_with('@') {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "Enter a valid email address",
        ));
    }
    Ok(email)
}

fn hash_password(password: &str) -> Result<String, Response> {
    if !(12..=256).contains(&password.len()) {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "Password must be between 12 and 256 characters",
        ));
    }
    let classes = [
        password.chars().any(|character| character.is_lowercase()),
        password.chars().any(|character| character.is_uppercase()),
        password.chars().any(|character| character.is_ascii_digit()),
        password
            .chars()
            .any(|character| !character.is_alphanumeric()),
    ]
    .into_iter()
    .filter(|present| *present)
    .count();
    let normalized = password.to_ascii_lowercase();
    let common = [
        "password123!",
        "administrator",
        "letmein123456",
        "qwerty123456",
    ];
    if (password.len() < 16 && classes < 3)
        || common.iter().any(|candidate| normalized == *candidate)
    {
        return Err(error(
            StatusCode::BAD_REQUEST,
            "Use a stronger password: at least 16 characters, or combine three of uppercase, lowercase, numbers, and symbols",
        ));
    }

    let salt = SaltString::generate(&mut OsRng);
    let password_hash = Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map_err(|error_value| {
            tracing::error!("Could not hash password: {error_value}");
            error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Could not create account",
            )
        })?
        .to_string();
    Ok(password_hash)
}

fn valid_role(role: &str) -> bool {
    matches!(role, "admin" | "editor")
}

fn new_invitation() -> (String, String, i64) {
    let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let expires_at = chrono::Utc::now().timestamp() + INVITATION_SECONDS;
    let token_hash = hash_token(&token);
    (token, token_hash, expires_at)
}

fn new_password_recovery() -> (String, String, i64) {
    let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let expires_at = chrono::Utc::now().timestamp() + PASSWORD_RECOVERY_SECONDS;
    let token_hash = hash_token(&token);
    (token, token_hash, expires_at)
}

fn hash_token(token: &str) -> String {
    format!("{:x}", Sha256::digest(token.as_bytes()))
}

fn create_authenticated_response(state: &AppState, user: StoredUser, user_agent: &str) -> Response {
    let session_id = Uuid::new_v4().to_string();
    let token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let csrf_token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let expires_at = chrono::Utc::now().timestamp() + state.http_security.session_seconds;
    if let Err(error_value) = state.security_db.create_session(
        &session_id,
        &hash_token(&token),
        &user.id,
        &csrf_token,
        user_agent,
        expires_at,
    ) {
        tracing::error!("Could not create session: {error_value}");
        return error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Could not create session",
        );
    }
    let now = chrono::Utc::now().timestamp();
    let _ = state
        .security_db
        .delete_expired_sessions(now, now - state.http_security.session_idle_seconds);

    let mut response =
        Json(json!({ "user": AuthUser::from(user), "csrf_token": csrf_token })).into_response();
    response.headers_mut().insert(
        SET_COOKIE,
        HeaderValue::from_str(&session_cookie(state, &token)).expect("valid cookie header"),
    );
    response
}

fn user_agent(headers: &HeaderMap) -> &str {
    headers
        .get("user-agent")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("Unknown device")
}

fn session_token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(COOKIE)?
        .to_str()
        .ok()?
        .split(';')
        .map(str::trim)
        .find_map(|cookie| cookie.strip_prefix(&format!("{SESSION_COOKIE}=")))
}

fn session_cookie(state: &AppState, token: &str) -> String {
    let secure = if state.http_security.secure_cookie {
        "; Secure"
    } else {
        ""
    };
    let session_seconds = state.http_security.session_seconds;
    format!(
        "{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={session_seconds}{secure}"
    )
}

fn expired_cookie(state: &AppState) -> String {
    let secure = if state.http_security.secure_cookie {
        "; Secure"
    } else {
        ""
    };
    format!("{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0{secure}")
}

fn load_session(
    state: &AppState,
    token: &str,
) -> anyhow::Result<Option<crate::models::StoredSession>> {
    let now = chrono::Utc::now().timestamp();
    state.security_db.get_session(
        &hash_token(token),
        now,
        now - state.http_security.session_idle_seconds,
    )
}

fn invalid_credentials() -> Response {
    error(StatusCode::UNAUTHORIZED, "Invalid email or password")
}

fn error(status: StatusCode, message: &str) -> Response {
    (status, Json(json!({ "error": message }))).into_response()
}

#[cfg(test)]
mod authorization_tests {
    use super::{AccessLevel, access_level};
    use axum::http::Method;

    #[test]
    fn public_routes_are_explicit_and_preflight_is_allowed() {
        for (method, path) in [
            (Method::GET, "/api/health/live"),
            (Method::GET, "/api/health/ready"),
            (Method::GET, "/api/auth/status"),
            (Method::POST, "/api/auth/login"),
            (Method::POST, "/api/auth/trial-entry"),
            (Method::POST, "/api/auth/password-recovery"),
            (Method::POST, "/api/auth/password-recovery/token"),
            (Method::GET, "/api/auth/invitations/token"),
            (Method::POST, "/api/auth/invitations/token/accept"),
            (Method::GET, "/api/theme/css"),
            (Method::GET, "/api/theme/config"),
            (Method::GET, "/api/page/plugin-css"),
            (Method::OPTIONS, "/api/pages"),
            (Method::GET, "/published-page"),
        ] {
            assert_eq!(
                access_level(&method, path),
                AccessLevel::Public,
                "{method} {path}"
            );
        }
    }

    #[test]
    fn editors_can_manage_content_and_read_required_configuration() {
        for (method, path) in [
            (Method::GET, "/api/pages"),
            (Method::GET, "/api/admin/page-order"),
            (Method::PUT, "/api/admin/page-order"),
            (Method::POST, "/api/pages"),
            (Method::PUT, "/api/pages/page-id"),
            (Method::DELETE, "/api/pages/page-id"),
            (Method::POST, "/api/render-block"),
            (Method::POST, "/api/collections"),
            (Method::PUT, "/api/collections/posts/items/item-id"),
            (Method::POST, "/api/media/upload"),
            (Method::GET, "/api/media"),
            (Method::DELETE, "/api/media/image.png"),
            (Method::GET, "/api/plugins"),
            (Method::GET, "/api/plugins/text-block"),
            (Method::GET, "/api/plugins/cookie-consent/settings"),
            (Method::GET, "/api/plugins/cookie-consent/integrations"),
            (Method::GET, "/api/plugins/cookie-consent/diagnostics"),
            (Method::GET, "/api/themes"),
            (Method::GET, "/api/templates"),
            (Method::GET, "/api/site-elements"),
            (Method::GET, "/api/site/identity"),
            (Method::GET, "/api/site/not-found-page"),
        ] {
            assert_eq!(
                access_level(&method, path),
                AccessLevel::Authenticated,
                "{method} {path}"
            );
        }
    }

    #[test]
    fn administrator_operations_are_method_sensitive() {
        for (method, path) in [
            (Method::POST, "/api/auth/trial-ticket"),
            (Method::GET, "/api/auth/users"),
            (Method::POST, "/api/auth/users"),
            (Method::DELETE, "/api/auth/users/user-id"),
            (Method::GET, "/api/auth/audit-log"),
            (Method::POST, "/api/plugins"),
            (Method::POST, "/api/plugins/example/action"),
            (Method::POST, "/api/plugins/cookie-consent/install"),
            (Method::DELETE, "/api/plugins/cookie-consent/install"),
            (Method::POST, "/api/plugins/cookie-consent/enable"),
            (Method::POST, "/api/plugins/cookie-consent/disable"),
            (Method::PUT, "/api/plugins/cookie-consent/settings"),
            (Method::DELETE, "/api/plugins/cookie-consent/settings"),
            (Method::PUT, "/api/plugins/cookie-consent/integrations"),
            (Method::POST, "/api/themes/theme-id/activate"),
            (Method::PUT, "/api/theme/colors"),
            (Method::DELETE, "/api/theme/custom-font"),
            (Method::PUT, "/api/site-elements"),
            (Method::PUT, "/api/site/identity"),
            (Method::PUT, "/api/site/not-found-page"),
        ] {
            assert_eq!(
                access_level(&method, path),
                AccessLevel::Administrator,
                "{method} {path}"
            );
        }

        assert_eq!(
            access_level(&Method::GET, "/api/themes/theme-id"),
            AccessLevel::Authenticated
        );
    }

    #[test]
    fn unclassified_api_routes_default_to_authenticated() {
        assert_eq!(
            access_level(&Method::GET, "/api/future-feature"),
            AccessLevel::Authenticated
        );
        assert_eq!(
            access_level(&Method::POST, "/api/future-feature"),
            AccessLevel::Authenticated
        );
    }
}
