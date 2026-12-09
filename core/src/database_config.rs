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
mod tests {
    use super::DatabaseConfig;

    #[test]
    fn accepts_postgres_urls() {
        assert!(
            DatabaseConfig::from_url("postgres://cms:secret@db/cms".to_string()).is_ok()
        );
        assert!(
            DatabaseConfig::from_url("postgresql://cms:secret@db/cms".to_string()).is_ok()
        );
    }

    #[test]
    fn rejects_missing_or_non_postgres_urls() {
        assert!(DatabaseConfig::from_url(String::new()).is_err());
        assert!(DatabaseConfig::from_url("sqlite://cms.db".to_string()).is_err());
        assert!(DatabaseConfig::from_url("mysql://db/cms".to_string()).is_err());
    }

    #[test]
    fn safe_location_never_contains_credentials() {
        let config =
            DatabaseConfig::from_url("postgres://cms:secret@db/cms".to_string()).unwrap();
        assert_eq!(config.safe_location(), "configured by DATABASE_URL");
    }
}
