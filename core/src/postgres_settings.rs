use anyhow::Result;
use serde_json::Value;

use crate::{
    postgres::PostgresDatabase,
    settings_repository::{InvalidConsentPalette, SettingsRepository},
};

impl SettingsRepository for PostgresDatabase {
    fn apply_site_palette(&self, colors: &Value, overrides: Option<&Value>) -> Result<()> {
        self.block_on(async {
            let mut transaction = self.pool().begin().await?;
            // Serialize complete palette applications, including an installation
            // which has not saved its first palette setting yet.
            sqlx::query("SELECT pg_advisory_xact_lock($1, $2)")
                .bind(crate::settings_repository::PALETTE_LOCK_KEY1)
                .bind(crate::settings_repository::PALETTE_LOCK_KEY2)
                .execute(&mut *transaction)
                .await?;
            let now = chrono::Utc::now().timestamp();
            let pages: Vec<(String, Value)> =
                sqlx::query_as("SELECT id, layout FROM pages ORDER BY id FOR UPDATE")
                    .fetch_all(&mut *transaction)
                    .await?;
            for (id, mut layout) in pages {
                let original = layout.clone();
                crate::site_palette::apply_layout(&mut layout, colors);
                if layout != original {
                    sqlx::query("UPDATE pages SET layout = $2, updated_at = $3 WHERE id = $1")
                        .bind(id)
                        .bind(layout)
                        .bind(now)
                        .execute(&mut *transaction)
                        .await?;
                }
            }
            let keys = [
                "site_navigation",
                crate::api::SITE_FOOTER_SETTING,
                crate::api::COOKIE_CONSENT_SETTING,
            ];
            let settings: Vec<(String, String)> = sqlx::query_as(
                "SELECT key, value FROM settings WHERE key = ANY($1) ORDER BY key FOR UPDATE",
            )
            .bind(&keys[..])
            .fetch_all(&mut *transaction)
            .await?;
            for (key, raw) in settings {
                let mut data: Value = serde_json::from_str(&raw)?;
                let original = data.clone();
                let plugin = match key.as_str() {
                    "site_navigation" => "nav-bar",
                    crate::api::SITE_FOOTER_SETTING => "footer",
                    _ => "cookie-consent",
                };
                crate::site_palette::apply_component(&mut data, colors, plugin);
                if plugin == "cookie-consent" {
                    // Reject stale consent-editor saves after a color update,
                    // without changing consent_version or visitor preferences.
                    if data != original {
                        let revision = data.get("revision").and_then(Value::as_u64).unwrap_or(0);
                        data["revision"] = Value::from(revision.saturating_add(1));
                    }
                    if !crate::api::valid_cookie_consent_settings(&data) {
                        return Err(InvalidConsentPalette.into());
                    }
                }
                if data != original {
                    sqlx::query("UPDATE settings SET value = $2, updated_at = $3 WHERE key = $1")
                        .bind(key)
                        .bind(serde_json::to_string(&data)?)
                        .bind(now)
                        .execute(&mut *transaction)
                        .await?;
                }
            }
            if let Some(overrides) = overrides {
                sqlx::query(
                    "INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
                     ON CONFLICT (key) DO UPDATE
                     SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at",
                )
                .bind(crate::api::THEME_COLOR_OVERRIDES_SETTING)
                .bind(serde_json::to_string(overrides)?)
                .bind(now)
                .execute(&mut *transaction)
                .await?;
            } else {
                sqlx::query("DELETE FROM settings WHERE key = $1")
                    .bind(crate::api::THEME_COLOR_OVERRIDES_SETTING)
                    .execute(&mut *transaction)
                    .await?;
            }
            let revision: Option<String> =
                sqlx::query_scalar("SELECT value FROM settings WHERE key = $1 FOR UPDATE")
                    .bind(crate::settings_repository::PALETTE_REVISION_SETTING)
                    .fetch_optional(&mut *transaction)
                    .await?;
            let revision = revision
                .map(|value| value.parse::<u64>())
                .transpose()?
                .unwrap_or(0)
                .checked_add(1)
                .ok_or_else(|| anyhow::anyhow!("Site palette revision is exhausted"))?;
            sqlx::query(
                "INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
                 ON CONFLICT (key) DO UPDATE
                 SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at",
            )
            .bind(crate::settings_repository::PALETTE_REVISION_SETTING)
            .bind(revision.to_string())
            .bind(now)
            .execute(&mut *transaction)
            .await?;
            transaction.commit().await?;
            Ok(())
        })
    }

    fn save_site_elements(
        &self,
        elements: &[(String, String)],
        only_if_missing: bool,
        revision: u64,
    ) -> Result<()> {
        self.block_on(async {
            let mut transaction = self.pool().begin().await?;
            crate::postgres::check_palette_revision(&mut transaction, (!only_if_missing).then_some(revision)).await?;
            let now = chrono::Utc::now().timestamp();
            for (key, value) in elements {
                let update = if only_if_missing {
                    "INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING"
                } else {
                    "INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at"
                };
                sqlx::query(update).bind(key).bind(value).bind(now).execute(&mut *transaction).await?;
            }
            transaction.commit().await?;
            Ok(())
        })
    }
    fn get_setting(&self, key: &str) -> Result<Option<String>> {
        self.block_on(async {
            sqlx::query_scalar("SELECT value FROM settings WHERE key = $1")
                .bind(key)
                .fetch_optional(self.pool())
                .await
                .map_err(Into::into)
        })
    }

    fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        let now = chrono::Utc::now().timestamp();
        self.block_on(async {
            sqlx::query(
                "INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
                 ON CONFLICT (key) DO UPDATE
                 SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at",
            )
            .bind(key)
            .bind(value)
            .bind(now)
            .execute(self.pool())
            .await?;
            Ok(())
        })
    }

    fn compare_and_set_setting(
        &self,
        key: &str,
        expected_value: Option<&str>,
        value: &str,
    ) -> Result<bool> {
        let now = chrono::Utc::now().timestamp();
        self.block_on(async {
            let result = match expected_value {
                Some(expected_value) => {
                    sqlx::query(
                        "UPDATE settings
                         SET value = $3, updated_at = $4
                         WHERE key = $1 AND value = $2",
                    )
                    .bind(key)
                    .bind(expected_value)
                    .bind(value)
                    .bind(now)
                    .execute(self.pool())
                    .await?
                }
                None => {
                    sqlx::query(
                        "INSERT INTO settings (key, value, updated_at)
                         VALUES ($1, $2, $3)
                         ON CONFLICT (key) DO NOTHING",
                    )
                    .bind(key)
                    .bind(value)
                    .bind(now)
                    .execute(self.pool())
                    .await?
                }
            };
            Ok(result.rows_affected() == 1)
        })
    }

    fn delete_setting(&self, key: &str) -> Result<()> {
        self.block_on(async {
            sqlx::query("DELETE FROM settings WHERE key = $1")
                .bind(key)
                .execute(self.pool())
                .await?;
            Ok(())
        })
    }

    fn list_settings(&self) -> Result<Vec<(String, String)>> {
        self.block_on(async {
            sqlx::query_as("SELECT key, value FROM settings ORDER BY key")
                .fetch_all(self.pool())
                .await
                .map_err(Into::into)
        })
    }
}

#[cfg(test)]
#[path = "postgres_settings/integration_tests.rs"]
mod integration_tests;
