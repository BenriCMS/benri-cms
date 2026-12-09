use anyhow::Result;
use serde_json::Value;

use crate::models::{AuditEntry, StoredSession, StoredUser, UserSession};

#[allow(clippy::too_many_arguments)]
pub trait SecurityRepository: Send + Sync {
    fn user_count(&self) -> Result<u64>;
    fn setup_required(&self) -> Result<bool>;
    fn create_initial_admin(
        &self,
        id: &str,
        email: &str,
        password_hash: &str,
    ) -> Result<bool>;
    fn create_invited_user(
        &self,
        id: &str,
        email: &str,
        role: &str,
        token_hash: &str,
        expires_at: i64,
    ) -> Result<()>;
    fn replace_user_invitation(
        &self,
        user_id: &str,
        token_hash: &str,
        expires_at: i64,
    ) -> Result<bool>;
    fn accept_user_invitation(
        &self,
        token_hash: &str,
        password_hash: &str,
        now: i64,
    ) -> Result<Option<StoredUser>>;
    fn get_user_invitation_email(&self, token_hash: &str, now: i64)
    -> Result<Option<String>>;
    fn get_user_by_email(&self, email: &str) -> Result<Option<StoredUser>>;
    fn list_users(&self) -> Result<Vec<StoredUser>>;
    fn update_user_access(&self, id: &str, role: &str, disabled: bool) -> Result<bool>;
    fn update_user_password(&self, id: &str, password_hash: &str) -> Result<bool>;
    fn delete_user(&self, id: &str) -> Result<bool>;

    fn create_session(
        &self,
        id: &str,
        token: &str,
        user_id: &str,
        csrf_token: &str,
        user_agent: &str,
        expires_at: i64,
    ) -> Result<()>;
    fn list_user_sessions(&self, user_id: &str, idle_cutoff: i64)
    -> Result<Vec<UserSession>>;
    fn delete_user_session(&self, user_id: &str, session_id: &str) -> Result<bool>;
    fn delete_user_sessions(&self, user_id: &str) -> Result<()>;
    fn change_user_password(&self, user_id: &str, password_hash: &str) -> Result<bool>;
    fn get_session(
        &self,
        token: &str,
        now: i64,
        idle_cutoff: i64,
    ) -> Result<Option<StoredSession>>;
    fn delete_session(&self, token: &str) -> Result<()>;
    fn delete_expired_sessions(&self, now: i64, idle_cutoff: i64) -> Result<()>;

    fn login_locked_until(&self, email: &str, now: i64) -> Result<Option<i64>>;
    fn record_failed_login(&self, email: &str, now: i64) -> Result<Option<i64>>;
    fn clear_failed_logins(&self, email: &str) -> Result<()>;

    fn create_password_recovery(
        &self,
        user_id: &str,
        token_hash: &str,
        expires_at: i64,
        now: i64,
    ) -> Result<bool>;
    fn replace_password_recovery(
        &self,
        user_id: &str,
        token_hash: &str,
        expires_at: i64,
        now: i64,
    ) -> Result<()>;
    fn consume_password_recovery(
        &self,
        token_hash: &str,
        password_hash: &str,
        now: i64,
    ) -> Result<bool>;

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
    ) -> Result<()>;
    fn list_audit_entries(
        &self,
        action: Option<&str>,
        outcome: Option<&str>,
        actor: Option<&str>,
        before_id: Option<i64>,
        limit: u32,
    ) -> Result<Vec<AuditEntry>>;

    fn get_setting(&self, key: &str) -> Result<Option<String>>;
    fn set_setting(&self, key: &str, value: &str) -> Result<()>;
}
