//! In-process test repositories; no sockets, live database, or external mail delivery.
use crate::{
    AppState,
    builtin_tests::{Fixture, NoPluginDatabase},
    models::{AuditEntry, StoredSession, StoredUser, UserSession},
    security_repository::SecurityRepository,
};
use anyhow::{Result, bail};
use serde_json::Value;
use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

#[derive(Default)]
pub(crate) struct TestSecurity {
    pub users: Mutex<Vec<StoredUser>>,
    pub sessions: Mutex<HashMap<String, StoredSession>>,
    pub audit: Mutex<Vec<AuditEntry>>,
    pub fail: AtomicBool,
    pub locked_until: Mutex<Option<i64>>,
    pub recoveries: Mutex<HashMap<String, String>>,
    pub settings: Mutex<HashMap<String, String>>,
}
impl TestSecurity {
    fn check(&self) -> Result<()> {
        if self.fail.load(Ordering::Relaxed) {
            bail!("Test repository unavailable");
        }
        Ok(())
    }
}
impl SecurityRepository for TestSecurity {
    fn user_count(&self) -> Result<u64> {
        self.check()?;
        Ok(self.users.lock().unwrap().len() as u64)
    }
    fn setup_required(&self) -> Result<bool> {
        Ok(self.user_count()? == 0)
    }
    fn create_initial_admin(&self, id: &str, email: &str, password_hash: &str) -> Result<bool> {
        self.check()?;
        let mut users = self.users.lock().unwrap();
        if !users.is_empty() {
            return Ok(false);
        }
        users.push(StoredUser {
            id: id.into(),
            email: email.into(),
            password_hash: password_hash.into(),
            role: "admin".into(),
            disabled: false,
            created_at: 0,
        });
        Ok(true)
    }
    fn create_invited_user(
        &self,
        id: &str,
        email: &str,
        role: &str,
        token_hash: &str,
        _expires_at: i64,
    ) -> Result<()> {
        self.check()?;
        self.users.lock().unwrap().push(StoredUser {
            id: id.into(),
            email: email.into(),
            password_hash: "!invited".into(),
            role: role.into(),
            disabled: false,
            created_at: 0,
        });
        self.recoveries
            .lock()
            .unwrap()
            .insert(token_hash.into(), id.into());
        Ok(())
    }
    fn replace_user_invitation(
        &self,
        user_id: &str,
        token_hash: &str,
        _expires_at: i64,
    ) -> Result<bool> {
        self.check()?;
        let found = self.users.lock().unwrap().iter().any(|u| u.id == user_id);
        if found {
            self.recoveries
                .lock()
                .unwrap()
                .insert(token_hash.into(), user_id.into());
        }
        Ok(found)
    }
    fn accept_user_invitation(
        &self,
        token_hash: &str,
        password_hash: &str,
        _now: i64,
    ) -> Result<Option<StoredUser>> {
        self.check()?;
        let Some(id) = self.recoveries.lock().unwrap().remove(token_hash) else {
            return Ok(None);
        };
        self.update_user_password(&id, password_hash)?;
        Ok(self
            .users
            .lock()
            .unwrap()
            .iter()
            .find(|u| u.id == id)
            .cloned())
    }
    fn get_user_invitation_email(&self, token_hash: &str, _now: i64) -> Result<Option<String>> {
        self.check()?;
        let recovery = self.recoveries.lock().unwrap();
        Ok(recovery.get(token_hash).and_then(|id| {
            self.users
                .lock()
                .unwrap()
                .iter()
                .find(|u| &u.id == id)
                .map(|u| u.email.clone())
        }))
    }
    fn get_user_by_email(&self, email: &str) -> Result<Option<StoredUser>> {
        self.check()?;
        Ok(self
            .users
            .lock()
            .unwrap()
            .iter()
            .find(|u| u.email == email)
            .cloned())
    }
    fn list_users(&self) -> Result<Vec<StoredUser>> {
        self.check()?;
        Ok(self.users.lock().unwrap().clone())
    }
    fn update_user_access(&self, id: &str, role: &str, disabled: bool) -> Result<bool> {
        self.check()?;
        let mut users = self.users.lock().unwrap();
        let Some(user) = users.iter_mut().find(|u| u.id == id) else {
            return Ok(false);
        };
        user.role = role.into();
        user.disabled = disabled;
        Ok(true)
    }
    fn update_user_password(&self, id: &str, hash: &str) -> Result<bool> {
        self.check()?;
        let mut users = self.users.lock().unwrap();
        let Some(user) = users.iter_mut().find(|u| u.id == id) else {
            return Ok(false);
        };
        user.password_hash = hash.into();
        Ok(true)
    }
    fn delete_user(&self, id: &str) -> Result<bool> {
        self.check()?;
        let mut users = self.users.lock().unwrap();
        let count = users.len();
        users.retain(|u| u.id != id);
        Ok(count != users.len())
    }
    fn create_session(
        &self,
        id: &str,
        token: &str,
        user_id: &str,
        csrf_token: &str,
        _user_agent: &str,
        expires_at: i64,
    ) -> Result<()> {
        self.check()?;
        let user = self
            .users
            .lock()
            .unwrap()
            .iter()
            .find(|u| u.id == user_id)
            .cloned()
            .expect("Session user exists");
        self.sessions.lock().unwrap().insert(
            token.into(),
            StoredSession {
                user,
                id: id.into(),
                csrf_token: csrf_token.into(),
                expires_at,
            },
        );
        Ok(())
    }
    fn list_user_sessions(&self, user_id: &str, _idle_cutoff: i64) -> Result<Vec<UserSession>> {
        self.check()?;
        Ok(self
            .sessions
            .lock()
            .unwrap()
            .values()
            .filter(|s| s.user.id == user_id)
            .map(|s| UserSession {
                id: s.id.clone(),
                user_agent: "Test browser".into(),
                created_at: 0,
                expires_at: s.expires_at,
            })
            .collect())
    }
    fn delete_user_session(&self, user_id: &str, session_id: &str) -> Result<bool> {
        self.check()?;
        let mut sessions = self.sessions.lock().unwrap();
        let count = sessions.len();
        sessions.retain(|_, s| s.user.id != user_id || s.id != session_id);
        Ok(count != sessions.len())
    }
    fn delete_user_sessions(&self, user_id: &str) -> Result<()> {
        self.check()?;
        self.sessions
            .lock()
            .unwrap()
            .retain(|_, s| s.user.id != user_id);
        Ok(())
    }
    fn change_user_password(&self, user_id: &str, password_hash: &str) -> Result<bool> {
        let changed = self.update_user_password(user_id, password_hash)?;
        self.delete_user_sessions(user_id)?;
        Ok(changed)
    }
    fn get_session(
        &self,
        token: &str,
        now: i64,
        _idle_cutoff: i64,
    ) -> Result<Option<StoredSession>> {
        self.check()?;
        Ok(self
            .sessions
            .lock()
            .unwrap()
            .get(token)
            .filter(|s| s.expires_at > now)
            .cloned())
    }
    fn delete_session(&self, token: &str) -> Result<()> {
        self.check()?;
        self.sessions.lock().unwrap().remove(token);
        Ok(())
    }
    fn delete_expired_sessions(&self, now: i64, _idle_cutoff: i64) -> Result<()> {
        self.check()?;
        self.sessions
            .lock()
            .unwrap()
            .retain(|_, s| s.expires_at > now);
        Ok(())
    }
    fn login_locked_until(&self, _email: &str, _now: i64) -> Result<Option<i64>> {
        self.check()?;
        Ok(*self.locked_until.lock().unwrap())
    }
    fn record_failed_login(&self, _email: &str, _now: i64) -> Result<Option<i64>> {
        self.check()?;
        Ok(*self.locked_until.lock().unwrap())
    }
    fn clear_failed_logins(&self, _email: &str) -> Result<()> {
        self.check()?;
        *self.locked_until.lock().unwrap() = None;
        Ok(())
    }
    fn create_password_recovery(
        &self,
        user_id: &str,
        token_hash: &str,
        _expires_at: i64,
        _now: i64,
    ) -> Result<bool> {
        self.check()?;
        self.recoveries
            .lock()
            .unwrap()
            .insert(token_hash.into(), user_id.into());
        Ok(true)
    }
    fn replace_password_recovery(
        &self,
        user_id: &str,
        token_hash: &str,
        expires_at: i64,
        now: i64,
    ) -> Result<()> {
        self.create_password_recovery(user_id, token_hash, expires_at, now)?;
        Ok(())
    }
    fn consume_password_recovery(
        &self,
        token_hash: &str,
        password_hash: &str,
        _now: i64,
    ) -> Result<bool> {
        self.check()?;
        let Some(id) = self.recoveries.lock().unwrap().remove(token_hash) else {
            return Ok(false);
        };
        self.change_user_password(&id, password_hash)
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
        self.check()?;
        let mut audit = self.audit.lock().unwrap();
        let id = audit.len() as i64 + 1;
        audit.push(AuditEntry {
            id,
            actor_id: actor_id.map(str::to_string),
            actor_email: actor_email.map(str::to_string),
            action: action.into(),
            target_type: target_type.map(str::to_string),
            target_id: target_id.map(str::to_string),
            outcome: outcome.into(),
            ip_address: ip_address.map(str::to_string),
            user_agent: user_agent.map(str::to_string),
            metadata: metadata.clone(),
            created_at: 0,
        });
        Ok(())
    }
    fn list_audit_entries(
        &self,
        action: Option<&str>,
        outcome: Option<&str>,
        actor: Option<&str>,
        before_id: Option<i64>,
        limit: u32,
    ) -> Result<Vec<AuditEntry>> {
        self.check()?;
        Ok(self
            .audit
            .lock()
            .unwrap()
            .iter()
            .rev()
            .filter(|entry| {
                action.is_none_or(|v| entry.action == v)
                    && outcome.is_none_or(|v| entry.outcome == v)
                    && actor.is_none_or(|v| entry.actor_email.as_deref() == Some(v))
                    && before_id.is_none_or(|v| entry.id < v)
            })
            .take(limit as usize)
            .cloned()
            .collect())
    }
    fn get_setting(&self, key: &str) -> Result<Option<String>> {
        self.check()?;
        Ok(self.settings.lock().unwrap().get(key).cloned())
    }
    fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.check()?;
        self.settings
            .lock()
            .unwrap()
            .insert(key.into(), value.into());
        Ok(())
    }
}

pub(crate) fn state(fixture: &Fixture) -> (AppState, Arc<TestSecurity>) {
    let security = Arc::new(TestSecurity::default());
    let plugin_db = Arc::new(NoPluginDatabase);
    let extensions = Arc::new(crate::global_extensions::GlobalExtensionRegistry::new(
        fixture.settings.clone(),
        fixture.plugins.clone(),
        Vec::new(),
    ));
    let renderer = crate::renderer::Renderer::new(
        fixture.content.clone(),
        plugin_db.clone(),
        fixture.settings.clone(),
        fixture.plugins.clone(),
        fixture.themes.clone(),
        extensions.clone(),
    );
    let state = AppState {
        security_db: security.clone(),
        content_db: fixture.content.clone(),
        plugin_db,
        settings_db: fixture.settings.clone(),
        plugin_registry: fixture.plugins.clone(),
        theme_registry: fixture.themes.clone(),
        renderer: Arc::new(renderer),
        global_extensions: extensions,
        route_matcher: Arc::new(crate::routing::RouteMatcher::new(fixture.content.clone())),
        uploads_dir: Arc::new(fixture.directory.join("uploads")),
        http_security: Arc::new(crate::http_security::test_config()),
        mailer: Arc::new(crate::mailer::test_mailer()),
    };
    (state, security)
}
