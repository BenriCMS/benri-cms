//! Authentication lifecycle contracts against the in-memory security repository.
use super::*;
use crate::{builtin_tests::Fixture, models::StoredSession, test_support::state};
use axum::extract::{Extension, Path};
use std::sync::atomic::Ordering;

fn credentials(email: &str, password: &str) -> Json<Credentials> {
    Json(Credentials {
        email: email.into(),
        password: password.into(),
        setup_token: None,
    })
}
fn account() -> StoredUser {
    StoredUser {
        id: "account".into(),
        email: "account@example.test".into(),
        password_hash: hash_password("Original-Password42").unwrap(),
        role: "admin".into(),
        disabled: false,
        created_at: 10,
    }
}
async fn body(response: Response) -> serde_json::Value {
    serde_json::from_slice(
        &axum::body::to_bytes(response.into_body(), 1024 * 1024)
            .await
            .unwrap(),
    )
    .unwrap()
}

#[tokio::test]
async fn setup_validates_credentials_and_creates_only_the_initial_administrator() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    assert_eq!(
        setup(
            State(state.clone()),
            HeaderMap::new(),
            credentials("invalid", "Valid-Password42")
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        setup(
            State(state.clone()),
            HeaderMap::new(),
            credentials("admin@example.test", "weak")
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
    assert!(db.users.lock().unwrap().is_empty());
    let response = setup(
        State(state.clone()),
        HeaderMap::new(),
        credentials(" Admin@Example.Test ", "Original-Password42"),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(response.headers().contains_key(SET_COOKIE));
    let output = body(response).await;
    assert_eq!(output["user"]["email"], "admin@example.test");
    assert_eq!(output["user"]["role"], "admin");
    let users = db.users.lock().unwrap();
    assert_eq!(users.len(), 1);
    assert!(
        Argon2::default()
            .verify_password(
                b"Original-Password42",
                &PasswordHash::new(&users[0].password_hash).unwrap()
            )
            .is_ok()
    );
    drop(users);
    assert_eq!(
        setup(
            State(state),
            HeaderMap::new(),
            credentials("second@example.test", "Another-Password42")
        )
        .await
        .status(),
        StatusCode::CONFLICT
    );
    assert_eq!(db.users.lock().unwrap().len(), 1);
    assert_eq!(db.audit.lock().unwrap()[0].action, "auth.setup_completed");
}

#[tokio::test]
async fn setup_database_failure_does_not_create_a_session_or_disclose_the_repository_error() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    db.fail.store(true, Ordering::Relaxed);
    let response = setup(
        State(state),
        HeaderMap::new(),
        credentials("admin@example.test", "Original-Password42"),
    )
    .await;
    assert_eq!(response.status(), StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(body(response).await["error"], "Could not complete setup");
    assert!(db.sessions.lock().unwrap().is_empty());
}

#[tokio::test]
async fn managed_user_invitation_round_trip_hashes_the_secret_and_requires_password_acceptance() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    for (email, role) in [("invalid", "editor"), ("member@example.test", "viewer")] {
        assert_eq!(
            create_user(
                State(state.clone()),
                Json(CreateUser {
                    email: email.into(),
                    role: role.into()
                })
            )
            .await
            .status(),
            StatusCode::BAD_REQUEST
        );
    }
    let response = create_user(
        State(state.clone()),
        Json(CreateUser {
            email: " Member@Example.Test ".into(),
            role: "editor".into(),
        }),
    )
    .await;
    assert_eq!(response.status(), StatusCode::CREATED);
    let output = body(response).await;
    assert_eq!(output["delivery"], "manual");
    assert_eq!(output["invited"], true);
    let token = output["invitation_token"].as_str().unwrap().to_string();
    assert!(
        db.recoveries
            .lock()
            .unwrap()
            .contains_key(&hash_token(&token))
    );
    assert!(!db.recoveries.lock().unwrap().contains_key(&token));
    let details = body(invitation_details(State(state.clone()), Path(token.clone())).await).await;
    assert_eq!(details["email"], "member@example.test");
    assert_eq!(
        accept_invitation(
            State(state.clone()),
            Path(token.clone()),
            HeaderMap::new(),
            Json(AcceptInvitation {
                password: "short".into()
            })
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
    let response = accept_invitation(
        State(state.clone()),
        Path(token.clone()),
        HeaderMap::new(),
        Json(AcceptInvitation {
            password: "Member-Password42".into(),
        }),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(response.headers().contains_key(SET_COOKIE));
    assert_ne!(db.users.lock().unwrap()[0].password_hash, "!invited");
    assert_eq!(
        invitation_details(State(state), Path(token)).await.status(),
        StatusCode::GONE
    );
}

#[tokio::test]
async fn reissued_invitation_returns_a_new_manual_link_and_unknown_users_are_rejected() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = state(&fixture);
    let original = body(
        create_user(
            State(state.clone()),
            Json(CreateUser {
                email: "member@example.test".into(),
                role: "editor".into(),
            }),
        )
        .await,
    )
    .await;
    let user_id = original["id"].as_str().unwrap().to_string();
    let response = resend_invitation(State(state.clone()), Path(user_id)).await;
    assert_eq!(response.status(), StatusCode::OK);
    let reissued = body(response).await;
    assert_ne!(original["invitation_token"], reissued["invitation_token"]);
    assert_eq!(reissued["delivery"], "manual");
    assert!(
        reissued["invitation_url"]
            .as_str()
            .unwrap()
            .starts_with("https://example.test/accept-invite?token=")
    );
    assert_eq!(
        resend_invitation(State(state), Path("missing".into()))
            .await
            .status(),
        StatusCode::CONFLICT
    );
}

#[tokio::test]
async fn host_recovery_requires_an_eligible_user_and_consumption_changes_password_and_revokes_sessions()
 {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    let user = account();
    assert!(
        create_host_password_recovery(db.as_ref(), state.mailer.as_ref(), "missing@example.test")
            .is_err()
    );
    db.users.lock().unwrap().push(user.clone());
    db.sessions.lock().unwrap().insert(
        hash_token("old-session"),
        StoredSession {
            user: user.clone(),
            id: "old".into(),
            csrf_token: "csrf".into(),
            expires_at: chrono::Utc::now().timestamp() + 600,
        },
    );
    let link =
        create_host_password_recovery(db.as_ref(), state.mailer.as_ref(), " Account@Example.Test ")
            .unwrap();
    let token = link.split("token=").nth(1).unwrap();
    assert!(
        db.recoveries
            .lock()
            .unwrap()
            .contains_key(&hash_token(token))
    );
    let response = complete_password_recovery(
        State(state.clone()),
        Path(token.into()),
        Json(CompletePasswordRecovery {
            password: "New-Password-2026".into(),
        }),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(db.sessions.lock().unwrap().is_empty());
    let hash = db.users.lock().unwrap()[0].password_hash.clone();
    assert!(
        Argon2::default()
            .verify_password(b"New-Password-2026", &PasswordHash::new(&hash).unwrap())
            .is_ok()
    );
    assert_eq!(
        complete_password_recovery(
            State(state),
            Path(token.into()),
            Json(CompletePasswordRecovery {
                password: "New-Password-2026".into()
            })
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
}

#[tokio::test]
async fn change_password_rejects_bad_current_credentials_then_rotates_all_sessions() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    let user = account();
    let actor = AuthUser::from(user.clone());
    db.users.lock().unwrap().push(user.clone());
    db.sessions.lock().unwrap().insert(
        hash_token("old-session"),
        StoredSession {
            user,
            id: "old".into(),
            csrf_token: "old-csrf".into(),
            expires_at: chrono::Utc::now().timestamp() + 600,
        },
    );
    assert_eq!(
        change_password(
            State(state.clone()),
            HeaderMap::new(),
            Extension(actor.clone()),
            Json(ChangePassword {
                current_password: "incorrect".into(),
                new_password: "New-Password-2026".into()
            })
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        change_password(
            State(state.clone()),
            HeaderMap::new(),
            Extension(actor.clone()),
            Json(ChangePassword {
                current_password: "Original-Password42".into(),
                new_password: "short".into()
            })
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
    let response = change_password(
        State(state),
        HeaderMap::new(),
        Extension(actor),
        Json(ChangePassword {
            current_password: "Original-Password42".into(),
            new_password: "New-Password-2026".into(),
        }),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert!(response.headers().contains_key(SET_COOKIE));
    let sessions = db.sessions.lock().unwrap();
    assert_eq!(sessions.len(), 1);
    assert!(!sessions.contains_key(&hash_token("old-session")));
}

#[tokio::test]
async fn managed_users_can_be_listed_updated_reset_and_deleted_without_exposing_password_hashes() {
    let fixture = Fixture::new(json!({})).await;
    let (state, db) = state(&fixture);
    let user = account();
    db.users.lock().unwrap().push(user.clone());
    let actor = AuthUser {
        id: "another-admin".into(),
        email: "admin@example.test".into(),
        role: "admin".into(),
    };
    let users = body(list_users(State(state.clone())).await).await;
    assert_eq!(users[0]["email"], "account@example.test");
    assert!(users[0].get("password_hash").is_none());
    assert_eq!(
        update_user_access(
            State(state.clone()),
            Path(user.id.clone()),
            Extension(actor.clone()),
            Json(UpdateUserAccess {
                role: "editor".into(),
                disabled: true
            })
        )
        .await
        .status(),
        StatusCode::NO_CONTENT
    );
    assert!(db.users.lock().unwrap()[0].disabled);
    assert_eq!(
        reset_user_password(
            State(state.clone()),
            Path(user.id.clone()),
            Json(ResetUserPassword {
                password: "New-Password-2026".into()
            })
        )
        .await
        .status(),
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        reset_user_password(
            State(state.clone()),
            Path("unknown".into()),
            Json(ResetUserPassword {
                password: "New-Password-2026".into()
            })
        )
        .await
        .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        delete_user(State(state), Path(user.id), Extension(actor))
            .await
            .status(),
        StatusCode::NO_CONTENT
    );
    assert!(db.users.lock().unwrap().is_empty());
}

#[tokio::test]
async fn disabled_mail_status_and_test_delivery_failure_are_visible_to_administrators() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = state(&fixture);
    let status = body(mail_status(State(state.clone())).await).await;
    assert_eq!(status["configured"], false);
    assert_eq!(status["transport"], "disabled");
    let actor = AuthUser {
        id: "admin".into(),
        email: "admin@example.test".into(),
        role: "admin".into(),
    };
    assert_eq!(
        send_test_email(State(state), Extension(actor))
            .await
            .status(),
        StatusCode::SERVICE_UNAVAILABLE
    );
}
