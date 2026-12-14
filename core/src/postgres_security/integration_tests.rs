use super::*;
use serde_json::json;

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL pointing to an isolated PostgreSQL database"]
async fn postgres_security_contract() {
    let url = std::env::var("CMS_TEST_POSTGRES_URL")
        .expect("CMS_TEST_POSTGRES_URL is required for this integration test");
    let database = PostgresDatabase::connect(&url).await.unwrap();
    database.migrate().await.unwrap();
    sqlx::query(
        "TRUNCATE audit_log, password_recoveries, login_attempts,
         user_invitations, sessions, users, settings RESTART IDENTITY CASCADE",
    )
    .execute(database.pool())
    .await
    .unwrap();

    assert!(database.setup_required().unwrap());
    assert!(
        database
            .create_initial_admin("admin-id", "admin@example.test", "hash-one")
            .unwrap()
    );
    assert!(
        !database
            .create_initial_admin("other-id", "other@example.test", "hash-two")
            .unwrap()
    );
    assert_eq!(database.user_count().unwrap(), 1);

    database
        .create_invited_user(
            "editor-id",
            "editor@example.test",
            "editor",
            "invite-hash",
            2_000,
        )
        .unwrap();
    let invited = database
        .accept_user_invitation("invite-hash", "editor-hash", 1_000)
        .unwrap()
        .unwrap();
    assert_eq!(invited.email, "editor@example.test");

    database
        .create_session(
            "session-id",
            "session-hash",
            "editor-id",
            "csrf",
            "test-agent",
            3_000,
        )
        .unwrap();
    assert!(
        database
            .get_session("session-hash", 1_000, 500)
            .unwrap()
            .is_some()
    );

    for attempt in 0..5 {
        let lock = database
            .record_failed_login("editor@example.test", 1_100 + attempt)
            .unwrap();
        assert_eq!(lock.is_some(), attempt == 4);
    }

    assert!(
        database
            .create_password_recovery("editor-id", "recovery-hash", 4_000, 1_200)
            .unwrap()
    );
    assert!(
        database
            .consume_password_recovery("recovery-hash", "new-hash", 1_300)
            .unwrap()
    );
    assert!(
        database
            .get_session("session-hash", 1_300, 500)
            .unwrap()
            .is_none()
    );

    database
        .append_audit_entry(
            Some("admin-id"),
            Some("admin@example.test"),
            "users.update",
            Some("user"),
            Some("editor-id"),
            "success",
            Some("127.0.0.1"),
            Some("integration-test"),
            &json!({ "status": 204 }),
        )
        .unwrap();
    let entries = database
        .list_audit_entries(Some("users.update"), Some("success"), None, None, 10)
        .unwrap();
    assert_eq!(entries.len(), 1);
    assert_eq!(entries[0].metadata, json!({ "status": 204 }));
}
