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
