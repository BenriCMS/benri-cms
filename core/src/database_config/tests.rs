use super::DatabaseConfig;

#[test]
fn accepts_postgres_urls() {
    assert!(DatabaseConfig::from_url("postgres://cms:secret@db/cms".to_string()).is_ok());
    assert!(DatabaseConfig::from_url("postgresql://cms:secret@db/cms".to_string()).is_ok());
}

#[test]
fn rejects_missing_or_non_postgres_urls() {
    assert!(DatabaseConfig::from_url(String::new()).is_err());
    assert!(DatabaseConfig::from_url("sqlite://cms.db".to_string()).is_err());
    assert!(DatabaseConfig::from_url("mysql://db/cms".to_string()).is_err());
}

#[test]
fn safe_location_never_contains_credentials() {
    let config = DatabaseConfig::from_url("postgres://cms:secret@db/cms".to_string()).unwrap();
    assert_eq!(config.safe_location(), "configured by DATABASE_URL");
}

#[test]
fn environment_configuration_is_read_in_isolated_processes() {
    const CASE_VARIABLE: &str = "BENRI_DATABASE_CONFIG_TEST_CASE";
    if let Ok(case) = std::env::var(CASE_VARIABLE) {
        match case.as_str() {
            "missing" | "non-unicode" => {
                let error = DatabaseConfig::from_env().unwrap_err().to_string();
                assert!(error.contains("DATABASE_URL is required"));
                assert!(!error.contains("secret"));
            }
            "empty" | "whitespace" => {
                assert_eq!(
                    DatabaseConfig::from_env().unwrap_err().to_string(),
                    "DATABASE_URL cannot be empty"
                );
            }
            "wrong-scheme" => {
                assert!(
                    DatabaseConfig::from_env()
                        .unwrap_err()
                        .to_string()
                        .contains("must use the postgres:// or postgresql:// scheme")
                );
            }
            "postgres" | "postgresql" => {
                let expected = std::env::var("DATABASE_URL").unwrap();
                let config = DatabaseConfig::from_env().unwrap();
                assert_eq!(config.url, expected);
                assert_eq!(config.safe_location(), "configured by DATABASE_URL");
                assert!(!config.safe_location().contains("secret"));
            }
            other => panic!("Unknown database configuration test case: {other}"),
        }
        return;
    }

    for (case, url) in [
        ("missing", None),
        ("empty", Some("")),
        ("whitespace", Some(" \t\r\n ")),
        (
            "wrong-scheme",
            Some("https://user:secret@example.test/database"),
        ),
        (
            "postgres",
            Some("postgres://user:secret@db.example.test/database?sslmode=require"),
        ),
        (
            "postgresql",
            Some("postgresql://user:secret@db.example.test/database"),
        ),
    ] {
        let mut command = std::process::Command::new(std::env::current_exe().unwrap());
        command.args([
            "--exact",
            "database_config::tests::environment_configuration_is_read_in_isolated_processes",
            "--nocapture",
        ]);
        command.env_remove("DATABASE_URL").env(CASE_VARIABLE, case);
        if let Some(url) = url {
            command.env("DATABASE_URL", url);
        }
        let output = command.output().unwrap();
        assert!(
            output.status.success(),
            "{case}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
    #[cfg(unix)]
    {
        use std::os::unix::ffi::OsStringExt;
        let output = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "database_config::tests::environment_configuration_is_read_in_isolated_processes",
                "--nocapture",
            ])
            .env(CASE_VARIABLE, "non-unicode")
            .env(
                "DATABASE_URL",
                std::ffi::OsString::from_vec(vec![0xff, 0xfe]),
            )
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "non-unicode: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
}
