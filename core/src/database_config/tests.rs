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
