//! Trusted operator initialization for a separate, empty CMS installation.
//! Normal startup never reseeds saved pages or changes user-authored settings.
use anyhow::{Context, Result, bail};
use serde_json::{Value, json};
use sqlx::{Postgres, Transaction};
use std::path::PathBuf;
use url::Url;

use crate::{database_config::DatabaseConfig, postgres::PostgresDatabase, theme::ThemeRegistry};

const MARKER_KEY: &str = "starter_site.initialized";
const NAVIGATION_KEY: &str = "site_navigation";
const FOOTER_KEY: &str = "site_footer_block";
const CANONICAL_DOCS: &str = "https://docs.benri.com";
const SOURCE_SELF_HOSTING: &str =
    "https://github.com/Moranapps/cms/blob/main/docs/self-hosted-alpha.md";
const SOURCE_STATUS: &str = "https://github.com/Moranapps/cms/blob/main/docs/status.md";

struct Arguments {
    theme: String,
    template: String,
    docs_url: Option<String>,
}

fn validate_identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

fn validate_base_url(value: &str) -> Result<String> {
    if value.chars().any(|character| {
        character.is_control()
            || character.is_whitespace()
            || matches!(character, '\\' | '\'' | '"' | '<' | '>' | '`')
    }) {
        bail!("Site/documentation URL contains unsupported characters");
    }
    let url =
        Url::parse(value).context("Site/documentation URL must be an absolute HTTP(S) URL")?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        bail!("Site/documentation URL must use HTTP(S), without credentials, query or fragment");
    }
    Ok(url.to_string().trim_end_matches('/').to_string())
}

fn parse_arguments(arguments: &[String]) -> Result<Arguments> {
    if !(2..=3).contains(&arguments.len()) {
        bail!("Usage: benri-core init-starter-site <theme-id> <template-id> [docs-url]");
    }
    if !validate_identifier(&arguments[0]) || !validate_identifier(&arguments[1]) {
        bail!("Theme/template IDs must contain only letters, numbers, hyphens or underscores");
    }
    Ok(Arguments {
        theme: arguments[0].clone(),
        template: arguments[1].clone(),
        docs_url: arguments
            .get(2)
            .map(|value| validate_base_url(value))
            .transpose()?,
    })
}

fn replace_url(text: &str, from: &str, to: &str) -> String {
    let mut rewritten = String::new();
    let mut cursor = 0;
    for (offset, _) in text.match_indices(from) {
        let before = text[..offset].chars().next_back();
        let end = offset + from.len();
        let after = text[end..].chars().next();
        let starts_url = before.is_none_or(|character| {
            character.is_whitespace() || matches!(character, '"' | '\'' | '(' | '[' | '=')
        });
        let ends_host_or_url = after.is_none_or(|character| {
            character.is_whitespace()
                || matches!(
                    character,
                    '/' | '?' | '#' | '"' | '\'' | '<' | '>' | ')' | ']' | ','
                )
        });
        if starts_url && ends_host_or_url {
            rewritten.push_str(&text[cursor..offset]);
            rewritten.push_str(to);
            cursor = end;
        }
    }
    rewritten.push_str(&text[cursor..]);
    rewritten
}

fn rewrite_documentation_links(value: &mut Value, docs_url: &str) {
    match value {
        Value::String(text) => {
            let replacements = [
                (SOURCE_SELF_HOSTING, format!("{docs_url}/self-hosting/")),
                (SOURCE_STATUS, format!("{docs_url}/status/")),
                (CANONICAL_DOCS, docs_url.to_string()),
            ];
            for (from, to) in replacements {
                *text = replace_url(text, from, &to);
            }
        }
        Value::Array(values) => {
            for value in values {
                rewrite_documentation_links(value, docs_url);
            }
        }
        Value::Object(values) => {
            for value in values.values_mut() {
                rewrite_documentation_links(value, docs_url);
            }
        }
        _ => {}
    }
}

fn themes_directory() -> Result<PathBuf> {
    let directory = if let Some(directory) = std::env::var_os("CMS_THEMES_DIR") {
        PathBuf::from(directory)
    } else if PathBuf::from("themes").is_dir() {
        PathBuf::from("themes")
    } else {
        PathBuf::from("../themes")
    };
    if !directory.is_dir() {
        bail!("Themes directory does not exist; set CMS_THEMES_DIR explicitly");
    }
    Ok(directory)
}

async fn insert_setting(
    transaction: &mut Transaction<'_, Postgres>,
    key: &str,
    value: &str,
    timestamp: i64,
) -> Result<()> {
    sqlx::query("INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)")
        .bind(key)
        .bind(value)
        .bind(timestamp)
        .execute(&mut **transaction)
        .await?;
    Ok(())
}

pub async fn initialize(arguments: &[String]) -> Result<()> {
    let arguments = parse_arguments(arguments)?;
    let registry = ThemeRegistry::new(themes_directory()?)?;
    registry.load_themes().await?;
    let theme = registry
        .get_theme(&arguments.theme)
        .await
        .context("Requested starter theme is not available")?;
    let mut template = registry
        .get_template(&arguments.theme, &arguments.template)
        .await
        .context("Requested starter template is not available")?;
    let companion_id = match (arguments.theme.as_str(), arguments.template.as_str()) {
        ("benri", "benri-home") => Some("benri-home-pl"),
        ("benri", "benri-home-pl") => Some("benri-home"),
        _ => None,
    };
    let mut companion = match companion_id {
        Some(id) => Some(registry.get_template(&arguments.theme, id).await.context("Translated starter template is not available")?),
        None => None,
    };
    if !template.layout.get("root").is_some_and(Value::is_object)
        || !crate::site_identity::valid_browser_title(&template.layout)
    {
        bail!("Starter template does not have a supported page layout");
    }
    if let Some(ref mut site_elements) = template.site_elements {
        if !site_elements.is_object()
            || ["navigation", "footer"].iter().any(|&key| {
                site_elements
                    .get(key)
                    .is_some_and(|value| !value.is_object())
            })
        {
            bail!("Template site_elements must contain navigation/footer objects");
        }
    }
    if let Some(docs_url) = &arguments.docs_url {
        rewrite_documentation_links(&mut template.layout, docs_url);
        if let Some(ref mut site_elements) = template.site_elements {
            rewrite_documentation_links(site_elements, docs_url);
        }
        if let Some(other) = &mut companion {
            rewrite_documentation_links(&mut other.layout, docs_url);
            if let Some(elements) = &mut other.site_elements { rewrite_documentation_links(elements, docs_url); }
        }
    }
    if let Ok(app_url) = std::env::var("CMS_STARTER_APP_URL") {
        let app_url = validate_base_url(&app_url)?;
        fn rewrite(value: &mut Value, app_url: &str) {
            match value {
                Value::String(text) => *text = replace_url(text, "https://app.benri.com", app_url),
                Value::Array(values) => values.iter_mut().for_each(|value| rewrite(value, app_url)),
                Value::Object(values) => values
                    .values_mut()
                    .for_each(|value| rewrite(value, app_url)),
                _ => {}
            }
        }
        rewrite(&mut template.layout, &app_url);
        if let Some(ref mut site_elements) = template.site_elements {
            rewrite(site_elements, &app_url);
        }
        if let Some(other) = &mut companion {
            rewrite(&mut other.layout, &app_url);
            if let Some(elements) = &mut other.site_elements { rewrite(elements, &app_url); }
        }
    }
    let public_url = std::env::var("CMS_PUBLIC_URL")
        .ok()
        .map(|value| validate_base_url(&value))
        .transpose()?;
    let identity = crate::site_identity::SiteIdentity::from_payload(json!({
        "title": theme.config.name,
        "favicon_url": ""
    }))
    .context("Theme name cannot be used as a website title")?;
    let marker = json!({
        "version": 1,
        "theme": arguments.theme,
        "template": arguments.template,
    })
    .to_string();

    let database_config = DatabaseConfig::from_env()?;
    let database = PostgresDatabase::connect(&database_config.url).await?;
    database.migrate().await?;
    let changed = seed(
        &database,
        &arguments.theme,
        &template,
        companion.as_ref(),
        &identity,
        public_url.as_deref(),
        &marker,
    )
    .await?;
    if changed {
        println!("Initialized starter homepage at /. Complete administrator setup in Builder.");
    } else {
        println!(
            "Starter site is already initialized. Saved pages, settings and accounts were preserved."
        );
    }
    Ok(())
}

async fn seed(
    database: &PostgresDatabase,
    theme_id: &str,
    template: &crate::theme::PageTemplate,
    companion: Option<&crate::theme::PageTemplate>,
    identity: &crate::site_identity::SiteIdentity,
    public_url: Option<&str>,
    marker: &str,
) -> Result<bool> {
    let mut transaction = database.pool().begin().await?;
    // Serialize initializer invocations, and exclude ordinary API writes while
    // deciding whether this installation is empty and creating the starter.
    sqlx::query("SELECT pg_advisory_xact_lock(17483829172103)")
        .execute(&mut *transaction)
        .await?;
    sqlx::query("LOCK TABLE pages, settings, users, collections, collection_items, plugin_records IN SHARE ROW EXCLUSIVE MODE")
        .execute(&mut *transaction)
        .await?;
    let existing_marker: Option<String> =
        sqlx::query_scalar("SELECT value FROM settings WHERE key = $1")
            .bind(MARKER_KEY)
            .fetch_optional(&mut *transaction)
            .await?;
    if existing_marker.as_deref() == Some(marker) {
        transaction.commit().await?;
        return Ok(false);
    }
    let nonempty: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM pages) OR EXISTS(SELECT 1 FROM settings)
         OR EXISTS(SELECT 1 FROM users) OR EXISTS(SELECT 1 FROM collections)
         OR EXISTS(SELECT 1 FROM collection_items) OR EXISTS(SELECT 1 FROM plugin_records)",
    )
    .fetch_one(&mut *transaction)
    .await?;
    if nonempty {
        bail!(
            "Refusing to initialize a nonempty CMS installation. Use a separate, empty database; no saved content was changed."
        );
    }
    let now = chrono::Utc::now().timestamp();
    for (id, path, layout) in starter_pages(template, companion) {
        sqlx::query("INSERT INTO pages (id, path, layout, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)")
            .bind(id).bind(path).bind(layout).bind(now).execute(&mut *transaction).await?;
    }
    insert_setting(&mut transaction, "active_theme", theme_id, now).await?;
    insert_setting(
        &mut transaction,
        crate::site_identity::SETTING_KEY,
        &serde_json::to_string(identity)?,
        now,
    )
    .await?;
    if let Some(site_elements) = &template.site_elements {
        for (field, key) in [("navigation", NAVIGATION_KEY), ("footer", FOOTER_KEY)] {
            if let Some(value) = site_elements.get(field) {
                insert_setting(&mut transaction, key, &value.to_string(), now).await?;
            }
        }
    }
    if let Some(public_url) = public_url {
        insert_setting(
            &mut transaction,
            crate::api::PUBLIC_SITE_URL_SETTING,
            public_url,
            now,
        )
        .await?;
    }
    insert_setting(&mut transaction, MARKER_KEY, marker, now).await?;
    transaction.commit().await?;
    Ok(true)
}

fn starter_pages(template: &crate::theme::PageTemplate, companion: Option<&crate::theme::PageTemplate>) -> Vec<(String, String, Value)> {
    let id = uuid::Uuid::new_v4().to_string();
    let mut layout = template.layout.clone();
    let Some(other) = companion else { return vec![(id, "/".into(), layout)] };
    let other_id = uuid::Uuid::new_v4().to_string();
    let mut other_layout = other.layout.clone();
    let language = crate::site_localization::language(&layout);
    let other_language = crate::site_localization::language(&other_layout);
    layout["localization"] = json!({"language":language,"translations":[{"language":other_language,"page_id":other_id}],"site_elements":template.site_elements});
    other_layout["localization"] = json!({"language":other_language,"translations":[{"language":language,"page_id":id}],"site_elements":other.site_elements});
    vec![(id, "/".into(), layout), (other_id, format!("/{other_language}"), other_layout)]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bilingual_starter_pages_keep_independent_content_and_reciprocal_links() {
        let en: crate::theme::PageTemplate = serde_json::from_str(include_str!("../../themes/benri/templates/home-en.json")).unwrap();
        let pl: crate::theme::PageTemplate = serde_json::from_str(include_str!("../../themes/benri/templates/home-pl.json")).unwrap();
        let pages = starter_pages(&en, Some(&pl));
        assert_eq!(pages.len(), 2);
        assert_eq!(pages[0].1, "/");
        assert_eq!(pages[1].1, "/pl");
        assert_eq!(pages[0].2["localization"]["translations"][0]["page_id"], pages[1].0);
        assert_eq!(pages[1].2["localization"]["translations"][0]["page_id"], pages[0].0);
        assert_ne!(pages[0].2["localization"]["site_elements"], pages[1].2["localization"]["site_elements"]);
        assert!(pages.iter().all(|(_,_,layout)| crate::site_localization::valid_localization(layout)));
        assert_eq!(starter_pages(&en, None).len(), 1);
    }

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
                seed(&database, "fixture", &template, None, &identity, None, marker),
                seed(&database, "fixture", &template, None, &identity, None, marker)
            );
            anyhow::ensure!(left? != right?, "only one concurrent initializer may create the site");
            let count: i64 = sqlx::query_scalar("SELECT count(*) FROM pages").fetch_one(database.pool()).await?;
            anyhow::ensure!(count == 1);
            sqlx::query("UPDATE pages SET layout = jsonb_set(layout, '{title}', '\"User edited\"'::jsonb) WHERE path = '/'").execute(database.pool()).await?;
            sqlx::query("UPDATE settings SET value = '{\"logo_text\":\"Authored\",\"menu_items\":[]}' WHERE key = 'site_navigation'").execute(database.pool()).await?;
            anyhow::ensure!(!seed(&database, "fixture", &template, None, &identity, None, marker).await?);
            let title: String = sqlx::query_scalar("SELECT layout ->> 'title' FROM pages WHERE path = '/'").fetch_one(database.pool()).await?;
            let navigation: String = sqlx::query_scalar("SELECT value FROM settings WHERE key = 'site_navigation'").fetch_one(database.pool()).await?;
            anyhow::ensure!(title == "User edited");
            anyhow::ensure!(navigation == r#"{"logo_text":"Authored","menu_items":[]}"#);
            anyhow::ensure!(seed(&database, "other", &template, None, &identity, None, "other marker").await.is_err());

            // Only this test's schema is reset; ordinary fixture databases and
            // the installation's public schema are never truncated.
            sqlx::query("DELETE FROM pages").execute(database.pool()).await?;
            sqlx::query("DELETE FROM settings").execute(database.pool()).await?;
            sqlx::query("INSERT INTO users (id,email,password_hash,role,created_at,updated_at) VALUES ('fixture','fixture@example.test','unused','admin',1,1)").execute(database.pool()).await?;
            anyhow::ensure!(seed(&database, "fixture", &template, None, &identity, None, marker).await.is_err());
            let count: i64 = sqlx::query_scalar("SELECT count(*) FROM pages").fetch_one(database.pool()).await?;
            anyhow::ensure!(count == 0, "an existing account prevents initialization");
            sqlx::query("DELETE FROM users").execute(database.pool()).await?;

            sqlx::query("CREATE FUNCTION reject_starter_marker() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.key = 'starter_site.initialized' THEN RAISE EXCEPTION 'fixture rollback'; END IF; RETURN NEW; END $$").execute(database.pool()).await?;
            sqlx::query("CREATE TRIGGER reject_starter_marker BEFORE INSERT ON settings FOR EACH ROW EXECUTE FUNCTION reject_starter_marker()").execute(database.pool()).await?;
            anyhow::ensure!(seed(&database, "fixture", &template, None, &identity, None, marker).await.is_err());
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
}
