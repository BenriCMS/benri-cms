use anyhow::{Context, Result, bail};
use axum::{
    body::Body,
    extract::{Request, State},
    http::{
        HeaderName, HeaderValue, Method, StatusCode,
        header::{AUTHORIZATION, CONTENT_TYPE},
    },
    middleware::Next,
    response::{IntoResponse, Response},
};
use sha2::{Digest, Sha256};
use std::time::Duration;
use subtle::ConstantTimeEq;
use tower_http::cors::{AllowOrigin, CorsLayer};

use crate::AppState;

#[derive(Clone, Debug)]
pub struct HttpSecurityConfig {
    pub production: bool,
    pub secure_cookie: bool,
    pub trust_proxy: bool,
    pub session_seconds: i64,
    pub session_idle_seconds: i64,
    setup_token_hash: Option<[u8; 32]>,
    allowed_origins: Vec<HeaderValue>,
}

impl HttpSecurityConfig {
    pub fn from_env() -> Result<Self> {
        let production = std::env::var("CMS_ENV")
            .map(|value| value.eq_ignore_ascii_case("production"))
            .unwrap_or(false);
        let trust_proxy = env_bool("CMS_TRUST_PROXY", false);
        let secure_cookie = production || env_bool("CMS_AUTH_SECURE_COOKIE", false);
        let session_seconds = env_positive_i64("CMS_SESSION_DAYS", 7)? * 24 * 60 * 60;
        let session_idle_seconds = env_positive_i64("CMS_SESSION_IDLE_MINUTES", 60)? * 60;
        if session_idle_seconds > session_seconds {
            bail!("CMS_SESSION_IDLE_MINUTES cannot exceed CMS_SESSION_DAYS");
        }
        let session_idle_seconds = session_idle_window(
            session_seconds,
            session_idle_seconds,
            crate::auth::trial::enabled(),
        );

        let configured_origins = std::env::var("CMS_ALLOWED_ORIGINS").ok();
        if production {
            let public_url = std::env::var("CMS_PUBLIC_URL")
                .context("CMS_PUBLIC_URL is required when CMS_ENV=production")?;
            if !public_url.starts_with("https://") {
                bail!("CMS_PUBLIC_URL must use https:// in production");
            }
            if !trust_proxy {
                bail!(
                    "CMS_TRUST_PROXY=true is required in production because the core expects HTTPS termination at a trusted reverse proxy"
                );
            }
            if configured_origins.as_deref().is_none_or(str::is_empty) {
                bail!("CMS_ALLOWED_ORIGINS is required when CMS_ENV=production");
            }
        }
        let setup_token = std::env::var("CMS_SETUP_TOKEN")
            .ok()
            .filter(|token| !token.trim().is_empty());
        if setup_token.as_ref().is_some_and(|token| token.len() < 32) {
            bail!("CMS_SETUP_TOKEN must contain at least 32 characters");
        }
        let setup_token_hash =
            setup_token.map(|token| <[u8; 32]>::from(Sha256::digest(token.as_bytes())));

        let origins = configured_origins
            .unwrap_or_else(|| "http://localhost:3000,http://127.0.0.1:3000".to_string());
        let allowed_origins = origins
            .split(',')
            .map(str::trim)
            .filter(|origin| !origin.is_empty())
            .map(|origin| {
                origin
                    .parse::<HeaderValue>()
                    .with_context(|| format!("Invalid CORS origin: {origin}"))
            })
            .collect::<Result<Vec<_>>>()?;
        if allowed_origins.is_empty() {
            bail!("At least one CMS_ALLOWED_ORIGINS value is required");
        }

        Ok(Self {
            production,
            secure_cookie,
            trust_proxy,
            session_seconds,
            session_idle_seconds,
            setup_token_hash,
            allowed_origins,
        })
    }

    pub fn cors_layer(&self) -> CorsLayer {
        CorsLayer::new()
            .allow_origin(AllowOrigin::list(self.allowed_origins.clone()))
            .allow_credentials(true)
            .allow_methods([
                Method::GET,
                Method::HEAD,
                Method::POST,
                Method::PUT,
                Method::PATCH,
                Method::DELETE,
                Method::OPTIONS,
            ])
            .allow_headers([
                CONTENT_TYPE,
                AUTHORIZATION,
                HeaderName::from_static("x-csrf-token"),
            ])
            .max_age(Duration::from_secs(60 * 60))
    }

    pub fn setup_token_required(&self) -> bool {
        self.setup_token_hash.is_some()
    }

    pub fn setup_token_valid(&self, candidate: Option<&str>) -> bool {
        match (&self.setup_token_hash, candidate) {
            (None, _) => true,
            (Some(expected), Some(candidate)) => {
                let actual = <[u8; 32]>::from(Sha256::digest(candidate.as_bytes()));
                bool::from(expected.ct_eq(&actual))
            }
            (Some(_), None) => false,
        }
    }
}

pub async fn enforce(
    State(state): State<AppState>,
    request: Request<Body>,
    next: Next,
) -> Response {
    let path = request.uri().path().to_string();
    if state.http_security.production && state.http_security.trust_proxy {
        let forwarded_https = request
            .headers()
            .get("x-forwarded-proto")
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.split(',').next())
            .is_some_and(|value| value.trim().eq_ignore_ascii_case("https"));
        if !forwarded_https {
            return (
                StatusCode::BAD_REQUEST,
                "HTTPS is required. Check the trusted proxy configuration.",
            )
                .into_response();
        }
    }

    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        "referrer-policy",
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    headers.insert(
        "permissions-policy",
        HeaderValue::from_static("camera=(), microphone=(), geolocation=()"),
    );
    headers.insert("x-frame-options", HeaderValue::from_static("SAMEORIGIN"));
    headers.insert(
        "content-security-policy",
        HeaderValue::from_static("object-src 'none'; base-uri 'self'; frame-ancestors 'self'"),
    );
    if path.starts_with("/api/auth/") {
        headers.insert(
            "cache-control",
            HeaderValue::from_static("no-store, max-age=0"),
        );
    }
    if state.http_security.production {
        headers.insert(
            "strict-transport-security",
            HeaderValue::from_static("max-age=31536000; includeSubDomains"),
        );
    }
    response
}

fn session_idle_window(session_seconds: i64, configured_idle_seconds: i64, demo: bool) -> i64 {
    // A session's last activity is never earlier than its creation. Using its
    // full lifetime prevents idle expiry before its absolute expiry, including
    // in the periodic cleanup and the login/session-list paths.
    if demo {
        session_seconds
    } else {
        configured_idle_seconds
    }
}

fn env_bool(name: &str, default: bool) -> bool {
    std::env::var(name)
        .map(|value| matches!(value.to_ascii_lowercase().as_str(), "1" | "true" | "yes"))
        .unwrap_or(default)
}

fn env_positive_i64(name: &str, default: i64) -> Result<i64> {
    match std::env::var(name) {
        Ok(value) => {
            let parsed = value
                .parse::<i64>()
                .with_context(|| format!("{name} must be a positive integer"))?;
            if parsed <= 0 {
                bail!("{name} must be a positive integer");
            }
            Ok(parsed)
        }
        Err(_) => Ok(default),
    }
}

#[cfg(test)]
mod tests {
    use super::session_idle_window;

    #[test]
    fn demo_session_survives_inactivity_until_absolute_expiry() {
        let lifetime = 7 * 24 * 60 * 60;
        let created = 1_800_000_000;
        let window = session_idle_window(lifetime, 60 * 60, true);
        // Even a never-used session survives every idle cutoff while valid.
        for elapsed in [60 * 60 + 1, 24 * 60 * 60, lifetime - 1] {
            assert!(created > created + elapsed - window);
        }
        assert_eq!(window, lifetime);
    }

    #[test]
    fn regular_session_keeps_configured_idle_expiry() {
        assert_eq!(session_idle_window(7 * 24 * 60 * 60, 60 * 60, false), 60 * 60);
        assert_eq!(session_idle_window(24 * 60 * 60, 15 * 60, false), 15 * 60);
    }
}
