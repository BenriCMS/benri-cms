use anyhow::Result;

use crate::{postgres::PostgresDatabase, settings_repository::SettingsRepository};

impl SettingsRepository for PostgresDatabase {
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
