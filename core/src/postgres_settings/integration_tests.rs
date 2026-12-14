use super::*;

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL pointing to an isolated PostgreSQL database"]
async fn postgres_settings_contract() {
    let url = std::env::var("CMS_TEST_POSTGRES_URL").expect("CMS_TEST_POSTGRES_URL");
    let database = PostgresDatabase::connect(&url).await.expect("connect");
    database.migrate().await.expect("migrate");
    sqlx::query("DELETE FROM settings")
        .execute(database.pool())
        .await
        .expect("clear settings");

    let repository: &dyn SettingsRepository = &database;
    repository.set_setting("active_theme", "default").unwrap();
    assert_eq!(
        repository.get_setting("active_theme").unwrap().as_deref(),
        Some("default")
    );
    assert_eq!(
        repository.list_settings().unwrap(),
        vec![("active_theme".to_string(), "default".to_string())]
    );
    assert!(repository
        .compare_and_set_setting("cookie_consent", None, r#"{"revision":1}"#)
        .unwrap());
    assert!(!repository
        .compare_and_set_setting("cookie_consent", None, r#"{"revision":2}"#)
        .unwrap());
    assert!(!repository
        .compare_and_set_setting(
            "cookie_consent",
            Some(r#"{"revision":0}"#),
            r#"{"revision":2}"#
        )
        .unwrap());
    assert!(repository
        .compare_and_set_setting(
            "cookie_consent",
            Some(r#"{"revision":1}"#),
            r#"{"revision":2}"#
        )
        .unwrap());
    assert_eq!(
        repository
            .get_setting("cookie_consent")
            .unwrap()
            .as_deref(),
        Some(r#"{"revision":2}"#)
    );
    repository.delete_setting("active_theme").unwrap();
    assert_eq!(repository.get_setting("active_theme").unwrap(), None);
}
