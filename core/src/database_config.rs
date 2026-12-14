use anyhow::{Context, Result, bail};

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DatabaseConfig {
    pub url: String,
}

impl DatabaseConfig {
    pub fn from_env() -> Result<Self> {
        let url = std::env::var("DATABASE_URL")
            .context("DATABASE_URL is required; PostgreSQL is the only supported database")?;
        Self::from_url(url)
    }

    fn from_url(url: String) -> Result<Self> {
        if url.trim().is_empty() {
            bail!("DATABASE_URL cannot be empty");
        }
        if !(url.starts_with("postgres://") || url.starts_with("postgresql://")) {
            bail!("DATABASE_URL must use the postgres:// or postgresql:// scheme");
        }
        Ok(Self { url })
    }

    pub fn safe_location(&self) -> &'static str {
        "configured by DATABASE_URL"
    }
}

#[cfg(test)]
#[path = "database_config/tests.rs"]
mod tests;
