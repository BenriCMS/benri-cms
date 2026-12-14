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
