use super::*;

#[test]
fn request_classification_keeps_the_resource_and_target_without_query_data() {
    for (method, path, action, resource, target) in [
        (Method::POST, "/api/pages", "pages.create", "pages", None),
        (
            Method::PUT,
            "/api/pages/home",
            "pages.update",
            "pages",
            Some("home"),
        ),
        (
            Method::PATCH,
            "/api/plugins/faq",
            "plugins.update",
            "plugins",
            Some("faq"),
        ),
        (
            Method::DELETE,
            "/api/auth/users/user-1",
            "users.delete",
            "users",
            Some("user-1"),
        ),
        (
            Method::GET,
            "/api/auth/sessions/",
            "sessions.access",
            "sessions",
            None,
        ),
        (Method::HEAD, "/api", "api.access", "api", None),
    ] {
        assert_eq!(
            classify(&method, path),
            (
                action.into(),
                Some(resource.into()),
                target.map(str::to_string)
            )
        );
    }
}

#[test]
fn metadata_truncation_counts_unicode_characters_and_handles_zero_length() {
    assert_eq!(truncate("ą🌙bc", 2), "ą🌙");
    assert_eq!(truncate("long", 0), "");
    assert_eq!(truncate("short", 100), "short");
}

#[test]
fn audit_filters_trim_whitespace_and_discard_empty_values() {
    assert_eq!(nonempty(None), None);
    assert_eq!(nonempty(Some(" \t\n")), None);
    assert_eq!(nonempty(Some("  auth.login  ")), Some("auth.login"));
}
