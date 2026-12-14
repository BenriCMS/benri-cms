use anyhow::{Context, Result};
use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use std::str::FromStr;
use std::future::Future;

static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!("migrations/postgres");

#[derive(Clone)]
pub struct PostgresDatabase {
    pool: PgPool,
}

impl PostgresDatabase {
    pub async fn connect(database_url: &str) -> Result<Self> {
        let options = PgConnectOptions::from_str(database_url)
            .context("DATABASE_URL must be a valid PostgreSQL connection URL")?;
        let min_connections = pool_value("CMS_DB_POOL_MIN", 2)?;
        let max_connections = pool_value("CMS_DB_POOL_MAX", 16)?;
        if min_connections > max_connections {
            anyhow::bail!("CMS_DB_POOL_MIN cannot exceed CMS_DB_POOL_MAX");
        }
        let acquire_timeout = pool_value("CMS_DB_ACQUIRE_TIMEOUT_SECONDS", 30)?;
        let pool = PgPoolOptions::new()
            .min_connections(min_connections)
            .max_connections(max_connections)
            .acquire_timeout(std::time::Duration::from_secs(acquire_timeout.into()))
            .connect_with(options)
            .await
            .context("Could not connect to PostgreSQL")?;
        Ok(Self { pool })
    }

    pub async fn migrate(&self) -> Result<()> {
        MIGRATOR
            .run(&self.pool)
            .await
            .context("Could not apply PostgreSQL migrations")
    }

    pub async fn health_check(&self) -> Result<()> {
        sqlx::query("SELECT 1")
            .execute(&self.pool)
            .await
            .context("PostgreSQL health check failed")?;
        Ok(())
    }

    pub(crate) fn block_on<F: Future>(&self, future: F) -> F::Output {
        tokio::task::block_in_place(|| tokio::runtime::Handle::current().block_on(future))
    }

    pub(crate) fn pool(&self) -> &PgPool {
        &self.pool
    }
}

fn pool_value(name: &str, default: u32) -> Result<u32> {
    match std::env::var(name) {
        Ok(value) => {
            let parsed = value
                .parse::<u32>()
                .with_context(|| format!("{name} must be a positive integer"))?;
            if parsed == 0 {
                anyhow::bail!("{name} must be a positive integer");
            }
            Ok(parsed)
        }
        Err(std::env::VarError::NotPresent) => Ok(default),
        Err(error) => Err(error).with_context(|| format!("Could not read {name}")),
    }
}

#[cfg(test)]
#[path = "postgres/connection_tests.rs"]
mod connection_tests;
