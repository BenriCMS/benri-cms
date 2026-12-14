use super::*;

#[test]
fn pool_environment_validation_runs_before_opening_a_connection() {
    const CASE_VARIABLE: &str = "BENRI_POSTGRES_POOL_TEST_CASE";
    if let Ok(case) = std::env::var(CASE_VARIABLE) {
        match case.as_str() {
            "defaults" => {
                assert_eq!(pool_value("CMS_DB_POOL_MIN", 2).unwrap(), 2);
                assert_eq!(pool_value("CMS_DB_POOL_MAX", 16).unwrap(), 16);
                assert_eq!(
                    pool_value("CMS_DB_ACQUIRE_TIMEOUT_SECONDS", 30).unwrap(),
                    30
                );
            }
            "positive-values" => {
                assert_eq!(pool_value("CMS_DB_POOL_MIN", 2).unwrap(), 1);
                assert_eq!(pool_value("CMS_DB_POOL_MAX", 16).unwrap(), u32::MAX);
                assert_eq!(pool_value("CMS_DB_ACQUIRE_TIMEOUT_SECONDS", 30).unwrap(), 7);
            }
            "non-unicode" => {
                assert!(
                    pool_value("CMS_DB_POOL_MIN", 2)
                        .unwrap_err()
                        .to_string()
                        .contains("Could not read CMS_DB_POOL_MIN")
                );
            }
            "zero" | "negative" | "fraction" | "whitespace" | "overflow" | "not-a-number" => {
                let error = pool_value("CMS_DB_POOL_MIN", 2).unwrap_err().to_string();
                assert!(
                    error.contains("CMS_DB_POOL_MIN must be a positive integer"),
                    "{error}"
                );
            }
            "invalid-url" | "minimum-exceeds-maximum" | "invalid-maximum" | "invalid-timeout" => {
                let runtime = tokio::runtime::Runtime::new().unwrap();
                let url = if case == "invalid-url" {
                    "postgres://localhost:not-a-port/unused"
                } else {
                    "postgres://localhost/unused"
                };
                let error = runtime
                    .block_on(PostgresDatabase::connect(url))
                    .err()
                    .expect("Invalid options must fail without a connection")
                    .to_string();
                let expected = match case.as_str() {
                    "invalid-url" => "DATABASE_URL must be a valid PostgreSQL connection URL",
                    "minimum-exceeds-maximum" => "CMS_DB_POOL_MIN cannot exceed CMS_DB_POOL_MAX",
                    "invalid-maximum" => "CMS_DB_POOL_MAX must be a positive integer",
                    _ => "CMS_DB_ACQUIRE_TIMEOUT_SECONDS must be a positive integer",
                };
                assert!(error.contains(expected), "{case}: {error}");
            }
            other => panic!("Unknown PostgreSQL pool test case: {other}"),
        }
        return;
    }
    for (case, variables) in [
        ("defaults", vec![]),
        (
            "positive-values",
            vec![
                ("CMS_DB_POOL_MIN", "1"),
                ("CMS_DB_POOL_MAX", "4294967295"),
                ("CMS_DB_ACQUIRE_TIMEOUT_SECONDS", "7"),
            ],
        ),
        ("zero", vec![("CMS_DB_POOL_MIN", "0")]),
        ("negative", vec![("CMS_DB_POOL_MIN", "-1")]),
        ("fraction", vec![("CMS_DB_POOL_MIN", "1.5")]),
        ("whitespace", vec![("CMS_DB_POOL_MIN", " 2 ")]),
        ("overflow", vec![("CMS_DB_POOL_MIN", "4294967296")]),
        ("not-a-number", vec![("CMS_DB_POOL_MIN", "many")]),
        ("invalid-url", vec![]),
        (
            "minimum-exceeds-maximum",
            vec![("CMS_DB_POOL_MIN", "4"), ("CMS_DB_POOL_MAX", "3")],
        ),
        ("invalid-maximum", vec![("CMS_DB_POOL_MAX", "0")]),
        (
            "invalid-timeout",
            vec![("CMS_DB_ACQUIRE_TIMEOUT_SECONDS", "0")],
        ),
    ] {
        let mut command = std::process::Command::new(std::env::current_exe().unwrap());
        command.args(["--exact", "postgres::connection_tests::pool_environment_validation_runs_before_opening_a_connection", "--nocapture"]);
        for name in [
            "CMS_DB_POOL_MIN",
            "CMS_DB_POOL_MAX",
            "CMS_DB_ACQUIRE_TIMEOUT_SECONDS",
        ] {
            command.env_remove(name);
        }
        command.env(CASE_VARIABLE, case);
        for (name, value) in variables {
            command.env(name, value);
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
            .args(["--exact", "postgres::connection_tests::pool_environment_validation_runs_before_opening_a_connection", "--nocapture"])
            .env(CASE_VARIABLE, "non-unicode")
            .env("CMS_DB_POOL_MIN", std::ffi::OsString::from_vec(vec![0xff, 0xfe]))
            .output().unwrap();
        assert!(
            output.status.success(),
            "non-unicode: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn closed_pool_health_and_migration_errors_keep_operational_context() {
    // Lazy construction followed by closure never opens a database connection.
    let pool = PgPoolOptions::new()
        .min_connections(0)
        .max_connections(1)
        .connect_lazy("postgres://unused:unused@localhost/unused")
        .unwrap();
    pool.close().await;
    let database = PostgresDatabase { pool };
    assert!(database.pool().is_closed());
    let health = database.health_check().await.unwrap_err();
    assert_eq!(health.to_string(), "PostgreSQL health check failed");
    assert!(format!("{health:#}").contains("closed"));
    let migration = database.migrate().await.unwrap_err();
    assert_eq!(
        migration.to_string(),
        "Could not apply PostgreSQL migrations"
    );
    assert!(format!("{migration:#}").contains("closed"));
    let clone = database.clone();
    assert!(clone.pool().is_closed());
    assert_eq!(database.block_on(async { 42 }), 42);
    let error = database.block_on(async { Err::<(), _>("operation failed") });
    assert_eq!(error, Err("operation failed"));
}
