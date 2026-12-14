#![recursion_limit = "256"]

mod blocks;
#[cfg(test)]
mod builtin_tests;

mod api;
mod audit;
mod auth;
mod database_config;
mod documentation_site;
mod content_repository;
mod file_watcher;
mod global_extensions;
mod http_security;
mod mailer;
mod media;
mod responsive_media;
mod html_tags;
mod iframe_accessibility;
mod iframe_loading;
mod models;
mod plugin;
mod postgres;
mod postgres_content;
mod postgres_plugin;
mod postgres_security;
mod postgres_settings;
mod plugin_repository;
mod renderer;
mod routing;
mod security_repository;
mod settings_repository;
mod site_identity;
mod site_navigation;
mod site_appearance;
mod site_palette;
mod starter_site;
mod theme;

use anyhow::Result;
use axum::{
    Json,
    Router,
    extract::{DefaultBodyLimit, Request, State},
    http::{StatusCode, header},
    response::{Html, IntoResponse, Response},
    routing::{delete, get, post, put},
};
use axum::middleware;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use tracing::{Instrument, info};
use tracing_subscriber::EnvFilter;

use crate::database_config::DatabaseConfig;
use crate::content_repository::ContentRepository;
use crate::global_extensions::{GlobalExtensionRegistry, SeoExtension};
use crate::plugin::PluginRegistry;
use crate::plugin_repository::PluginRepository;
use crate::renderer::Renderer;
use crate::routing::RouteMatcher;
use crate::security_repository::SecurityRepository;
use crate::settings_repository::SettingsRepository;
use crate::theme::ThemeRegistry;

#[derive(Clone)]
pub struct AppState {
    pub security_db: Arc<dyn SecurityRepository>,
    pub content_db: Arc<dyn ContentRepository>,
    pub plugin_db: Arc<dyn PluginRepository>,
    pub settings_db: Arc<dyn SettingsRepository>,
    pub plugin_registry: Arc<PluginRegistry>,
    pub theme_registry: Arc<ThemeRegistry>,
    pub renderer: Arc<Renderer>,
    pub global_extensions: Arc<GlobalExtensionRegistry>,
    pub route_matcher: Arc<RouteMatcher>,
    pub uploads_dir: Arc<PathBuf>,
    pub http_security: Arc<http_security::HttpSecurityConfig>,
    pub mailer: Arc<mailer::Mailer>,
}

#[tokio::main]
async fn main() -> Result<()> {
    // Initialize logging with filter to exclude cranelift spam
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("debug"))
        .add_directive("cranelift=off".parse().unwrap())
        .add_directive("wasmtime_cranelift=off".parse().unwrap());

    tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(true)
        .init();

    let command = std::env::args().skip(1).collect::<Vec<_>>();
    if command.first().map(String::as_str) == Some("init-starter-site") {
        return starter_site::initialize(&command[1..]).await;
    }
    if command.first().map(String::as_str) == Some("serve-docs") {
        return documentation_site::serve(&command[1..]).await;
    }
    if command.first().map(String::as_str) == Some("postgres-migrate") {
        if command.len() != 1 {
            anyhow::bail!("Usage: benri-core postgres-migrate");
        }
        let config = DatabaseConfig::from_env()?;
        let database = postgres::PostgresDatabase::connect(&config.url).await?;
        database.migrate().await?;
        database.health_check().await?;
        println!("PostgreSQL migrations are current.");
        return Ok(());
    }
    if command.first().map(String::as_str) == Some("recovery-link") {
        let email = command
            .get(1)
            .ok_or_else(|| anyhow::anyhow!("Usage: benri-core recovery-link <email>"))?;
        if command.len() != 2 {
            anyhow::bail!("Usage: benri-core recovery-link <email>");
        }
        let config = DatabaseConfig::from_env()?;
        let db = postgres::PostgresDatabase::connect(&config.url).await?;
        db.migrate().await?;
        let mailer = mailer::Mailer::from_env(false)?;
        let link = auth::create_host_password_recovery(&db, &mailer, email)?;
        println!("{link}");
        return Ok(());
    }
    if !command.is_empty() {
        anyhow::bail!(
            "Unknown command. Usage: benri-core [recovery-link <email> | postgres-migrate | serve-docs <directory> [bind-address] | init-starter-site <theme> <template> [docs-url]]"
        );
    }

    info!("Starting BenriCMS Core...");

    let http_security = Arc::new(http_security::HttpSecurityConfig::from_env()?);
    let mailer = Arc::new(mailer::Mailer::from_env(http_security.production)?);

    // Determine plugins directory
    // Try environment variable first, then relative paths
    let plugins_dir = std::env::var("CMS_PLUGINS_DIR").unwrap_or_else(|_| {
        // Try relative to current directory
        if std::path::Path::new("plugins").exists() {
            "plugins".to_string()
        } else if std::path::Path::new("../plugins").exists() {
            "../plugins".to_string()
        } else {
            // Fallback to plugins in current dir
            "plugins".to_string()
        }
    });

    info!("Using plugins directory: {}", plugins_dir);

    let database_config = DatabaseConfig::from_env()?;
    info!(
        "Using PostgreSQL database: {}",
        database_config.safe_location()
    );

    let database = Arc::new(postgres::PostgresDatabase::connect(&database_config.url).await?);
    database.migrate().await?;
    database.health_check().await?;
    let security_db: Arc<dyn SecurityRepository> = database.clone();
    let content_db: Arc<dyn ContentRepository> = database.clone();
    let plugin_db: Arc<dyn PluginRepository> = database.clone();
    let settings_db: Arc<dyn SettingsRepository> = database;
    if http_security.production
        && security_db.setup_required()?
        && !http_security.setup_token_required()
    {
        anyhow::bail!(
            "CMS_SETUP_TOKEN with at least 32 characters is required until production setup is complete"
        );
    }

    // Initialize plugin registry with lazy loading
    let mut plugin_registry = PluginRegistry::new(&plugins_dir)?;
    plugin_registry.set_repositories(content_db.clone(), plugin_db.clone());

    // Load plugin manifests and WASM for only used plugins
    plugin_registry.load_plugins().await?;

    let total = plugin_registry.total_count().await;
    let loaded = plugin_registry.loaded_count().await;
    info!(
        "Components: {} total, {} WASM components loaded (built-ins render natively)",
        total, loaded
    );

    let plugin_registry = Arc::new(plugin_registry);

    // Determine themes directory
    let themes_dir = std::env::var("CMS_THEMES_DIR").unwrap_or_else(|_| {
        if std::path::Path::new("themes").exists() {
            "themes".to_string()
        } else if std::path::Path::new("../themes").exists() {
            "../themes".to_string()
        } else {
            "themes".to_string()
        }
    });

    info!("Using themes directory: {}", themes_dir);

    // Initialize theme registry
    let theme_registry = ThemeRegistry::new(&themes_dir)?;
    theme_registry.load_themes().await?;

    // Restore active theme from database
    if let Ok(Some(active_theme_id)) = settings_db.get_setting("active_theme") {
        if let Err(e) = theme_registry.set_active_theme(&active_theme_id).await {
            tracing::warn!(
                "Failed to restore active theme '{}': {}",
                active_theme_id,
                e
            );
        }
    }

    let theme_count = theme_registry.total_count().await;
    info!("Themes: {} loaded", theme_count);

    let theme_registry = Arc::new(theme_registry);

    let existing_page_paths = content_db
        .list_pages()?
        .into_iter()
        .map(|(_, path, _)| path)
        .collect::<Vec<_>>();
    let mut global_extensions = GlobalExtensionRegistry::new(
        settings_db.clone(),
        plugin_registry.clone(),
        existing_page_paths,
    );
    global_extensions.register_core_content_metadata(content_db.clone(), plugin_db.clone());
    global_extensions.register(Arc::new(SeoExtension::new(
        content_db.clone(),
        plugin_db.clone(),
        settings_db.clone(),
    )))?;
    let global_extensions = Arc::new(global_extensions);

    // Initialize renderer
    let renderer = Arc::new(Renderer::new(
        content_db.clone(),
        plugin_db.clone(),
        settings_db.clone(),
        plugin_registry.clone(),
        theme_registry.clone(),
        global_extensions.clone(),
    ));

    // Start theme file watcher for hot-reload
    let themes_path = std::path::PathBuf::from(&themes_dir);
    match file_watcher::start_theme_watcher(themes_path) {
        Ok(rx) => {
            file_watcher::start_hot_reload_handler(theme_registry.clone(), renderer.clone(), rx);
            info!("Theme hot-reload enabled");
        }
        Err(e) => {
            tracing::warn!(
                "Failed to start theme file watcher: {}. Hot-reload disabled.",
                e
            );
        }
    }

    // Initialize route matcher with pre-built cache
    let route_matcher = Arc::new(RouteMatcher::new(content_db.clone()));
    if let Err(e) = route_matcher.rebuild_cache().await {
        tracing::warn!("Failed to build initial route cache: {}", e);
    }

    // Start background pre-compilation of all plugins
    // This ensures unused plugins are ready when user adds them to a page
    plugin_registry.start_background_precompilation();

    let app_state = AppState {
        security_db,
        content_db,
        plugin_db,
        settings_db,
        plugin_registry,
        theme_registry,
        renderer,
        global_extensions,
        route_matcher,
        uploads_dir: Arc::new(resolve_uploads_dir()?),
        http_security: http_security.clone(),
        mailer,
    };
    start_session_cleanup(
        app_state.security_db.clone(),
        app_state.http_security.session_idle_seconds,
    );

    // Build router
    let admin_dir = resolve_admin_dir(http_security.production)?;
    let admin_index = admin_dir.join("index.html");

    let app = Router::new()
        .merge(auth::trial::routes())
        .nest_service(
            "/admin",
            tower_http::services::ServeDir::new(&admin_dir)
                .fallback(tower_http::services::ServeFile::new(admin_index)),
        )
        .route("/api/health/live", get(liveness))
        .route("/api/health/ready", get(readiness))
        .route("/api/auth/status", get(auth::status))
        .route("/api/auth/setup", post(auth::setup))
        .route("/api/auth/login", post(auth::login))
        .route(
            "/api/auth/password-recovery",
            post(auth::request_password_recovery),
        )
        .route(
            "/api/auth/password-recovery/:token",
            post(auth::complete_password_recovery),
        )
        .route("/api/auth/logout", post(auth::logout))
        .route("/api/auth/me", get(auth::me))
        .route("/api/auth/mail", get(auth::mail_status))
        .route("/api/auth/mail/test", post(auth::send_test_email))
        .route("/api/auth/audit-log", get(audit::list))
        .route("/api/auth/password", put(auth::change_password))
        .route(
            "/api/auth/sessions",
            get(auth::list_sessions).delete(auth::logout_all_devices),
        )
        .route(
            "/api/auth/sessions/:id",
            delete(auth::revoke_session),
        )
        .route(
            "/api/auth/users",
            get(auth::list_users).post(auth::create_user),
        )
        .route(
            "/api/auth/users/:id",
            put(auth::update_user_access).delete(auth::delete_user),
        )
        .route(
            "/api/auth/users/:id/password",
            put(auth::reset_user_password),
        )
        .route(
            "/api/auth/users/:id/invitation",
            post(auth::resend_invitation),
        )
        .route(
            "/api/auth/invitations/:token/accept",
            post(auth::accept_invitation),
        )
        .route(
            "/api/auth/invitations/:token",
            get(auth::invitation_details),
        )
        // API routes
        .route("/api/plugins", get(api::list_plugins))
        .route("/api/plugins/:id", get(api::get_plugin))
        .route(
            "/api/plugins/:id/install",
            post(api::install_plugin).delete(api::uninstall_plugin),
        )
        .route("/api/plugins/:id/enable", post(api::enable_plugin))
        .route("/api/plugins/:id/disable", post(api::disable_plugin))
        .route("/api/plugins/:id/update", post(api::update_plugin))
        .route(
            "/api/plugins/cookie-consent/settings",
            get(api::get_cookie_consent_settings)
                .put(api::put_cookie_consent_settings)
                .delete(api::reset_cookie_consent_settings),
        )
        .route(
            "/api/plugins/cookie-consent/integrations",
            get(api::get_consent_integrations).put(api::put_consent_integrations),
        )
        .route(
            "/api/plugins/cookie-consent/diagnostics",
            get(api::get_consent_diagnostics),
        )
        .route(
            "/api/plugins/seo/settings",
            get(api::get_seo_settings)
                .put(api::put_seo_settings)
                .delete(api::reset_seo_settings),
        )
        .route(
            "/api/plugins/seo/validate",
            post(api::validate_seo_configuration),
        )
        .route("/api/plugins", post(api::register_plugin))
        .route("/api/admin/page-order", get(api::get_page_order).put(api::put_page_order))
        .route("/api/pages", get(api::list_pages))
        .route("/api/pages/:id", get(api::get_page))
        .route("/api/pages", post(api::create_page))
        .route("/api/pages/:id", put(api::update_page))
        .route("/api/pages/:id", delete(api::delete_page))
        .route("/api/pages/:id/seo-preview", get(api::preview_page_seo))
        .route("/api/preview/:id", get(api::preview_page))
        .route("/api/render-block", post(api::render_block))
        .route(
            "/api/site-elements",
            get(api::get_site_elements).put(api::put_site_elements),
        )
        .route(
            "/api/site/identity",
            get(api::get_site_identity).put(api::put_site_identity),
        )
        .route(
            "/api/site/not-found-page",
            get(api::get_not_found_page).put(api::put_not_found_page),
        )
        .route(
            "/api/collections",
            get(api::list_collections).post(api::create_collection),
        )
        .route("/api/collections/:name", get(api::get_collection))
        .route(
            "/api/collections/:name/items",
            get(api::list_collection_items),
        )
        .route(
            "/api/collections/:name/items/:id",
            get(api::get_collection_item),
        )
        .route(
            "/api/collections/:name/items",
            post(api::create_collection_item),
        )
        .route(
            "/api/collections/:name/items/:id",
            put(api::update_collection_item),
        )
        .route(
            "/api/collections/:name/items/:id",
            delete(api::delete_collection_item),
        )
        // Theme routes
        .route("/api/themes", get(api::list_themes))
        .route("/api/themes/:id", get(api::get_theme))
        .route("/api/themes/:id/activate", post(api::set_active_theme))
        .route("/api/themes/:id/css", get(api::get_theme_css))
        .route("/api/theme/css", get(api::get_active_theme_css))
        .route(
            "/api/theme/colors",
            put(api::put_theme_color_overrides).delete(api::delete_theme_color_overrides),
        )
        .route(
            "/api/theme/site-font",
            put(api::put_theme_site_font).delete(api::delete_theme_site_font),
        )
        .route("/api/theme/date-display", put(api::put_site_date_display))
        .route("/api/theme/custom-font/google", put(api::put_google_font))
        .route(
            "/api/theme/custom-font/upload",
            post(api::upload_custom_font).layer(DefaultBodyLimit::max(11 * 1024 * 1024)),
        )
        .route("/api/theme/custom-font", delete(api::delete_custom_font))
        .route("/api/page/plugin-css", get(api::get_page_plugin_css))
        .route(
            "/api/media/upload",
            post(api::upload_media).layer(DefaultBodyLimit::max(21 * 1024 * 1024)),
        )
        .route("/api/media", get(api::list_media))
        .route("/api/media/:filename", delete(api::delete_media))
        .route("/api/theme/config", get(api::get_theme_config))
        // Template routes
        .route("/api/templates", get(api::list_templates))
        .route("/api/templates/:template_id", get(api::get_template))
        .route(
            "/api/themes/:theme_id/templates/:template_id",
            get(api::get_theme_template),
        )
        // Serve theme static assets (with CSS minification)
        .route("/themes/*path", get(api::serve_theme_asset))
        .route("/uploads/:filename", get(api::serve_uploaded_media))
        // Production routes (catch-all for page rendering)
        .fallback(get(render_page))
        .layer(middleware::from_fn(add_noindex_response_header))
        .layer(middleware::from_fn_with_state(
            app_state.clone(),
            auth::require_auth,
        ))
        .layer(
            tower_http::trace::TraceLayer::new_for_http()
                .make_span_with(|request: &Request<_>| {
                    tracing::info_span!(
                        "request",
                        method = %request.method(),
                        uri = %request.uri(),
                        version = ?request.version(),
                    )
                })
                .on_request(|request: &Request<_>, _span: &tracing::Span| {
                    tracing::info!("Request started: {} {}", request.method(), request.uri());
                })
                .on_response(
                    |response: &axum::http::Response<_>,
                     latency: std::time::Duration,
                     _span: &tracing::Span| {
                        tracing::info!("Response: {} ({:?})", response.status(), latency);
                    },
                )
                .on_failure(
                    |error: tower_http::classify::ServerErrorsFailureClass,
                     _latency: std::time::Duration,
                     _span: &tracing::Span| {
                        tracing::error!("Request failed: {:?}", error);
                    },
                ),
        )
        .layer(http_security.cors_layer())
        // Enable gzip and brotli compression for responses
        .layer(
            tower_http::compression::CompressionLayer::new()
                .gzip(true)
                .br(true),
        )
        .layer(middleware::from_fn_with_state(
            app_state.clone(),
            http_security::enforce,
        ))
        .with_state(app_state);

    // Start server
    let port = std::env::var("CMS_PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(8080);
    let bind_address: std::net::IpAddr = std::env::var("CMS_BIND_ADDRESS")
        .unwrap_or_else(|_| "0.0.0.0".to_string())
        .parse()?;
    let addr = SocketAddr::new(bind_address, port);
    info!("Server listening on {}", addr);

    let listener = tokio::net::TcpListener::bind(addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}

async fn add_noindex_response_header(
    request: Request,
    next: middleware::Next,
) -> Response {
    let noindex = requires_noindex_header(request.uri().path());
    let mut response = next.run(request).await;
    if noindex {
        response.headers_mut().insert(
            header::HeaderName::from_static("x-robots-tag"),
            header::HeaderValue::from_static("noindex, nofollow"),
        );
    }
    response
}

fn requires_noindex_header(path: &str) -> bool {
    path == "/api"
        || path.starts_with("/api/")
        || path == "/admin"
        || path.starts_with("/admin/")
}

#[cfg(test)]
mod response_header_tests {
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
}

async fn liveness() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ok" }))
}

async fn readiness(State(state): State<AppState>) -> impl IntoResponse {
    match state.settings_db.get_setting("__cms_readiness_probe__") {
        Ok(_) => (
            StatusCode::OK,
            Json(serde_json::json!({ "status": "ready" })),
        ),
        Err(error) => {
            tracing::error!("Database readiness check failed: {error}");
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(serde_json::json!({ "status": "unavailable" })),
            )
        }
    }
}

fn resolve_uploads_dir() -> Result<PathBuf> {
    let uploads_dir = std::env::var("CMS_UPLOADS_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            if std::path::Path::new("plugins").exists() {
                PathBuf::from("uploads")
            } else if std::path::Path::new("../plugins").exists() {
                PathBuf::from("../uploads")
            } else {
                PathBuf::from("uploads")
            }
        });

    std::fs::create_dir_all(&uploads_dir)?;
    Ok(uploads_dir)
}

fn resolve_admin_dir(production: bool) -> Result<PathBuf> {
    let admin_dir = std::env::var("CMS_ADMIN_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            if std::path::Path::new("builder/dist").exists() {
                PathBuf::from("builder/dist")
            } else {
                PathBuf::from("../builder/dist")
            }
        });
    if production && !admin_dir.join("index.html").is_file() {
        anyhow::bail!(
            "CMS admin build is missing at {}; set CMS_ADMIN_DIR to the Builder dist directory",
            admin_dir.display()
        );
    }
    Ok(admin_dir)
}

fn start_session_cleanup(db: Arc<dyn SecurityRepository>, idle_seconds: i64) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(60 * 60));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            let now = chrono::Utc::now().timestamp();
            if let Err(error) = db.delete_expired_sessions(now, now - idle_seconds) {
                tracing::warn!("Failed to clean up expired sessions: {error}");
            }
        }
    });
}

async fn render_page(
    axum::extract::State(state): axum::extract::State<AppState>,
    request: Request,
) -> Response {
    let path = request.uri().path().to_string();
    if path == "/api" || path.starts_with("/api/") {
        return StatusCode::NOT_FOUND.into_response();
    }
    let if_none_match = request
        .headers()
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        .map(str::to_string);
    let span = tracing::info_span!("render_page", path = %path);

    // Extract query parameters from URL
    let query_params: std::collections::HashMap<String, String> = request
        .uri()
        .query()
        .map(|q| parse_query_string(q))
        .unwrap_or_default();

    async move {
        tracing::info!("render_page called for path: {}", path);

        match state.global_extensions.render_public_route(&path).await {
            Ok(Some(extension_response)) => {
                return build_extension_response(extension_response, if_none_match.as_deref());
            }
            Ok(None) => {}
            Err(error) => {
                tracing::error!(path, %error, "Global extension route failed");
                return StatusCode::INTERNAL_SERVER_ERROR.into_response();
            }
        }

        match state.route_matcher.match_route(&path).await {
            Ok(Some((page_id, route_params))) => {
                tracing::info!("Route matched: path={}, page_id={}", path, page_id);
                match state
                    .renderer
                    .render_page(&page_id, route_params, query_params, false)
                    .await
                {
                    Ok(html) => {
                        tracing::info!("Page rendered successfully, HTML length: {}", html.len());
                        Html(html).into_response()
                    }
                    Err(e) => {
                        tracing::error!("Render error: {}", e);
                        (StatusCode::INTERNAL_SERVER_ERROR, "Render error").into_response()
                    }
                }
            }
            Ok(None) => {
                tracing::warn!("Page not found for path: {}", path);
                render_not_found_page(&state, query_params).await
            }
            Err(e) => {
                tracing::error!("Route matching error: {}", e);
                (StatusCode::INTERNAL_SERVER_ERROR, "Route error").into_response()
            }
        }
    }
    .instrument(span)
    .await
}

async fn render_not_found_page(
    state: &AppState,
    query_params: std::collections::HashMap<String, String>,
) -> Response {
    // Render the selected page directly, keeping the visitor's URL and the 404
    // status. The normal renderer supplies site navigation, footer and theme.
    let page_id = match state.settings_db.get_setting(api::NOT_FOUND_PAGE_SETTING) {
        Ok(id) => id,
        Err(error) => {
            tracing::error!(%error, "Could not load not-found page setting");
            None
        }
    };
    let html = if let Some(page_id) = page_id {
        match state
            .renderer
            .render_page(
                &page_id,
                std::collections::HashMap::new(),
                query_params,
                false,
            )
            .await
        {
            Ok(html) => Some(html),
            Err(error) => {
                tracing::warn!(%error, "Could not render not-found page; using default");
                None
            }
        }
    } else {
        None
    };
    build_not_found_response(html)
}

fn build_not_found_response(html: Option<String>) -> Response {
    let mut response = match html {
        Some(html) => (StatusCode::NOT_FOUND, Html(html)).into_response(),
        None => (StatusCode::NOT_FOUND, "Page not found").into_response(),
    };
    response.headers_mut().insert(
        header::HeaderName::from_static("x-robots-tag"),
        header::HeaderValue::from_static("noindex, nofollow"),
    );
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    response
}

fn build_extension_response(
    extension_response: crate::global_extensions::PublicRouteResponse,
    if_none_match: Option<&str>,
) -> Response {
    let not_modified = extension_response.etag.as_deref().is_some_and(|etag| {
        if_none_match.is_some_and(|value| {
            value
                .split(',')
                .map(str::trim)
                .any(|candidate| candidate == etag || candidate == "*")
        })
    });
    let mut response = Response::builder()
        .status(if not_modified {
            StatusCode::NOT_MODIFIED
        } else {
            extension_response.status
        })
        .header(header::CONTENT_TYPE, extension_response.content_type)
        .header(header::CACHE_CONTROL, extension_response.cache_control);
    if let Some(etag) = extension_response.etag.as_deref() {
        response = response.header(header::ETAG, etag);
    }
    response
        .body(axum::body::Body::from(if not_modified {
            String::new()
        } else {
            extension_response.body
        }))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

/// Parse query string into HashMap (simple implementation)
fn parse_query_string(query: &str) -> std::collections::HashMap<String, String> {
    query
        .split('&')
        .filter_map(|pair| {
            let mut parts = pair.splitn(2, '=');
            let key = parts.next()?;
            let value = parts.next().unwrap_or("");
            // Simple URL decoding for common characters
            let key = decode_uri_component(key);
            let value = decode_uri_component(value);
            if key.is_empty() {
                None
            } else {
                Some((key, value))
            }
        })
        .collect()
}

/// Simple URL decoding with fast path for clean strings
fn decode_uri_component(s: &str) -> String {
    // Fast path: if no encoding characters, return as-is (no allocation)
    if !s.bytes().any(|b| b == b'%' || b == b'+') {
        return s.to_string();
    }

    let mut result = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();

    while let Some(c) = chars.next() {
        if c == '%' {
            // Try to parse hex digits
            let hex: String = chars.by_ref().take(2).collect();
            if hex.len() == 2 {
                if let Ok(byte) = u8::from_str_radix(&hex, 16) {
                    result.push(byte as char);
                    continue;
                }
            }
            result.push('%');
            result.push_str(&hex);
        } else if c == '+' {
            result.push(' ');
        } else {
            result.push(c);
        }
    }

    result
}

#[cfg(test)]
mod postgres_palette_draft_tests;
