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

#[test]
fn identifiers_bound_lengths_and_keep_paths_and_unicode_out_of_template_lookups() {
    assert!(validate_identifier(&"a".repeat(128)));
    for value in [
        String::new(),
        "a".repeat(129),
        "a/b".into(),
        "a.b".into(),
        "a b".into(),
        "żółć".into(),
    ] {
        assert!(!validate_identifier(&value), "{value}");
    }
    let arguments = parse_arguments(&[
        "Theme_2".into(),
        "home-pl".into(),
        "https://docs.example.test/guide/".into(),
    ])
    .unwrap();
    assert_eq!(arguments.theme, "Theme_2");
    assert_eq!(arguments.template, "home-pl");
    assert_eq!(
        arguments.docs_url.as_deref(),
        Some("https://docs.example.test/guide")
    );
    assert!(
        parse_arguments(&[
            "theme".into(),
            "template".into(),
            "https://docs.test".into(),
            "extra".into()
        ])
        .is_err()
    );
}

#[test]
fn documentation_replacement_respects_url_boundaries_and_retains_authored_prose() {
    let original = format!(
        "{CANONICAL_DOCS} {CANONICAL_DOCS}/guide ({CANONICAL_DOCS}) [{CANONICAL_DOCS}] href=\"{CANONICAL_DOCS}\" '{CANONICAL_DOCS}' {CANONICAL_DOCS}?q=yes {CANONICAL_DOCS}#api {CANONICAL_DOCS},"
    );
    let rewritten = replace_url(
        &original,
        CANONICAL_DOCS,
        "https://docs.example.test/project",
    );
    assert_eq!(
        rewritten
            .matches("https://docs.example.test/project")
            .count(),
        9
    );
    assert!(rewritten.contains("/project/guide"));
    assert!(rewritten.contains("/project?q=yes"));
    assert!(rewritten.contains("/project#api"));
    for text in [
        format!("prefix{CANONICAL_DOCS}"),
        format!("{CANONICAL_DOCS}.example.test"),
        format!("{CANONICAL_DOCS}-other"),
        "No documentation URL here".into(),
    ] {
        assert_eq!(
            replace_url(&text, CANONICAL_DOCS, "https://replacement.test"),
            text
        );
    }
    assert_eq!(
        replace_url(
            &format!("🙂 {CANONICAL_DOCS} 文"),
            CANONICAL_DOCS,
            "https://docs.test"
        ),
        "🙂 https://docs.test 文"
    );
}

struct InitializationFixture(std::path::PathBuf);

impl InitializationFixture {
    fn new() -> Self {
        let root =
            std::env::temp_dir().join(format!("benri-starter-validation-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(root.join("themes/fixture")).unwrap();
        std::fs::create_dir_all(root.join("work")).unwrap();
        std::fs::create_dir_all(root.join("empty/deeper")).unwrap();
        std::fs::write(
            root.join("themes/fixture/theme.json"),
            json!({
                "name":"BenriCMS starter fixture", "version":"1", "templates":{"home":"home.json"}
            })
            .to_string(),
        )
        .unwrap();
        let template = Self::bundled_template();
        std::fs::write(root.join("themes/fixture/home.json"), template.to_string()).unwrap();
        Self(root)
    }

    fn bundled_template() -> Value {
        serde_json::from_slice(
            &std::fs::read(
                std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../themes/benri/templates/home-en.json"),
            )
            .unwrap(),
        )
        .unwrap()
    }

    fn template(&self, value: &Value) {
        std::fs::write(self.0.join("themes/fixture/home.json"), value.to_string()).unwrap();
    }
}

impl Drop for InitializationFixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn initialization_child(case: &str, root: &std::path::Path) -> std::process::Command {
    let mut command = std::process::Command::new(std::env::current_exe().unwrap());
    command.args([
        "--exact",
        "starter_site::tests::initialization_validates_configuration_in_isolated_processes",
        "--nocapture",
    ]);
    for variable in [
        "CMS_THEMES_DIR",
        "CMS_STARTER_APP_URL",
        "CMS_PUBLIC_URL",
        "DATABASE_URL",
    ] {
        command.env_remove(variable);
    }
    command
        .env("BENRI_STARTER_CASE", case)
        .env("BENRI_STARTER_ROOT", root);
    command
}

#[test]
fn initialization_validates_configuration_in_isolated_processes() {
    if let Ok(case) = std::env::var("BENRI_STARTER_CASE") {
        let root = std::path::PathBuf::from(std::env::var_os("BENRI_STARTER_ROOT").unwrap());
        match case.as_str() {
            "explicit-directory" => assert_eq!(themes_directory().unwrap(), root.join("themes")),
            "local-directory" => assert_eq!(
                themes_directory().unwrap(),
                std::path::PathBuf::from("themes")
            ),
            "parent-directory" => assert_eq!(
                themes_directory().unwrap(),
                std::path::PathBuf::from("../themes")
            ),
            "missing-directory" | "absent-default-directory" => assert!(
                themes_directory()
                    .unwrap_err()
                    .to_string()
                    .contains("Themes directory does not exist")
            ),
            _ => {
                let mut arguments = vec!["fixture".into(), "home".into()];
                let expected = match case.as_str() {
                    "missing-theme" => {
                        arguments[0] = "unknown".into();
                        "Requested starter theme is not available"
                    }
                    "missing-template" => {
                        arguments[1] = "unknown".into();
                        "Requested starter template is not available"
                    }
                    "missing-root" | "invalid-root" | "invalid-browser-title" => {
                        "Starter template does not have a supported page layout"
                    }
                    "invalid-site-elements" | "invalid-navigation" | "invalid-footer" => {
                        "Template site_elements must contain navigation/footer objects"
                    }
                    "invalid-theme-title" => "Theme name cannot be used as a website title",
                    "invalid-app-url" | "invalid-public-url" => {
                        "Site/documentation URL must use HTTP(S)"
                    }
                    "rewritten-links" => {
                        arguments.push("https://docs.example.test/project".into());
                        "DATABASE_URL is required"
                    }
                    "no-site-elements" | "valid-template" => "DATABASE_URL is required",
                    _ => panic!("Unknown starter test case: {case}"),
                };
                let runtime = tokio::runtime::Builder::new_multi_thread()
                    .enable_all()
                    .build()
                    .unwrap();
                let error = runtime.block_on(initialize(&arguments)).unwrap_err();
                assert!(error.to_string().contains(expected), "{case}: {error:#}");
            }
        }
        return;
    }
    for case in [
        "explicit-directory",
        "local-directory",
        "parent-directory",
        "missing-directory",
        "absent-default-directory",
        "missing-theme",
        "missing-template",
        "missing-root",
        "invalid-root",
        "invalid-browser-title",
        "invalid-site-elements",
        "invalid-navigation",
        "invalid-footer",
        "invalid-theme-title",
        "invalid-app-url",
        "invalid-public-url",
        "rewritten-links",
        "no-site-elements",
        "valid-template",
    ] {
        let fixture = InitializationFixture::new();
        let mut template = InitializationFixture::bundled_template();
        match case {
            "missing-root" => {
                template["layout"].as_object_mut().unwrap().remove("root");
            }
            "invalid-root" => {
                template["layout"]["root"] = json!([]);
            }
            "invalid-browser-title" => {
                template["layout"]["browser_title"] = json!("bad\ntitle");
            }
            "invalid-site-elements" => {
                template["site_elements"] = json!([]);
            }
            "invalid-navigation" => {
                template["site_elements"] = json!({"navigation":"not an object"});
            }
            "invalid-footer" => {
                template["site_elements"] = json!({"footer":false});
            }
            "no-site-elements" => {
                template.as_object_mut().unwrap().remove("site_elements");
            }
            "rewritten-links" => {
                template["layout"]["fixture_values"] = json!(["https://app.benri.com/demo", {"url":"https://docs.benri.com/guide/", "enabled":false}, null, 2]);
                template["site_elements"]["navigation"]["fixture_values"] = json!(["https://app.benri.com/", {"url":"https://app.benri.com/claim"}, null, 2]);
            }
            _ => {}
        }
        fixture.template(&template);
        if case == "invalid-theme-title" {
            std::fs::write(
                fixture.0.join("themes/fixture/theme.json"),
                json!({"name":"Invalid\ntitle", "version":"1", "templates":{"home":"home.json"}})
                    .to_string(),
            )
            .unwrap();
        }
        let mut command = initialization_child(case, &fixture.0);
        command.current_dir(&fixture.0);
        match case {
            "local-directory" => {}
            "parent-directory" => {
                command.current_dir(fixture.0.join("work"));
            }
            "missing-directory" => {
                command.env("CMS_THEMES_DIR", fixture.0.join("absent"));
            }
            "absent-default-directory" => {
                command.current_dir(fixture.0.join("empty/deeper"));
            }
            _ => {
                command.env("CMS_THEMES_DIR", fixture.0.join("themes"));
            }
        }
        match case {
            "invalid-app-url" => {
                command.env("CMS_STARTER_APP_URL", "ftp://app.example.test");
            }
            "invalid-public-url" => {
                command.env("CMS_PUBLIC_URL", "https://user:password@example.test");
            }
            "rewritten-links" => {
                command.env("CMS_STARTER_APP_URL", "https://app.example.test/try/");
                command.env("CMS_PUBLIC_URL", "https://www.example.test/site/");
            }
            _ => {}
        }
        let output = command.output().unwrap();
        assert!(
            output.status.success(),
            "{case}: {} {}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires CMS_TEST_POSTGRES_URL; initializes and drops its own isolated schema"]
async fn postgres_initialization_from_bundled_template() {
    if std::env::var_os("BENRI_STARTER_INITIALIZE_CHILD").is_some() {
        initialize(&[
            "fixture".into(),
            "home".into(),
            "https://docs.example.test/project/".into(),
        ])
        .await
        .unwrap();
        return;
    }

    let fixture = InitializationFixture::new();
    let mut template = InitializationFixture::bundled_template();
    template["layout"]["fixture_values"] = json!([
        "https://app.benri.com/demo",
        {"url":"https://docs.benri.com/guide/", "enabled":false},
        null,
        2
    ]);
    template["site_elements"]["navigation"]["fixture_values"] = json!([
        "https://app.benri.com/",
        {"url":"https://docs.benri.com/api/"}
    ]);
    fixture.template(&template);
    let url = std::env::var("CMS_TEST_POSTGRES_URL").expect("CMS_TEST_POSTGRES_URL");
    let admin = PostgresDatabase::connect(&url).await.expect("connect");
    let schema = format!("starter_initialize_{}", uuid::Uuid::new_v4().simple());
    sqlx::query(&format!("CREATE SCHEMA {schema}"))
        .execute(admin.pool())
        .await
        .expect("create isolated schema");
    let mut isolated_url = Url::parse(&url).unwrap();
    isolated_url
        .query_pairs_mut()
        .append_pair("options[search_path]", &schema);
    let database = PostgresDatabase::connect(isolated_url.as_str()).await;
    let result: Result<()> = match database {
        Ok(database) => {
            let result: Result<()> = async {
                let initialize_child = || {
                    let mut command = std::process::Command::new(std::env::current_exe()?);
                    command.args([
                        "--exact",
                        "starter_site::tests::postgres_initialization_from_bundled_template",
                        "--ignored",
                        "--nocapture",
                    ]);
                    command
                        .env("BENRI_STARTER_INITIALIZE_CHILD", "1")
                        .env("DATABASE_URL", isolated_url.as_str())
                        .env("CMS_THEMES_DIR", fixture.0.join("themes"))
                        .env("CMS_STARTER_APP_URL", "https://app.example.test/try/")
                        .env("CMS_PUBLIC_URL", "https://www.example.test/site/");
                    let output = command.output()?;
                    anyhow::ensure!(
                        output.status.success(),
                        "starter initializer failed: {} {}",
                        String::from_utf8_lossy(&output.stdout),
                        String::from_utf8_lossy(&output.stderr)
                    );
                    Ok::<(), anyhow::Error>(())
                };
                initialize_child()?;
                database.health_check().await?;
                let layout: Value = sqlx::query_scalar("SELECT layout FROM pages WHERE path = '/'")
                    .fetch_one(database.pool())
                    .await?;
                anyhow::ensure!(layout["root"]["id"] == template["layout"]["root"]["id"]);
                anyhow::ensure!(layout["root"]["type"] == template["layout"]["root"]["type"]);
                anyhow::ensure!(layout["root"]["children"].as_array().map(Vec::len) == template["layout"]["root"]["children"].as_array().map(Vec::len));
                anyhow::ensure!(layout["title"] == template["layout"]["title"]);
                anyhow::ensure!(layout["fixture_values"][0] == "https://app.example.test/try/demo");
                anyhow::ensure!(layout["fixture_values"][1]["url"] == "https://docs.example.test/project/guide/");
                anyhow::ensure!(layout["fixture_values"][1]["enabled"] == false);
                anyhow::ensure!(layout["fixture_values"][2].is_null());
                anyhow::ensure!(layout["fixture_values"][3] == 2);
                let settings: std::collections::HashMap<String, String> = sqlx::query_as::<_, (String, String)>("SELECT key, value FROM settings")
                    .fetch_all(database.pool())
                    .await?
                    .into_iter()
                    .collect();
                anyhow::ensure!(settings.get("active_theme").context("active theme missing")? == "fixture");
                anyhow::ensure!(settings.get(crate::api::PUBLIC_SITE_URL_SETTING).context("public URL missing")? == "https://www.example.test/site");
                let identity: Value = serde_json::from_str(settings.get(crate::site_identity::SETTING_KEY).context("identity missing")?)?;
                anyhow::ensure!(identity["title"] == "BenriCMS starter fixture");
                anyhow::ensure!(identity["favicon_url"] == "");
                let marker: Value = serde_json::from_str(settings.get(MARKER_KEY).context("marker missing")?)?;
                anyhow::ensure!(marker == json!({"version":1,"theme":"fixture","template":"home"}));
                let navigation: Value = serde_json::from_str(settings.get(NAVIGATION_KEY).context("navigation missing")?)?;
                anyhow::ensure!(navigation["fixture_values"][0] == "https://app.example.test/try/");
                anyhow::ensure!(navigation["fixture_values"][1]["url"] == "https://docs.example.test/project/api/");
                let footer: Value = serde_json::from_str(settings.get(FOOTER_KEY).context("footer missing")?)?;
                anyhow::ensure!(footer.is_object());
                let count: i64 = sqlx::query_scalar("SELECT count(*) FROM users")
                    .fetch_one(database.pool())
                    .await?;
                anyhow::ensure!(count == 0, "initialization must leave administrator setup to Builder");
                sqlx::query("UPDATE pages SET layout = jsonb_set(layout, '{title}', '\"Authored title\"'::jsonb) WHERE path = '/'")
                    .execute(database.pool()).await?;
                sqlx::query("UPDATE settings SET value = '{\"logo_text\":\"Authored navigation\"}' WHERE key = 'site_navigation'")
                    .execute(database.pool()).await?;
                initialize_child()?;
                let count: i64 = sqlx::query_scalar("SELECT count(*) FROM pages")
                    .fetch_one(database.pool()).await?;
                anyhow::ensure!(count == 1, "repeating initialization must not duplicate the homepage");
                let title: String = sqlx::query_scalar("SELECT layout ->> 'title' FROM pages WHERE path = '/'")
                    .fetch_one(database.pool()).await?;
                let navigation: String = sqlx::query_scalar("SELECT value FROM settings WHERE key = 'site_navigation'")
                    .fetch_one(database.pool()).await?;
                anyhow::ensure!(title == "Authored title");
                anyhow::ensure!(navigation == r#"{"logo_text":"Authored navigation"}"#);
                Ok(())
            }.await;
            database.pool().close().await;
            result
        }
        Err(error) => Err(error),
    };
    let cleanup = sqlx::query(&format!("DROP SCHEMA {schema} CASCADE"))
        .execute(admin.pool())
        .await;
    admin.pool().close().await;
    cleanup.expect("remove isolated initialization schema");
    result.unwrap();
}
