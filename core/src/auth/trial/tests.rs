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

#[tokio::test]
async fn trial_routes_and_ticket_lifecycle_are_exercised_in_isolated_processes() {
    use crate::{
        builtin_tests::Fixture,
        models::{StoredSession, StoredUser},
        test_support,
    };
    use axum::{
        body::{Body, to_bytes},
        extract::Extension,
        http::{Method, Request},
    };
    use std::sync::Arc;
    use tower::Service;
    const NAME: &str =
        "auth::trial::tests::trial_routes_and_ticket_lifecycle_are_exercised_in_isolated_processes";
    const KEY: &str = "01234567890123456789012345678901";
    let Ok(case) = std::env::var("BENRI_TRIAL_TEST_CASE") else {
        for case in [
            "disabled",
            "config-valid",
            "config-invalid",
            "tickets",
            "preview",
            "control",
        ] {
            let mut command = std::process::Command::new(std::env::current_exe().unwrap());
            command
                .args(["--exact", NAME, "--nocapture"])
                .env("BENRI_TRIAL_TEST_CASE", case)
                .env(
                    "CMS_TRIAL_MODE",
                    if case == "disabled" { "false" } else { "true" },
                );
            for variable in [
                "CMS_ENV",
                "CMS_TRUST_PROXY",
                "CMS_AUTH_SECURE_COOKIE",
                "CMS_SETUP_TOKEN",
                "CMS_PUBLIC_URL",
                "CMS_ALLOWED_ORIGINS",
                "CMS_SESSION_DAYS",
                "CMS_SESSION_IDLE_MINUTES",
                "CMS_TRIAL_HOME_URL",
                "CMS_TRIAL_SIGNUP_URL",
                "CMS_TRIAL_CLOUD_NAME",
            ] {
                command.env_remove(variable);
            }
            if case == "config-valid" {
                command
                    .env("CMS_TRIAL_HOME_URL", "https://demo.example.test")
                    .env(
                        "CMS_TRIAL_SIGNUP_URL",
                        "https://signup.example.test/waitlist",
                    )
                    .env("CMS_TRIAL_CLOUD_NAME", "Fixture Cloud");
            }
            if case == "config-invalid" {
                command.env("CMS_TRIAL_HOME_URL", "javascript:bad()").env(
                    "CMS_TRIAL_SIGNUP_URL",
                    "https://user:password@example.test/signup",
                );
            }
            if case == "control" {
                command.env("CMS_SETUP_TOKEN", KEY);
            }
            let output = command.output().unwrap();
            assert!(
                output.status.success(),
                "{case}: {}\n{}",
                String::from_utf8_lossy(&output.stdout),
                String::from_utf8_lossy(&output.stderr)
            );
        }
        return;
    };
    async fn json_body(response: Response) -> Value {
        serde_json::from_slice(&to_bytes(response.into_body(), 1024 * 1024).await.unwrap()).unwrap()
    }
    fn actor() -> Extension<AuthUser> {
        Extension(AuthUser {
            id: "admin".into(),
            email: "admin@example.test".into(),
            role: "admin".into(),
        })
    }
    fn headers() -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::COOKIE,
            HeaderValue::from_static("cms_session=fixture-session"),
        );
        headers
    }
    let saved =
        json!({"title":"Saved", "root":{"type":"container","id":"root","flex":{},"children":[]}});
    let fixture = Fixture::new(saved.clone()).await;
    let (mut state, security) = test_support::state(&fixture);
    match case.as_str() {
        "disabled" => {
            assert!(!enabled());
            assert!(ui_config().is_none());
            assert_eq!(entry().await.status(), StatusCode::NOT_FOUND);
            assert_eq!(script().await.status(), StatusCode::NOT_FOUND);
            assert_eq!(
                mint(
                    headers(),
                    actor(),
                    Json(MintInput {
                        page_id: "fixture".into()
                    })
                )
                .await
                .status(),
                StatusCode::NOT_FOUND
            );
            assert_eq!(
                redeem(
                    State(state.clone()),
                    Json(RedeemInput {
                        ticket: "missing".into()
                    })
                )
                .await
                .status(),
                StatusCode::NOT_FOUND
            );
            assert_eq!(
                preview(
                    State(state.clone()),
                    Json(PreviewInput {
                        page_id: "fixture".into(),
                        path: "/".into(),
                        layout: saved,
                        site_elements: None
                    })
                )
                .await
                .status(),
                StatusCode::NOT_FOUND
            );
            assert!(!restrict_request(
                &state,
                &Method::PUT,
                "/api/pages/fixture",
                &HeaderMap::new()
            ));
            let mut router = routes().with_state(state);
            assert_eq!(
                router
                    .call(Request::get("/trial/enter").body(Body::empty()).unwrap())
                    .await
                    .unwrap()
                    .status(),
                StatusCode::NOT_FOUND
            );
        }
        "config-valid" => {
            let config = ui_config().unwrap();
            assert_eq!(config["home_url"], "https://demo.example.test/");
            assert_eq!(config["signup_url"], "https://signup.example.test/waitlist");
            assert_eq!(config["cloud_name"], "Fixture Cloud");
            for response in [entry().await, script().await] {
                assert_eq!(response.status(), StatusCode::OK);
                assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
                assert_eq!(response.headers()[header::REFERRER_POLICY], "no-referrer");
            }
            let mut router = routes().with_state(state);
            assert_eq!(
                router
                    .call(Request::get("/trial/enter.js").body(Body::empty()).unwrap())
                    .await
                    .unwrap()
                    .headers()[header::CONTENT_TYPE],
                "text/javascript; charset=utf-8"
            );
        }
        "config-invalid" => {
            let config = ui_config().unwrap();
            assert_eq!(config["home_url"], "https://benri.com/");
            assert!(config["signup_url"].is_null());
        }
        "tickets" => {
            for id in [
                "".to_string(),
                "../escape".into(),
                "💣".into(),
                "x".repeat(129),
            ] {
                assert_eq!(
                    mint(headers(), actor(), Json(MintInput { page_id: id }))
                        .await
                        .status(),
                    StatusCode::BAD_REQUEST
                );
            }
            assert_eq!(
                mint(
                    HeaderMap::new(),
                    actor(),
                    Json(MintInput {
                        page_id: "fixture".into()
                    })
                )
                .await
                .status(),
                StatusCode::UNAUTHORIZED
            );
            let user = StoredUser {
                id: "admin".into(),
                email: "admin@example.test".into(),
                password_hash: "hash".into(),
                role: "admin".into(),
                disabled: false,
                created_at: 0,
            };
            security.users.lock().unwrap().push(user.clone());
            security.sessions.lock().unwrap().insert(
                hash_token("fixture-session"),
                StoredSession {
                    user,
                    id: "session-id".into(),
                    csrf_token: "csrf".into(),
                    expires_at: chrono::Utc::now().timestamp() + 3600,
                },
            );
            let response = mint(
                headers(),
                actor(),
                Json(MintInput {
                    page_id: "fixture".into(),
                }),
            )
            .await;
            assert_eq!(response.headers()[header::REFERRER_POLICY], "no-referrer");
            let ticket = json_body(response).await["ticket"]
                .as_str()
                .unwrap()
                .to_string();
            assert_eq!(ticket.len(), 64);
            let response = redeem(
                State(state.clone()),
                Json(RedeemInput {
                    ticket: ticket.clone(),
                }),
            )
            .await;
            assert_eq!(response.status(), StatusCode::OK);
            assert!(
                response.headers()[header::SET_COOKIE]
                    .to_str()
                    .unwrap()
                    .contains("cms_session=fixture-session")
            );
            assert_eq!(
                json_body(response).await["destination"],
                "/admin/pages/fixture"
            );
            assert_eq!(
                redeem(State(state.clone()), Json(RedeemInput { ticket }))
                    .await
                    .status(),
                StatusCode::UNAUTHORIZED
            );
            let ticket = json_body(
                mint(
                    headers(),
                    actor(),
                    Json(MintInput {
                        page_id: "fixture".into(),
                    }),
                )
                .await,
            )
            .await["ticket"]
                .as_str()
                .unwrap()
                .to_string();
            security
                .sessions
                .lock()
                .unwrap()
                .values_mut()
                .for_each(|session| session.user.disabled = true);
            assert_eq!(
                redeem(State(state.clone()), Json(RedeemInput { ticket }))
                    .await
                    .status(),
                StatusCode::UNAUTHORIZED
            );
            let ticket = json_body(
                mint(
                    headers(),
                    actor(),
                    Json(MintInput {
                        page_id: "fixture".into(),
                    }),
                )
                .await,
            )
            .await["ticket"]
                .as_str()
                .unwrap()
                .to_string();
            security.sessions.lock().unwrap().clear();
            assert_eq!(
                redeem(State(state.clone()), Json(RedeemInput { ticket }))
                    .await
                    .status(),
                StatusCode::UNAUTHORIZED
            );
            TICKETS.lock().unwrap().insert(
                hash_token("expired"),
                Ticket {
                    session: "fixture-session".into(),
                    destination: "/admin".into(),
                    expires: 0,
                },
            );
            assert_eq!(
                redeem(
                    State(state.clone()),
                    Json(RedeemInput {
                        ticket: "expired".into()
                    })
                )
                .await
                .status(),
                StatusCode::UNAUTHORIZED
            );
            for index in 0..LIMIT {
                TICKETS.lock().unwrap().insert(
                    index.to_string(),
                    Ticket {
                        session: "fixture-session".into(),
                        destination: "/admin".into(),
                        expires: chrono::Utc::now().timestamp() + 3600,
                    },
                );
            }
            assert_eq!(
                mint(
                    headers(),
                    actor(),
                    Json(MintInput {
                        page_id: "fixture".into()
                    })
                )
                .await
                .status(),
                StatusCode::TOO_MANY_REQUESTS
            );
        }
        "preview" => {
            for (path, layout, site_elements) in [
                ("relative", saved.clone(), None),
                ("/", json!({"root":null}), None),
                ("/", json!({"root":{},"browser_title":"bad\ntitle"}), None),
                ("/", saved.clone(), Some(json!([]))),
            ] {
                assert_eq!(
                    preview(
                        State(state.clone()),
                        Json(PreviewInput {
                            page_id: "fixture".into(),
                            path: path.into(),
                            layout,
                            site_elements
                        })
                    )
                    .await
                    .status(),
                    StatusCode::BAD_REQUEST
                );
            }
            let draft = json!({"title":"Unsaved", "root":{"type":"container","id":"root","flex":{},"children":[{"type":"block","id":"text","plugin":"raw-html","data":{"html":"<h1>Draft content</h1>"}}]}});
            let response = preview(
                State(state.clone()),
                Json(PreviewInput {
                    page_id: "fixture".into(),
                    path: "/draft".into(),
                    layout: draft,
                    site_elements: Some(json!({})),
                }),
            )
            .await;
            assert_eq!(response.status(), StatusCode::OK);
            assert_eq!(response.headers()[header::CACHE_CONTROL], "no-store");
            assert!(
                String::from_utf8(
                    to_bytes(response.into_body(), 1024 * 1024)
                        .await
                        .unwrap()
                        .to_vec()
                )
                .unwrap()
                .contains("Draft content")
            );
            assert_eq!(fixture.content.0, saved);
            assert_eq!(
                preview(
                    State(state),
                    Json(PreviewInput {
                        page_id: "missing".into(),
                        path: "/".into(),
                        layout: saved,
                        site_elements: None
                    })
                )
                .await
                .status(),
                StatusCode::BAD_REQUEST
            );
        }
        "control" => {
            state.http_security =
                Arc::new(crate::http_security::HttpSecurityConfig::from_env().unwrap());
            assert!(restrict_request(
                &state,
                &Method::PUT,
                "/api/pages/fixture",
                &HeaderMap::new()
            ));
            let mut headers = HeaderMap::new();
            headers.insert("x-benri-control-token", HeaderValue::from_static("wrong"));
            assert!(restrict_request(
                &state,
                &Method::PUT,
                "/api/pages/fixture",
                &headers
            ));
            headers.insert("x-benri-control-token", HeaderValue::from_static(KEY));
            assert!(!restrict_request(
                &state,
                &Method::PUT,
                "/api/pages/fixture",
                &headers
            ));
        }
        _ => panic!("Unknown trial test case"),
    }
}
