use super::*;
use anyhow::Context;
use std::time::Duration;
use tokio::process::Command;

fn child(case: &str, directory: &std::path::Path) -> Command {
    let mut command = Command::new(std::env::current_exe().unwrap());
    command
        .kill_on_drop(true)
        .stderr(std::process::Stdio::inherit())
        .env_clear()
        .current_dir(directory)
        .args([
            "--exact",
            "startup_tests::startup_environment_contract",
            "--nocapture",
        ])
        .env("BENRI_STARTUP_CASE", case)
        // Exercise the same scheduling constraints as a small CI runner.
        .env("TOKIO_WORKER_THREADS", "1");
    if let Some(profile) = std::env::var_os("LLVM_PROFILE_FILE") {
        command.env("LLVM_PROFILE_FILE", profile);
    }
    command
}

async fn child_output(command: &mut Command, timeout: Duration) -> Result<std::process::Output> {
    let case = command
        .as_std()
        .get_envs()
        .find(|(key, _)| *key == "BENRI_STARTUP_CASE")
        .and_then(|(_, value)| value)
        .unwrap()
        .to_string_lossy()
        .into_owned();
    tokio::time::timeout(timeout, command.output())
        .await
        .with_context(|| format!("Startup subprocess '{case}' did not exit within {timeout:?}"))?
        .with_context(|| format!("Could not run startup subprocess '{case}'"))
}

async fn succeeds(command: &mut Command) {
    let output = child_output(command, Duration::from_secs(120))
        .await
        .unwrap();
    assert!(
        output.status.success(),
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn startup_environment_contract() {
    if let Ok(case) = std::env::var("BENRI_STARTUP_CASE") {
        match case.as_str() {
            "slow-child" => tokio::time::sleep(Duration::from_secs(60)).await,
            "commands" => {
                for (args, expected) in [
                    (vec!["unknown"], "Unknown command"),
                    (vec!["postgres-migrate", "extra"], "Usage:"),
                    (vec!["recovery-link"], "Usage:"),
                    (vec!["recovery-link", "email", "extra"], "Usage:"),
                    (vec!["postgres-migrate"], "DATABASE_URL"),
                    (
                        vec!["recovery-link", "fixture@example.test"],
                        "DATABASE_URL",
                    ),
                    (vec!["init-starter-site"], "Usage:"),
                    (vec!["serve-docs"], "Usage:"),
                    (vec![], "DATABASE_URL"),
                ] {
                    let error = run(args.into_iter().map(String::from).collect())
                        .await
                        .unwrap_err();
                    assert!(format!("{error:#}").contains(expected), "{error:#}");
                }
            }
            "paths" => {
                let expected = std::env::var("EXPECTED_UPLOADS").unwrap();
                let uploads = resolve_uploads_dir().unwrap();
                assert_eq!(uploads, PathBuf::from(expected));
                assert!(uploads.is_dir());
                let expected = std::env::var("EXPECTED_ADMIN").unwrap();
                assert_eq!(resolve_admin_dir(false).unwrap(), PathBuf::from(&expected));
                assert!(resolve_admin_dir(true).is_err());
                std::fs::create_dir_all(&expected).unwrap();
                std::fs::write(PathBuf::from(&expected).join("index.html"), "builder").unwrap();
                assert_eq!(resolve_admin_dir(true).unwrap(), PathBuf::from(expected));
            }
            "uploads-error" => {
                assert!(resolve_uploads_dir().is_err());
            }
            "invalid-bind" => {
                let error = run(vec![]).await.unwrap_err();
                assert!(
                    error.to_string().contains("invalid IP address"),
                    "{error:#}"
                );
            }
            "postgres" => {
                eprintln!("Startup fixture: migration command");
                run(vec!["postgres-migrate".into()]).await.unwrap();
                eprintln!("Startup fixture: application initialization");
                let state = application_state().await.unwrap();
                eprintln!("Startup fixture: application initialized");
                assert!(state.security_db.setup_required().unwrap());
                assert!(state.uploads_dir.is_dir());
                assert!(state.theme_registry.total_count().await > 0);
                assert!(state.plugin_registry.total_count().await > 0);
                assert_eq!(
                    state
                        .settings_db
                        .get_setting("active_theme")
                        .unwrap()
                        .as_deref(),
                    Some("does-not-exist")
                );
                eprintln!("Startup fixture: recovery commands");
                // A missing user must fail, rather than minting a recovery link.
                let error = run(vec!["recovery-link".into(), "missing@example.test".into()])
                    .await
                    .unwrap_err();
                assert!(!error.to_string().is_empty());
                let database =
                    postgres::PostgresDatabase::connect(&std::env::var("DATABASE_URL").unwrap())
                        .await
                        .unwrap();
                sqlx::query("INSERT INTO users (id,email,password_hash,role,created_at,updated_at) VALUES ('fixture','fixture@example.test','unused','admin',1,1)")
                    .execute(database.pool()).await.unwrap();
                run(vec!["recovery-link".into(), "fixture@example.test".into()])
                    .await
                    .unwrap();
                let count: i64 = sqlx::query_scalar("SELECT count(*) FROM password_recoveries")
                    .fetch_one(database.pool())
                    .await
                    .unwrap();
                assert_eq!(count, 1);
                sqlx::query("DELETE FROM users")
                    .execute(database.pool())
                    .await
                    .unwrap();
                eprintln!("Startup fixture: invalid bind rejection");
                // Invalid configuration must fail without spawning server cleanup work.
                let error = run(vec![]).await.unwrap_err();
                assert!(
                    error.to_string().contains("invalid IP address"),
                    "{error:#}"
                );
                eprintln!("Startup fixture: postgres body complete");
            }
            "production" => {
                let error = application_state().await.err().expect("setup guard");
                assert!(error.to_string().contains("CMS_SETUP_TOKEN"), "{error:#}");
            }
            _ => panic!("unknown case: {case}"),
        }
        return;
    }
    let directory = std::env::temp_dir().join(format!("benri-startup-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&directory).unwrap();
    succeeds(&mut child("commands", &directory)).await;
    succeeds(child("invalid-bind", &directory).env("CMS_BIND_ADDRESS", "invalid-address")).await;
    for (name, plugins, uploads, admin) in [
        ("fallback", None, "uploads", "../builder/dist"),
        ("local", Some("plugins"), "uploads", "builder/dist"),
        (
            "parent",
            Some("../plugins"),
            "../uploads",
            "../builder/dist",
        ),
        ("explicit", None, "custom-uploads", "custom-admin"),
    ] {
        let cwd = directory.join(name).join("work");
        std::fs::create_dir_all(&cwd).unwrap();
        if let Some(plugins) = plugins {
            std::fs::create_dir_all(cwd.join(plugins)).unwrap();
        }
        if name == "local" {
            std::fs::create_dir_all(cwd.join("builder/dist")).unwrap();
        }
        let mut command = child("paths", &cwd);
        command
            .env("EXPECTED_UPLOADS", uploads)
            .env("EXPECTED_ADMIN", admin);
        if name == "explicit" {
            command
                .env("CMS_UPLOADS_DIR", uploads)
                .env("CMS_ADMIN_DIR", admin);
        }
        succeeds(&mut command).await;
    }
    std::fs::write(directory.join("file"), "not a directory").unwrap();
    succeeds(child("uploads-error", &directory).env("CMS_UPLOADS_DIR", "file/nested")).await;
    std::fs::remove_dir_all(directory).unwrap();
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL; creates and drops its own isolated schema"]
async fn postgres_application_startup_contract() {
    let url = std::env::var("CMS_TEST_POSTGRES_URL").expect("CMS_TEST_POSTGRES_URL");
    let admin = postgres::PostgresDatabase::connect(&url).await.unwrap();
    let schema = format!("startup_fixture_{}", uuid::Uuid::new_v4().simple());
    sqlx::query(&format!("CREATE SCHEMA {schema}"))
        .execute(admin.pool())
        .await
        .unwrap();
    let mut isolated = url::Url::parse(&url).unwrap();
    isolated
        .query_pairs_mut()
        .append_pair("options[search_path]", &schema)
        .append_pair("options[statement_timeout]", "10000")
        .append_pair("options[lock_timeout]", "10000");
    let database = postgres::PostgresDatabase::connect(isolated.as_str())
        .await
        .unwrap();
    database.migrate().await.unwrap();
    SettingsRepository::set_setting(&database, "active_theme", "does-not-exist").unwrap();
    let directory =
        std::env::temp_dir().join(format!("benri-application-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&directory).unwrap();
    let repository = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .to_path_buf();
    // Child exit flushes LLVM counters; it also releases watchers and background tasks.
    let mut command = child("postgres", &directory);
    command
        .env("DATABASE_URL", isolated.as_str())
        .env("CMS_PLUGINS_DIR", directory.join("plugins"))
        .env("CMS_THEMES_DIR", repository.join("themes"))
        .env("CMS_UPLOADS_DIR", directory.join("uploads"))
        .env("CMS_BIND_ADDRESS", "invalid-address");
    let output = child_output(&mut command, Duration::from_secs(120))
        .await
        .unwrap();
    let mut production = child("production", &directory);
    production
        .env("DATABASE_URL", isolated.as_str())
        .env("CMS_ENV", "production")
        .env("CMS_PUBLIC_URL", "https://example.test")
        .env("CMS_ALLOWED_ORIGINS", "https://example.test")
        .env("CMS_TRUST_PROXY", "true");
    let production_output = child_output(&mut production, Duration::from_secs(120))
        .await
        .unwrap();
    database.pool().close().await;
    sqlx::query(&format!("DROP SCHEMA {schema} CASCADE"))
        .execute(admin.pool())
        .await
        .unwrap();
    std::fs::remove_dir_all(directory).unwrap();
    for output in [output, production_output] {
        assert!(
            output.status.success(),
            "{}\n{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn startup_subprocess_timeout_is_bounded_and_identifies_the_case() {
    let directory = std::env::temp_dir();
    let error = child_output(
        &mut child("slow-child", &directory),
        Duration::from_millis(100),
    )
    .await
    .unwrap_err();
    assert!(
        error
            .to_string()
            .contains("Startup subprocess 'slow-child' did not exit")
    );
}
