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

struct IsolatedDatabase {
    admin: PostgresDatabase,
    database: PostgresDatabase,
    schema: String,
}
impl IsolatedDatabase {
    async fn new() -> Result<Self> {
        let url = std::env::var("CMS_TEST_POSTGRES_URL")?;
        let admin = PostgresDatabase::connect(&url).await?;
        let schema = format!("security_coverage_{}", uuid::Uuid::new_v4().simple());
        sqlx::query(&format!("CREATE SCHEMA {schema}"))
            .execute(admin.pool())
            .await?;
        let mut isolated = url::Url::parse(&url)?;
        isolated
            .query_pairs_mut()
            .append_pair("options[search_path]", &schema);
        let database = PostgresDatabase::connect(isolated.as_str()).await?;
        database.migrate().await?;
        Ok(Self {
            admin,
            database,
            schema,
        })
    }
    async fn close(self) -> Result<()> {
        self.database.pool().close().await;
        sqlx::query(&format!("DROP SCHEMA {} CASCADE", self.schema))
            .execute(self.admin.pool())
            .await?;
        self.admin.pool().close().await;
        Ok(())
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL; creates and drops its own isolated schema"]
async fn postgres_security_invitation_and_administrator_lifecycle_contract() -> Result<()> {
    let fixture = IsolatedDatabase::new().await?;
    let db = &fixture.database;
    let result: Result<()> = async {
        let now = chrono::Utc::now().timestamp();
        anyhow::ensure!(db.create_initial_admin("admin", "admin@example.test", "admin-hash")?);
        db.create_invited_user(
            "member",
            "member@example.test",
            "editor",
            "old-invite",
            now + 3600,
        )?;
        anyhow::ensure!(
            db.get_user_invitation_email("old-invite", now)?.as_deref()
                == Some("member@example.test")
        );
        anyhow::ensure!(
            db.get_user_invitation_email("old-invite", now + 3600)?
                .is_none()
        );
        anyhow::ensure!(db.accept_user_invitation("missing", "hash", now)?.is_none());
        anyhow::ensure!(
            db.accept_user_invitation("old-invite", "hash", now + 3600)?
                .is_none()
        );
        anyhow::ensure!(db.replace_user_invitation("member", "new-invite", now + 7200)?);
        anyhow::ensure!(db.get_user_invitation_email("old-invite", now)?.is_none());
        let accepted = db
            .accept_user_invitation("new-invite", "member-hash", now)?
            .unwrap();
        anyhow::ensure!(accepted.password_hash == "member-hash");
        anyhow::ensure!(
            db.accept_user_invitation("new-invite", "other-hash", now)?
                .is_none()
        );
        anyhow::ensure!(!db.replace_user_invitation("member", "third-invite", now + 7200)?);
        anyhow::ensure!(!db.replace_user_invitation("missing", "missing-invite", now + 7200)?);
        anyhow::ensure!(db.get_user_by_email("MEMBER@EXAMPLE.TEST")?.unwrap().id == "member");
        anyhow::ensure!(db.get_user_by_email("missing@example.test")?.is_none());
        anyhow::ensure!(db.list_users()?.len() == 2);
        anyhow::ensure!(!db.update_user_access("missing", "admin", false)?);
        anyhow::ensure!(!db.delete_user("missing")?);
        anyhow::ensure!(db.update_user_access("admin", "editor", false).is_err());
        anyhow::ensure!(db.update_user_access("admin", "admin", true).is_err());
        anyhow::ensure!(db.delete_user("admin").is_err());
        db.create_session(
            "member-session",
            "member-token",
            "member",
            "csrf",
            "test browser",
            now + 3600,
        )?;
        anyhow::ensure!(db.list_user_sessions("member", now - 60)?.len() == 1);
        anyhow::ensure!(!db.delete_user_session("admin", "member-session")?);
        anyhow::ensure!(db.get_session("member-token", now, now - 60)?.is_some());
        anyhow::ensure!(db.delete_user_session("member", "member-session")?);
        anyhow::ensure!(!db.delete_user_session("member", "member-session")?);
        db.create_session(
            "role-session",
            "role-token",
            "member",
            "csrf",
            "test browser",
            now + 3600,
        )?;
        anyhow::ensure!(db.update_user_access("member", "admin", false)?);
        anyhow::ensure!(db.get_session("role-token", now, now - 60)?.is_none());
        anyhow::ensure!(db.update_user_access("admin", "editor", false)?);
        anyhow::ensure!(db.delete_user("admin")?);
        anyhow::ensure!(db.user_count()? == 1);
        anyhow::ensure!(db.delete_user("member").is_err());
        anyhow::ensure!(db.update_user_password("member", "replacement")?);
        anyhow::ensure!(!db.update_user_password("missing", "replacement")?);
        anyhow::ensure!(!db.change_user_password("missing", "replacement")?);
        anyhow::ensure!(
            db.get_user_by_email("member@example.test")?
                .unwrap()
                .password_hash
                == "replacement"
        );
        Ok(())
    }
    .await;
    fixture.close().await?;
    result
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL; creates and drops its own isolated schema"]
async fn postgres_security_recovery_throttle_expiry_and_revocation_contract() -> Result<()> {
    let fixture = IsolatedDatabase::new().await?;
    let db = &fixture.database;
    let result: Result<()> = async {
        let now = chrono::Utc::now().timestamp();
        anyhow::ensure!(db.create_initial_admin("admin", "admin@example.test", "admin-hash")?);
        db.create_invited_user(
            "member",
            "member@example.test",
            "editor",
            "invite",
            now + 3600,
        )?;
        anyhow::ensure!(
            db.accept_user_invitation("invite", "member-hash", now)?
                .is_some()
        );
        anyhow::ensure!(db.login_locked_until("member@example.test", now)?.is_none());
        for attempt in 0..5 {
            let locked = db.record_failed_login("member@example.test", now + attempt)?;
            anyhow::ensure!(locked.is_some() == (attempt == 4));
        }
        anyhow::ensure!(
            db.login_locked_until("member@example.test", now + 5)?
                .is_some()
        );
        anyhow::ensure!(
            db.login_locked_until("member@example.test", now + 2000)?
                .is_none()
        );
        db.clear_failed_logins("member@example.test")?;
        anyhow::ensure!(
            db.login_locked_until("member@example.test", now + 5)?
                .is_none()
        );
        db.create_session(
            "recover-session",
            "recover-token",
            "member",
            "csrf",
            "browser",
            now + 3600,
        )?;
        anyhow::ensure!(db.create_password_recovery("member", "old-recovery", now + 3600, now)?);
        anyhow::ensure!(!db.create_password_recovery(
            "member",
            "throttled",
            now + 3600,
            now + 1
        )?);
        db.replace_password_recovery("member", "new-recovery", now + 3600, now + 2)?;
        anyhow::ensure!(!db.consume_password_recovery("old-recovery", "bad", now + 3)?);
        anyhow::ensure!(db.consume_password_recovery("new-recovery", "changed", now + 3)?);
        anyhow::ensure!(!db.consume_password_recovery("new-recovery", "replayed", now + 3)?);
        anyhow::ensure!(
            db.get_session("recover-token", now + 3, now - 60)?
                .is_none()
        );
        anyhow::ensure!(
            db.get_user_by_email("member@example.test")?
                .unwrap()
                .password_hash
                == "changed"
        );
        db.replace_password_recovery("member", "expired", now + 4, now + 3)?;
        anyhow::ensure!(!db.consume_password_recovery("expired", "bad", now + 4)?);
        db.replace_password_recovery("member", "disabled", now + 3600, now + 5)?;
        anyhow::ensure!(db.update_user_access("member", "editor", true)?);
        anyhow::ensure!(!db.consume_password_recovery("disabled", "bad", now + 6)?);
        anyhow::ensure!(!db.change_user_password("member", "bad")?);
        anyhow::ensure!(db.update_user_access("member", "editor", false)?);
        anyhow::ensure!(db.consume_password_recovery("disabled", "enabled-again", now + 7)?);
        db.create_invited_user(
            "invited",
            "invited@example.test",
            "editor",
            "other-invite",
            now + 3600,
        )?;
        anyhow::ensure!(!db.change_user_password("invited", "bad")?);
        Ok(())
    }
    .await;
    fixture.close().await?;
    result
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL; creates and drops its own isolated schema"]
async fn postgres_security_session_cleanup_audit_and_settings_contract() -> Result<()> {
    let fixture = IsolatedDatabase::new().await?;
    let db = &fixture.database;
    let result: Result<()> = async {
        let now = chrono::Utc::now().timestamp();
        anyhow::ensure!(db.create_initial_admin("admin", "admin@example.test", "admin-hash")?);
        db.create_session(
            "active",
            "active-token",
            "admin",
            "csrf",
            "browser",
            now + 3600,
        )?;
        db.create_session(
            "expired",
            "expired-token",
            "admin",
            "csrf",
            "browser",
            now - 1,
        )?;
        db.create_session("idle", "idle-token", "admin", "csrf", "browser", now + 3600)?;
        sqlx::query("UPDATE sessions SET last_seen_at=$1 WHERE id IN ('active','idle')")
            .bind(now - 600)
            .execute(db.pool())
            .await?;
        anyhow::ensure!(db.get_session("active-token", now, now - 3600)?.is_some());
        let touched: i64 =
            sqlx::query_scalar("SELECT last_seen_at FROM sessions WHERE id='active'")
                .fetch_one(db.pool())
                .await?;
        anyhow::ensure!(touched == now);
        anyhow::ensure!(db.get_session("expired-token", now, now - 3600)?.is_none());
        anyhow::ensure!(db.get_session("idle-token", now, now - 60)?.is_none());
        db.delete_expired_sessions(now, now - 60)?;
        let sessions = db.list_user_sessions("admin", now - 60)?;
        anyhow::ensure!(sessions.len() == 1 && sessions[0].id == "active");
        db.delete_session("active-token")?;
        anyhow::ensure!(db.list_user_sessions("admin", now - 60)?.is_empty());
        db.create_session(
            "logout-all",
            "logout-token",
            "admin",
            "csrf",
            "browser",
            now + 3600,
        )?;
        db.delete_user_sessions("admin")?;
        anyhow::ensure!(db.get_session("logout-token", now, now - 60)?.is_none());
        for (action, outcome) in [
            ("users.update", "success"),
            ("users.update", "failure"),
            ("auth.login", "success"),
        ] {
            db.append_audit_entry(
                Some("admin"),
                Some("Admin@Example.test"),
                action,
                Some("user"),
                Some("admin"),
                outcome,
                Some("127.0.0.1"),
                Some("fixture browser"),
                &json!({"fixture":true}),
            )?;
        }
        let entries = db.list_audit_entries(None, None, None, None, 2)?;
        anyhow::ensure!(entries.len() == 2 && entries[0].id > entries[1].id);
        anyhow::ensure!(entries[0].metadata == json!({"fixture":true}));
        let older = db.list_audit_entries(None, None, None, Some(entries[1].id), 10)?;
        anyhow::ensure!(older.len() == 1);
        anyhow::ensure!(
            db.list_audit_entries(
                Some("users.update"),
                Some("success"),
                Some("ADMIN"),
                None,
                10
            )?
            .len()
                == 1
        );
        anyhow::ensure!(
            db.list_audit_entries(None, None, Some("absent"), None, 10)?
                .is_empty()
        );
        SecurityRepository::set_setting(db, "security.fixture", "first")?;
        SecurityRepository::set_setting(db, "security.fixture", "second")?;
        anyhow::ensure!(
            SecurityRepository::get_setting(db, "security.fixture")?.as_deref() == Some("second")
        );
        anyhow::ensure!(SecurityRepository::get_setting(db, "missing")?.is_none());
        Ok(())
    }
    .await;
    fixture.close().await?;
    result
}
