use super::*;

#[test]
fn validates_identifiers_and_documentation_base_urls() {
    assert!(parse_arguments(&["benri".into(), "benri-home".into()]).is_ok());
    assert!(parse_arguments(&["../benri".into(), "home".into()]).is_err());
    assert!(parse_arguments(&["benri".into()]).is_err());
    assert_eq!(
        validate_base_url("http://docs.benri.localhost:8181/docs/").unwrap(),
        "http://docs.benri.localhost:8181/docs"
    );
    for url in [
        "javascript:alert(1)",
        "//docs.test",
        "https://user:password@docs.test",
        "https://docs.test/?query=1",
        "https://docs.test/#anchor",
        "https://docs.test/\"bad",
        "https://docs.test/ bad",
    ] {
        assert!(validate_base_url(url).is_err(), "{url}");
    }
}

#[test]
fn rewrites_selected_documentation_links_in_nested_content_only() {
    let mut value = json!({
        "menu": [{"label":"Docs", "url":"https://docs.benri.com"}],
        "html": "<a href=\"https://docs.benri.com/api/#requests\">API</a>",
        "self_host": SOURCE_SELF_HOSTING,
        "status": format!("{SOURCE_STATUS}#implemented"),
        "source": "https://github.com/Moranapps/cms",
        "similar": "https://docs.benri.com.example/secret",
        "number": 5,
        "enabled": false
    });
    rewrite_documentation_links(&mut value, "http://docs.benri.localhost:8181");
    assert_eq!(value["menu"][0]["url"], "http://docs.benri.localhost:8181");
    assert_eq!(
        value["html"],
        "<a href=\"http://docs.benri.localhost:8181/api/#requests\">API</a>"
    );
    assert_eq!(
        value["self_host"],
        "http://docs.benri.localhost:8181/self-hosting/"
    );
    assert_eq!(
        value["status"],
        "http://docs.benri.localhost:8181/status/#implemented"
    );
    assert_eq!(value["source"], "https://github.com/Moranapps/cms");
    assert_eq!(value["similar"], "https://docs.benri.com.example/secret");
    assert_eq!(value["number"], 5);
    assert_eq!(value["enabled"], false);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL; creates and drops its own isolated schema"]
async fn postgres_starter_site_contract() {
    let url = std::env::var("CMS_TEST_POSTGRES_URL").expect("CMS_TEST_POSTGRES_URL");
    let admin = PostgresDatabase::connect(&url).await.expect("connect");
    let schema = format!("starter_fixture_{}", uuid::Uuid::new_v4().simple());
    sqlx::query(&format!("CREATE SCHEMA {schema}"))
        .execute(admin.pool())
        .await
        .expect("create isolated schema");
    let mut isolated_url = Url::parse(&url).unwrap();
    isolated_url
        .query_pairs_mut()
        .append_pair("options[search_path]", &schema);
    let database = PostgresDatabase::connect(isolated_url.as_str())
        .await
        .unwrap();
    let result: Result<()> = async {
        database.migrate().await?;
        let template: crate::theme::PageTemplate = serde_json::from_value(json!({
            "name": "Fixture",
            "layout": {"title":"Starter", "root":{"type":"container", "flex":{}, "children":[]}},
            "site_elements": {"navigation":{"logo_text":"Fixture"}, "footer":{"tagline":"Initial footer"}}
        }))?;
        let identity = crate::site_identity::SiteIdentity { title:"Fixture".into(), favicon_url:String::new() };
        let marker = r#"{"version":1,"theme":"fixture","template":"home"}"#;
        let (left, right) = tokio::join!(
            seed(&database, "fixture", &template, &identity, None, marker),
            seed(&database, "fixture", &template, &identity, None, marker)
        );
        anyhow::ensure!(left? != right?, "only one concurrent initializer may create the site");
        let count: i64 = sqlx::query_scalar("SELECT count(*) FROM pages").fetch_one(database.pool()).await?;
        anyhow::ensure!(count == 1);
        sqlx::query("UPDATE pages SET layout = jsonb_set(layout, '{title}', '\"User edited\"'::jsonb) WHERE path = '/'").execute(database.pool()).await?;
        sqlx::query("UPDATE settings SET value = '{\"logo_text\":\"Authored\",\"menu_items\":[]}' WHERE key = 'site_navigation'").execute(database.pool()).await?;
        anyhow::ensure!(!seed(&database, "fixture", &template, &identity, None, marker).await?);
        let title: String = sqlx::query_scalar("SELECT layout ->> 'title' FROM pages WHERE path = '/'").fetch_one(database.pool()).await?;
        let navigation: String = sqlx::query_scalar("SELECT value FROM settings WHERE key = 'site_navigation'").fetch_one(database.pool()).await?;
        anyhow::ensure!(title == "User edited");
        anyhow::ensure!(navigation == r#"{"logo_text":"Authored","menu_items":[]}"#);
        anyhow::ensure!(seed(&database, "other", &template, &identity, None, "other marker").await.is_err());

        // Only this test's schema is reset; ordinary fixture databases and
        // the installation's public schema are never truncated.
        sqlx::query("DELETE FROM pages").execute(database.pool()).await?;
        sqlx::query("DELETE FROM settings").execute(database.pool()).await?;
        sqlx::query("INSERT INTO users (id,email,password_hash,role,created_at,updated_at) VALUES ('fixture','fixture@example.test','unused','admin',1,1)").execute(database.pool()).await?;
        anyhow::ensure!(seed(&database, "fixture", &template, &identity, None, marker).await.is_err());
        let count: i64 = sqlx::query_scalar("SELECT count(*) FROM pages").fetch_one(database.pool()).await?;
        anyhow::ensure!(count == 0, "an existing account prevents initialization");
        sqlx::query("DELETE FROM users").execute(database.pool()).await?;

        sqlx::query("CREATE FUNCTION reject_starter_marker() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.key = 'starter_site.initialized' THEN RAISE EXCEPTION 'fixture rollback'; END IF; RETURN NEW; END $$").execute(database.pool()).await?;
        sqlx::query("CREATE TRIGGER reject_starter_marker BEFORE INSERT ON settings FOR EACH ROW EXECUTE FUNCTION reject_starter_marker()").execute(database.pool()).await?;
        anyhow::ensure!(seed(&database, "fixture", &template, &identity, None, marker).await.is_err());
        let counts: (i64,i64) = sqlx::query_as("SELECT (SELECT count(*) FROM pages), (SELECT count(*) FROM settings)").fetch_one(database.pool()).await?;
        anyhow::ensure!(counts == (0,0), "a failure must roll back pages and all settings");
        Ok(())
    }.await;
    database.pool().close().await;
    sqlx::query(&format!("DROP SCHEMA {schema} CASCADE"))
        .execute(admin.pool())
        .await
        .expect("remove isolated schema");
    result.unwrap();
}
