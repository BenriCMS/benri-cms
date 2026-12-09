use anyhow::{Result, bail};
use serde_json::Value;
use sqlx::Row;

use crate::{
    models::{AuditEntry, StoredSession, StoredUser, UserSession},
    postgres::PostgresDatabase,
    security_repository::SecurityRepository,
};

fn user(row: &sqlx::postgres::PgRow) -> StoredUser {
    StoredUser {
        id: row.get("id"),
        email: row.get("email"),
        password_hash: row.get("password_hash"),
        role: row.get("role"),
        disabled: row.get("disabled"),
        created_at: row.get("created_at"),
    }
}

#[allow(clippy::too_many_arguments)]
impl SecurityRepository for PostgresDatabase {
    fn user_count(&self) -> Result<u64> {
        self.block_on(async {
            let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
                .fetch_one(self.pool())
                .await?;
            Ok(count as u64)
        })
    }

    fn setup_required(&self) -> Result<bool> {
        self.block_on(async {
            let completed: Option<String> =
                sqlx::query_scalar("SELECT value FROM settings WHERE key = 'initial_setup_completed'")
                    .fetch_optional(self.pool())
                    .await?;
            let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
                .fetch_one(self.pool())
                .await?;
            Ok(completed.as_deref() != Some("1") && count == 0)
        })
    }

    fn create_initial_admin(
        &self,
        id: &str,
        email: &str,
        password_hash: &str,
    ) -> Result<bool> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            sqlx::query("SELECT pg_advisory_xact_lock(1129202601)")
                .execute(&mut *tx)
                .await?;
            let completed: Option<String> =
                sqlx::query_scalar("SELECT value FROM settings WHERE key = 'initial_setup_completed'")
                    .fetch_optional(&mut *tx)
                    .await?;
            let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
                .fetch_one(&mut *tx)
                .await?;
            if completed.as_deref() == Some("1") || count > 0 {
                tx.rollback().await?;
                return Ok(false);
            }
            let now = chrono::Utc::now().timestamp();
            sqlx::query(
                "INSERT INTO users
                 (id, email, password_hash, role, disabled, created_at, updated_at)
                 VALUES ($1, $2, $3, 'admin', FALSE, $4, $4)",
            )
            .bind(id)
            .bind(email)
            .bind(password_hash)
            .bind(now)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "INSERT INTO settings (key, value, updated_at)
                 VALUES ('initial_setup_completed', '1', $1)",
            )
            .bind(now)
            .execute(&mut *tx)
            .await?;
            tx.commit().await?;
            Ok(true)
        })
    }

    fn create_invited_user(
        &self,
        id: &str,
        email: &str,
        role: &str,
        token_hash: &str,
        expires_at: i64,
    ) -> Result<()> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let now = chrono::Utc::now().timestamp();
            sqlx::query(
                "INSERT INTO users
                 (id, email, password_hash, role, disabled, created_at, updated_at)
                 VALUES ($1, $2, '!invited', $3, FALSE, $4, $4)",
            )
            .bind(id)
            .bind(email)
            .bind(role)
            .bind(now)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "INSERT INTO user_invitations (token_hash, user_id, expires_at, created_at)
                 VALUES ($1, $2, $3, $4)",
            )
            .bind(token_hash)
            .bind(id)
            .bind(expires_at)
            .bind(now)
            .execute(&mut *tx)
            .await?;
            tx.commit().await?;
            Ok(())
        })
    }

    fn replace_user_invitation(
        &self,
        user_id: &str,
        token_hash: &str,
        expires_at: i64,
    ) -> Result<bool> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let invited: bool = sqlx::query_scalar(
                "SELECT EXISTS(
                    SELECT 1 FROM users WHERE id = $1 AND password_hash = '!invited'
                 )",
            )
            .bind(user_id)
            .fetch_one(&mut *tx)
            .await?;
            if !invited {
                tx.rollback().await?;
                return Ok(false);
            }
            sqlx::query("DELETE FROM user_invitations WHERE user_id = $1")
                .bind(user_id)
                .execute(&mut *tx)
                .await?;
            sqlx::query(
                "INSERT INTO user_invitations (token_hash, user_id, expires_at, created_at)
                 VALUES ($1, $2, $3, $4)",
            )
            .bind(token_hash)
            .bind(user_id)
            .bind(expires_at)
            .bind(chrono::Utc::now().timestamp())
            .execute(&mut *tx)
            .await?;
            tx.commit().await?;
            Ok(true)
        })
    }

    fn accept_user_invitation(
        &self,
        token_hash: &str,
        password_hash: &str,
        now: i64,
    ) -> Result<Option<StoredUser>> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let row = sqlx::query(
                "SELECT u.id, u.email, u.password_hash, u.role, u.disabled, u.created_at
                 FROM user_invitations i
                 JOIN users u ON u.id = i.user_id
                 WHERE i.token_hash = $1 AND i.expires_at > $2
                   AND u.password_hash = '!invited'
                 FOR UPDATE OF u",
            )
            .bind(token_hash)
            .bind(now)
            .fetch_optional(&mut *tx)
            .await?;
            let Some(row) = row else {
                tx.rollback().await?;
                return Ok(None);
            };
            let mut stored = user(&row);
            sqlx::query("UPDATE users SET password_hash = $2, updated_at = $3 WHERE id = $1")
                .bind(&stored.id)
                .bind(password_hash)
                .bind(now)
                .execute(&mut *tx)
                .await?;
            sqlx::query("DELETE FROM user_invitations WHERE user_id = $1")
                .bind(&stored.id)
                .execute(&mut *tx)
                .await?;
            sqlx::query("DELETE FROM login_attempts WHERE email = $1")
                .bind(&stored.email)
                .execute(&mut *tx)
                .await?;
            tx.commit().await?;
            stored.password_hash = password_hash.to_string();
            Ok(Some(stored))
        })
    }

    fn get_user_invitation_email(
        &self,
        token_hash: &str,
        now: i64,
    ) -> Result<Option<String>> {
        self.block_on(async {
            Ok(sqlx::query_scalar(
                "SELECT u.email
                 FROM user_invitations i JOIN users u ON u.id = i.user_id
                 WHERE i.token_hash = $1 AND i.expires_at > $2
                   AND u.password_hash = '!invited' AND u.disabled = FALSE",
            )
            .bind(token_hash)
            .bind(now)
            .fetch_optional(self.pool())
            .await?)
        })
    }

    fn get_user_by_email(&self, email: &str) -> Result<Option<StoredUser>> {
        self.block_on(async {
            Ok(sqlx::query(
                "SELECT id, email, password_hash, role, disabled, created_at
                 FROM users WHERE lower(email) = lower($1)",
            )
            .bind(email)
            .fetch_optional(self.pool())
            .await?
            .as_ref()
            .map(user))
        })
    }

    fn list_users(&self) -> Result<Vec<StoredUser>> {
        self.block_on(async {
            Ok(sqlx::query(
                "SELECT id, email, password_hash, role, disabled, created_at
                 FROM users ORDER BY created_at ASC",
            )
            .fetch_all(self.pool())
            .await?
            .iter()
            .map(user)
            .collect())
        })
    }

    fn update_user_access(&self, id: &str, role: &str, disabled: bool) -> Result<bool> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let current = sqlx::query(
                "SELECT role, disabled, password_hash FROM users WHERE id = $1 FOR UPDATE",
            )
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
            let Some(current) = current else {
                tx.rollback().await?;
                return Ok(false);
            };
            let current_role: String = current.get("role");
            let current_disabled: bool = current.get("disabled");
            let current_password: String = current.get("password_hash");
            if current_role == "admin"
                && !current_disabled
                && current_password != "!invited"
                && (role != "admin" || disabled)
            {
                let count: i64 = sqlx::query_scalar(
                    "SELECT COUNT(*) FROM users
                     WHERE role = 'admin' AND disabled = FALSE
                       AND password_hash != '!invited'",
                )
                .fetch_one(&mut *tx)
                .await?;
                if count <= 1 {
                    bail!("At least one active administrator is required");
                }
            }
            sqlx::query(
                "UPDATE users SET role = $2, disabled = $3, updated_at = $4 WHERE id = $1",
            )
            .bind(id)
            .bind(role)
            .bind(disabled)
            .bind(chrono::Utc::now().timestamp())
            .execute(&mut *tx)
            .await?;
            if disabled || current_role != role {
                sqlx::query("DELETE FROM sessions WHERE user_id = $1")
                    .bind(id)
                    .execute(&mut *tx)
                    .await?;
            }
            tx.commit().await?;
            Ok(true)
        })
    }

    fn update_user_password(&self, id: &str, password_hash: &str) -> Result<bool> {
        password_transaction(self, id, password_hash, false)
    }

    fn delete_user(&self, id: &str) -> Result<bool> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let current = sqlx::query(
                "SELECT role, disabled, password_hash FROM users WHERE id = $1 FOR UPDATE",
            )
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
            let Some(current) = current else {
                tx.rollback().await?;
                return Ok(false);
            };
            if current.get::<String, _>("role") == "admin"
                && !current.get::<bool, _>("disabled")
                && current.get::<String, _>("password_hash") != "!invited"
            {
                let count: i64 = sqlx::query_scalar(
                    "SELECT COUNT(*) FROM users WHERE role = 'admin'
                     AND disabled = FALSE AND password_hash != '!invited'",
                )
                .fetch_one(&mut *tx)
                .await?;
                if count <= 1 {
                    bail!("At least one active administrator is required");
                }
            }
            let changed = sqlx::query("DELETE FROM users WHERE id = $1")
                .bind(id)
                .execute(&mut *tx)
                .await?
                .rows_affected();
            tx.commit().await?;
            Ok(changed > 0)
        })
    }

    fn create_session(
        &self,
        id: &str,
        token: &str,
        user_id: &str,
        csrf_token: &str,
        user_agent: &str,
        expires_at: i64,
    ) -> Result<()> {
        self.block_on(async {
            let now = chrono::Utc::now().timestamp();
            sqlx::query(
                "INSERT INTO sessions
                 (id, token, user_id, csrf_token, user_agent, last_seen_at, expires_at, created_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $6)",
            )
            .bind(id)
            .bind(token)
            .bind(user_id)
            .bind(csrf_token)
            .bind(user_agent)
            .bind(now)
            .bind(expires_at)
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn list_user_sessions(
        &self,
        user_id: &str,
        idle_cutoff: i64,
    ) -> Result<Vec<UserSession>> {
        self.block_on(async {
            Ok(sqlx::query(
                "SELECT id, user_agent, created_at, expires_at FROM sessions
                 WHERE user_id = $1 AND expires_at > $2 AND last_seen_at > $3
                 ORDER BY created_at DESC",
            )
            .bind(user_id)
            .bind(chrono::Utc::now().timestamp())
            .bind(idle_cutoff)
            .fetch_all(self.pool())
            .await?
            .into_iter()
            .map(|row| UserSession {
                id: row.get("id"),
                user_agent: row.get("user_agent"),
                created_at: row.get("created_at"),
                expires_at: row.get("expires_at"),
            })
            .collect())
        })
    }

    fn delete_user_session(&self, user_id: &str, session_id: &str) -> Result<bool> {
        self.block_on(async {
            Ok(sqlx::query("DELETE FROM sessions WHERE user_id = $1 AND id = $2")
                .bind(user_id)
                .bind(session_id)
                .execute(self.pool())
                .await?
                .rows_affected()
                > 0)
        })
    }

    fn delete_user_sessions(&self, user_id: &str) -> Result<()> {
        self.block_on(async {
            sqlx::query("DELETE FROM sessions WHERE user_id = $1")
                .bind(user_id)
                .execute(self.pool())
                .await?;
            Ok(())
        })
    }

    fn change_user_password(&self, user_id: &str, password_hash: &str) -> Result<bool> {
        password_transaction(self, user_id, password_hash, true)
    }

    fn get_session(
        &self,
        token: &str,
        now: i64,
        idle_cutoff: i64,
    ) -> Result<Option<StoredSession>> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let row = sqlx::query(
                "SELECT u.id, u.email, u.password_hash, u.role, u.disabled, u.created_at,
                        s.id AS session_id, s.csrf_token, s.expires_at
                 FROM sessions s JOIN users u ON u.id = s.user_id
                 WHERE s.token = $1 AND s.expires_at > $2 AND s.last_seen_at > $3",
            )
            .bind(token)
            .bind(now)
            .bind(idle_cutoff)
            .fetch_optional(&mut *tx)
            .await?;
            let session = row.map(|row| StoredSession {
                user: user(&row),
                id: row.get("session_id"),
                csrf_token: row.get("csrf_token"),
                expires_at: row.get("expires_at"),
            });
            if session.is_some() {
                sqlx::query(
                    "UPDATE sessions SET last_seen_at = $2
                     WHERE token = $1 AND last_seen_at < $2 - 300",
                )
                .bind(token)
                .bind(now)
                .execute(&mut *tx)
                .await?;
            }
            tx.commit().await?;
            Ok(session)
        })
    }

    fn delete_session(&self, token: &str) -> Result<()> {
        self.block_on(async {
            sqlx::query("DELETE FROM sessions WHERE token = $1")
                .bind(token)
                .execute(self.pool())
                .await?;
            Ok(())
        })
    }

    fn delete_expired_sessions(&self, now: i64, idle_cutoff: i64) -> Result<()> {
        self.block_on(async {
            sqlx::query("DELETE FROM sessions WHERE expires_at <= $1 OR last_seen_at <= $2")
                .bind(now)
                .bind(idle_cutoff)
                .execute(self.pool())
                .await?;
            Ok(())
        })
    }

    fn login_locked_until(&self, email: &str, now: i64) -> Result<Option<i64>> {
        self.block_on(async {
            Ok(sqlx::query_scalar(
                "SELECT locked_until FROM login_attempts
                 WHERE email = $1 AND locked_until > $2",
            )
            .bind(email)
            .bind(now)
            .fetch_optional(self.pool())
            .await?)
        })
    }

    fn record_failed_login(&self, email: &str, now: i64) -> Result<Option<i64>> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let previous = sqlx::query(
                "SELECT failed_count, locked_until FROM login_attempts
                 WHERE email = $1 FOR UPDATE",
            )
            .bind(email)
            .fetch_optional(&mut *tx)
            .await?;
            let failed_count = match previous {
                Some(row)
                    if row.get::<i32, _>("failed_count") >= 5
                        && row.get::<i64, _>("locked_until") <= now =>
                {
                    1
                }
                Some(row) => row.get::<i32, _>("failed_count") + 1,
                None => 1,
            };
            let locked_until = if failed_count >= 5 { now + 15 * 60 } else { 0 };
            sqlx::query(
                "INSERT INTO login_attempts (email, failed_count, locked_until, updated_at)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT(email) DO UPDATE SET
                   failed_count = EXCLUDED.failed_count,
                   locked_until = EXCLUDED.locked_until,
                   updated_at = EXCLUDED.updated_at",
            )
            .bind(email)
            .bind(failed_count)
            .bind(locked_until)
            .bind(now)
            .execute(&mut *tx)
            .await?;
            tx.commit().await?;
            Ok((locked_until > now).then_some(locked_until))
        })
    }

    fn clear_failed_logins(&self, email: &str) -> Result<()> {
        self.block_on(async {
            sqlx::query("DELETE FROM login_attempts WHERE email = $1")
                .bind(email)
                .execute(self.pool())
                .await?;
            Ok(())
        })
    }

    fn create_password_recovery(
        &self,
        user_id: &str,
        token_hash: &str,
        expires_at: i64,
        now: i64,
    ) -> Result<bool> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let recent: Option<i64> = sqlx::query_scalar(
                "SELECT created_at FROM password_recoveries WHERE user_id = $1 FOR UPDATE",
            )
            .bind(user_id)
            .fetch_optional(&mut *tx)
            .await?;
            if recent.is_some_and(|created| created > now - 60) {
                tx.rollback().await?;
                return Ok(false);
            }
            replace_recovery(&mut tx, user_id, token_hash, expires_at, now).await?;
            tx.commit().await?;
            Ok(true)
        })
    }

    fn replace_password_recovery(
        &self,
        user_id: &str,
        token_hash: &str,
        expires_at: i64,
        now: i64,
    ) -> Result<()> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            replace_recovery(&mut tx, user_id, token_hash, expires_at, now).await?;
            tx.commit().await?;
            Ok(())
        })
    }

    fn consume_password_recovery(
        &self,
        token_hash: &str,
        password_hash: &str,
        now: i64,
    ) -> Result<bool> {
        self.block_on(async {
            let mut tx = self.pool().begin().await?;
            let row = sqlx::query(
                "SELECT u.id, u.email FROM password_recoveries r
                 JOIN users u ON u.id = r.user_id
                 WHERE r.token_hash = $1 AND r.expires_at > $2
                   AND u.disabled = FALSE AND u.password_hash != '!invited'
                 FOR UPDATE OF u",
            )
            .bind(token_hash)
            .bind(now)
            .fetch_optional(&mut *tx)
            .await?;
            let Some(row) = row else {
                tx.rollback().await?;
                return Ok(false);
            };
            let id: String = row.get("id");
            let email: String = row.get("email");
            sqlx::query("UPDATE users SET password_hash = $2, updated_at = $3 WHERE id = $1")
                .bind(&id)
                .bind(password_hash)
                .bind(now)
                .execute(&mut *tx)
                .await?;
            sqlx::query("DELETE FROM password_recoveries WHERE user_id = $1")
                .bind(&id)
                .execute(&mut *tx)
                .await?;
            sqlx::query("DELETE FROM sessions WHERE user_id = $1")
                .bind(&id)
                .execute(&mut *tx)
                .await?;
            sqlx::query("DELETE FROM login_attempts WHERE email = $1")
                .bind(email)
                .execute(&mut *tx)
                .await?;
            tx.commit().await?;
            Ok(true)
        })
    }

    fn append_audit_entry(
        &self,
        actor_id: Option<&str>,
        actor_email: Option<&str>,
        action: &str,
        target_type: Option<&str>,
        target_id: Option<&str>,
        outcome: &str,
        ip_address: Option<&str>,
        user_agent: Option<&str>,
        metadata: &Value,
    ) -> Result<()> {
        self.block_on(async {
            sqlx::query(
                "INSERT INTO audit_log
                 (actor_id, actor_email, action, target_type, target_id, outcome,
                  ip_address, user_agent, metadata, created_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
            )
            .bind(actor_id)
            .bind(actor_email)
            .bind(action)
            .bind(target_type)
            .bind(target_id)
            .bind(outcome)
            .bind(ip_address)
            .bind(user_agent)
            .bind(metadata)
            .bind(chrono::Utc::now().timestamp())
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn list_audit_entries(
        &self,
        action: Option<&str>,
        outcome: Option<&str>,
        actor: Option<&str>,
        before_id: Option<i64>,
        limit: u32,
    ) -> Result<Vec<AuditEntry>> {
        self.block_on(async {
            let actor = actor.map(|value| format!("%{}%", value.trim()));
            Ok(sqlx::query(
                "SELECT id, actor_id, actor_email, action, target_type, target_id,
                        outcome, ip_address, user_agent, metadata, created_at
                 FROM audit_log
                 WHERE ($1::text IS NULL OR action = $1)
                   AND ($2::text IS NULL OR outcome = $2)
                   AND ($3::text IS NULL OR actor_email ILIKE $3)
                   AND ($4::bigint IS NULL OR id < $4)
                 ORDER BY id DESC LIMIT $5",
            )
            .bind(action)
            .bind(outcome)
            .bind(actor)
            .bind(before_id)
            .bind(limit as i64)
            .fetch_all(self.pool())
            .await?
            .into_iter()
            .map(|row| AuditEntry {
                id: row.get("id"),
                actor_id: row.get("actor_id"),
                actor_email: row.get("actor_email"),
                action: row.get("action"),
                target_type: row.get("target_type"),
                target_id: row.get("target_id"),
                outcome: row.get("outcome"),
                ip_address: row.get("ip_address"),
                user_agent: row.get("user_agent"),
                metadata: row.get("metadata"),
                created_at: row.get("created_at"),
            })
            .collect())
        })
    }

    fn get_setting(&self, key: &str) -> Result<Option<String>> {
        self.block_on(async {
            Ok(sqlx::query_scalar("SELECT value FROM settings WHERE key = $1")
                .bind(key)
                .fetch_optional(self.pool())
                .await?)
        })
    }

    fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.block_on(async {
            sqlx::query(
                "INSERT INTO settings (key, value, updated_at) VALUES ($1,$2,$3)
                 ON CONFLICT(key) DO UPDATE SET
                   value = EXCLUDED.value, updated_at = EXCLUDED.updated_at",
            )
            .bind(key)
            .bind(value)
            .bind(chrono::Utc::now().timestamp())
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }
}

fn password_transaction(
    database: &PostgresDatabase,
    id: &str,
    password_hash: &str,
    active_only: bool,
) -> Result<bool> {
    database.block_on(async {
        let mut tx = database.pool().begin().await?;
        let sql = if active_only {
            "UPDATE users SET password_hash = $2, updated_at = $3
             WHERE id = $1 AND disabled = FALSE AND password_hash != '!invited'"
        } else {
            "UPDATE users SET password_hash = $2, updated_at = $3 WHERE id = $1"
        };
        let changed = sqlx::query(sql)
            .bind(id)
            .bind(password_hash)
            .bind(chrono::Utc::now().timestamp())
            .execute(&mut *tx)
            .await?
            .rows_affected();
        if changed > 0 {
            sqlx::query("DELETE FROM sessions WHERE user_id = $1")
                .bind(id)
                .execute(&mut *tx)
                .await?;
            sqlx::query(
                "DELETE FROM login_attempts
                 WHERE email = (SELECT email FROM users WHERE id = $1)",
            )
            .bind(id)
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await?;
        Ok(changed > 0)
    })
}

async fn replace_recovery(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    user_id: &str,
    token_hash: &str,
    expires_at: i64,
    now: i64,
) -> Result<()> {
    sqlx::query("DELETE FROM password_recoveries WHERE user_id = $1")
        .bind(user_id)
        .execute(&mut **tx)
        .await?;
    sqlx::query(
        "INSERT INTO password_recoveries
         (token_hash, user_id, expires_at, created_at) VALUES ($1,$2,$3,$4)",
    )
    .bind(token_hash)
    .bind(user_id)
    .bind(expires_at)
    .bind(now)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

#[cfg(test)]
mod integration_tests {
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
}
