use super::*;
use crate::{builtin_tests::Fixture, settings_repository::SettingsRepository};
use std::sync::{Arc, atomic::{AtomicU8, Ordering}};

struct ControlledSettings {
    inner: Arc<dyn SettingsRepository>,
    // 1: reads fail; 2: writes fail; 3: concurrent CAS conflict; 4: invalid consent palette.
    mode: AtomicU8,
}
impl SettingsRepository for ControlledSettings {
    fn apply_site_palette(&self, colors: &Value, overrides: Option<&Value>) -> anyhow::Result<()> {
        match self.mode.load(Ordering::Relaxed) {
            2 => anyhow::bail!("settings write unavailable"),
            4 => Err(crate::settings_repository::InvalidConsentPalette.into()),
            _ => self.inner.apply_site_palette(colors, overrides),
        }
    }
    fn get_setting(&self, key: &str) -> anyhow::Result<Option<String>> {
        if self.mode.load(Ordering::Relaxed) == 1 && key != INSTALLED_OPTIONAL_PLUGINS_SETTING { anyhow::bail!("settings read unavailable"); }
        self.inner.get_setting(key)
    }
    fn set_setting(&self, key: &str, value: &str) -> anyhow::Result<()> {
        if self.mode.load(Ordering::Relaxed) == 2 { anyhow::bail!("settings write unavailable"); }
        self.inner.set_setting(key, value)
    }
    fn compare_and_set_setting(&self, key: &str, expected: Option<&str>, value: &str) -> anyhow::Result<bool> {
        match self.mode.load(Ordering::Relaxed) {
            2 => anyhow::bail!("settings write unavailable"),
            3 => Ok(false),
            _ => self.inner.compare_and_set_setting(key, expected, value),
        }
    }
    fn delete_setting(&self, key: &str) -> anyhow::Result<()> {
        if self.mode.load(Ordering::Relaxed) == 2 { anyhow::bail!("settings write unavailable"); }
        self.inner.delete_setting(key)
    }
    fn list_settings(&self) -> anyhow::Result<Vec<(String, String)>> { self.inner.list_settings() }
}
fn controlled_state(fixture: &Fixture) -> (AppState, Arc<ControlledSettings>) {
    let (mut state, _) = crate::test_support::state(fixture);
    let settings = Arc::new(ControlledSettings { inner: state.settings_db.clone(), mode: AtomicU8::new(0) });
    state.settings_db = settings.clone();
    (state, settings)
}
fn install(fixture: &Fixture) {
    fixture.settings.set_setting(INSTALLED_OPTIONAL_PLUGINS_SETTING, r#"["seo","cookie-consent"]"#).unwrap();
}

#[tokio::test]
async fn seo_save_revision_conflict_and_reset_preserve_atomic_settings_contract() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = controlled_state(&fixture);
    let mut settings = seo_defaults(); settings["site_url"] = json!("https://example.com/");
    assert_eq!(put_seo_settings(State(state.clone()), Json(settings.clone())).await.unwrap_err(), StatusCode::CONFLICT);
    install(&fixture);
    let saved = put_seo_settings(State(state.clone()), Json(settings.clone())).await.unwrap().0;
    assert_eq!(saved["revision"], 1);
    assert_eq!(saved["site_url"], "https://example.com");
    assert_eq!(fixture.settings.get_setting(PUBLIC_SITE_URL_SETTING).unwrap().as_deref(), Some("https://example.com"));
    assert_eq!(put_seo_settings(State(state.clone()), Json(settings)).await.unwrap_err(), StatusCode::CONFLICT);
    assert_eq!(reset_seo_settings(State(state.clone()), Query(HashMap::new())).await.unwrap_err(), StatusCode::BAD_REQUEST);
    assert_eq!(reset_seo_settings(State(state.clone()), Query(HashMap::from([("revision".into(), "0".into())]))).await.unwrap_err(), StatusCode::CONFLICT);
    let reset = reset_seo_settings(State(state.clone()), Query(HashMap::from([("revision".into(), "1".into())]))).await.unwrap().0;
    assert_eq!(reset["revision"], 2);
    assert_eq!(reset["site_url"], "");
    assert!(fixture.settings.get_setting(PUBLIC_SITE_URL_SETTING).unwrap().is_none());
}

#[tokio::test]
async fn seo_save_handles_validation_storage_and_concurrent_write_failures() {
    let fixture = Fixture::new(json!({})).await; install(&fixture);
    let (state, settings) = controlled_state(&fixture);
    assert_eq!(put_seo_settings(State(state.clone()), Json(json!({}))).await.unwrap_err(), StatusCode::BAD_REQUEST);
    for (mode, expected) in [(1, StatusCode::INTERNAL_SERVER_ERROR), (2, StatusCode::INTERNAL_SERVER_ERROR), (3, StatusCode::CONFLICT)] {
        settings.mode.store(mode, Ordering::Relaxed);
        assert_eq!(put_seo_settings(State(state.clone()), Json(seo_defaults())).await.unwrap_err(), expected);
        assert_eq!(reset_seo_settings(State(state.clone()), Query(HashMap::from([("revision".into(), "0".into())]))).await.unwrap_err(), expected);
    }
    assert!(fixture.settings.get_setting(SEO_SETTING).unwrap().is_none());
}

#[tokio::test]
async fn consent_save_reset_and_integrations_have_independent_revision_sequences() {
    let fixture = Fixture::new(json!({})).await; install(&fixture);
    let (state, _) = controlled_state(&fixture);
    let saved = put_cookie_consent_settings(State(state.clone()), Json(cookie_consent_defaults())).await.unwrap().0;
    assert_eq!(saved["revision"], 1);
    assert_eq!(put_cookie_consent_settings(State(state.clone()), Json(cookie_consent_defaults())).await.unwrap_err(), StatusCode::CONFLICT);
    let item = json!({"id":"runtime", "label":"Runtime", "category":"necessary", "src":"/runtime.js"});
    let integrations = put_consent_integrations(State(state.clone()), Json(json!({"revision":0,"items":[item]}))).await.unwrap().0;
    assert_eq!(integrations, json!({"revision":1,"items":[item]}));
    assert_eq!(get_consent_integrations(State(state.clone())).await.unwrap().0, integrations);
    assert_eq!(put_consent_integrations(State(state.clone()), Json(json!({"revision":0,"items":[]}))).await.unwrap_err(), StatusCode::CONFLICT);
    let reset = reset_cookie_consent_settings(State(state.clone()), Query(HashMap::from([("revision".into(), "1".into())]))).await.unwrap().0;
    assert_eq!(reset["revision"], 2);
    assert_eq!(get_consent_integrations(State(state.clone())).await.unwrap().0, integrations);
}

#[tokio::test]
async fn consent_handlers_reject_uninstalled_invalid_and_lost_updates() {
    let fixture = Fixture::new(json!({})).await;
    let (state, settings) = controlled_state(&fixture);
    assert_eq!(put_cookie_consent_settings(State(state.clone()), Json(cookie_consent_defaults())).await.unwrap_err(), StatusCode::CONFLICT);
    assert_eq!(reset_cookie_consent_settings(State(state.clone()), Query(HashMap::new())).await.unwrap_err(), StatusCode::CONFLICT);
    assert_eq!(get_consent_integrations(State(state.clone())).await.unwrap_err(), StatusCode::CONFLICT);
    assert_eq!(put_consent_integrations(State(state.clone()), Json(json!({}))).await.unwrap_err(), StatusCode::CONFLICT);
    install(&fixture);
    for invalid in [json!({"revision":"zero","items":[]}), json!({"revision":0}), json!({"revision":0,"items":[null]})] {
        assert_eq!(put_consent_integrations(State(state.clone()), Json(invalid)).await.unwrap_err(), StatusCode::BAD_REQUEST);
    }
    assert_eq!(put_cookie_consent_settings(State(state.clone()), Json(Value::Null)).await.unwrap_err(), StatusCode::BAD_REQUEST);
    assert_eq!(reset_cookie_consent_settings(State(state.clone()), Query(HashMap::new())).await.unwrap_err(), StatusCode::BAD_REQUEST);
    for (mode, expected) in [(1, StatusCode::INTERNAL_SERVER_ERROR), (2, StatusCode::INTERNAL_SERVER_ERROR), (3, StatusCode::CONFLICT)] {
        settings.mode.store(mode, Ordering::Relaxed);
        assert_eq!(put_cookie_consent_settings(State(state.clone()), Json(cookie_consent_defaults())).await.unwrap_err(), expected);
        assert_eq!(reset_cookie_consent_settings(State(state.clone()), Query(HashMap::from([("revision".into(), "0".into())]))).await.unwrap_err(), expected);
        assert_eq!(put_consent_integrations(State(state.clone()), Json(json!({"revision":0,"items":[]}))).await.unwrap_err(), expected);
    }
}

#[tokio::test]
async fn settings_readers_migrate_legacy_integrations_and_recover_malformed_documents() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = controlled_state(&fixture);
    for (raw, expected) in [("not json", json!({"revision":0,"items":[]})), ("[]", json!({"revision":0,"items":[]})), (r#"[{"id":"legacy"}]"#, json!({"revision":0,"items":[{"id":"legacy"}]})), (r#"{"revision":4,"items":false}"#, json!({"revision":4,"items":[]}))] {
        fixture.settings.set_setting(CONSENT_INTEGRATIONS_SETTING, raw).unwrap();
        assert_eq!(consent_integrations_state(&state), expected);
    }
    fixture.settings.set_setting(SEO_SETTING, "broken").unwrap();
    assert_eq!(seo_settings(&state), seo_defaults());
    fixture.settings.set_setting(COOKIE_CONSENT_SETTING, "null").unwrap();
    assert_eq!(cookie_consent_settings(&state), cookie_consent_defaults());
}

#[tokio::test]
async fn site_elements_seed_only_when_missing_and_keep_authored_empty_objects() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = controlled_state(&fixture);
    assert_eq!(get_site_elements(State(state.clone())).await.unwrap().0, json!({"navigation":{},"footer":{},"palette_revision":0}));
    put_site_elements(State(state.clone()), Json(json!({"navigation":{},"footer":{"copyright_text":"Saved"}}))).await.unwrap();
    put_site_elements(State(state.clone()), Json(json!({"only_if_missing":true,"navigation":{"logo_text":"Seed"},"footer":{"copyright_text":"Seed"}}))).await.unwrap();
    assert_eq!(get_site_elements(State(state.clone())).await.unwrap().0, json!({"navigation":{},"footer":{"copyright_text":"Saved"},"palette_revision":0}));
    assert_eq!(put_site_elements(State(state.clone()), Json(json!({"only_if_missing":"true"}))).await.unwrap_err(), StatusCode::BAD_REQUEST);
    fixture.settings.set_setting(SITE_FOOTER_SETTING, "broken").unwrap();
    assert_eq!(get_site_elements(State(state.clone())).await.unwrap().0["footer"], json!({}));
    put_site_elements(State(state.clone()), Json(json!({"footer":{"copyright_text":"Repaired"}}))).await.unwrap();
    assert_eq!(get_site_elements(State(state.clone())).await.unwrap().0["footer"]["copyright_text"], "Repaired");
    fixture.settings.set_setting(crate::settings_repository::PALETTE_REVISION_SETTING, "1").unwrap();
    let before = fixture.settings.get_setting(SITE_NAVIGATION_SETTING).unwrap();
    assert_eq!(put_site_elements(State(state.clone()), Json(json!({"palette_revision":0,"navigation":{"logo_text":"Stale"}}))).await.unwrap_err(), StatusCode::CONFLICT);
    assert_eq!(fixture.settings.get_setting(SITE_NAVIGATION_SETTING).unwrap(), before);
    for invalid in [json!(-1), json!("1"), json!(true)] {
        assert_eq!(put_site_elements(State(state.clone()), Json(json!({"palette_revision":invalid}))).await.unwrap_err(), StatusCode::BAD_REQUEST);
    }
    put_site_elements(State(state.clone()), Json(json!({"palette_revision":0,"only_if_missing":true,"navigation":{"logo_text":"Stale seed"}}))).await.unwrap();
    assert_eq!(fixture.settings.get_setting(SITE_NAVIGATION_SETTING).unwrap(), before);
    put_site_elements(State(state.clone()), Json(json!({"palette_revision":1,"navigation":{"logo_text":"Current"}}))).await.unwrap();
    let saved = get_site_elements(State(state)).await.unwrap().0;
    assert_eq!(saved["navigation"]["logo_text"], "Current");
    assert_eq!(saved["palette_revision"], 1);
}

#[tokio::test]
async fn site_identity_is_normalized_and_rejects_invalid_payloads_before_writing() {
    let fixture = Fixture::new(json!({})).await;
    let (state, settings) = controlled_state(&fixture);
    assert_eq!(get_site_identity(State(state.clone())).await.unwrap().0, json!({"title":"","favicon_url":""}));
    let saved = put_site_identity(State(state.clone()), Json(json!({"title":"  Example  ","favicon_url":"/uploads/icon.ico"}))).await.unwrap().0;
    assert_eq!(saved, json!({"title":"Example","favicon_url":"/uploads/icon.ico"}));
    assert_eq!(get_site_identity(State(state.clone())).await.unwrap().0, saved);
    assert_eq!(put_site_identity(State(state.clone()), Json(json!({"title":"Bad\nTitle"}))).await.unwrap_err(), StatusCode::BAD_REQUEST);
    settings.mode.store(2, Ordering::Relaxed);
    assert_eq!(put_site_identity(State(state.clone()), Json(json!({"title":"New"}))).await.unwrap_err(), StatusCode::INTERNAL_SERVER_ERROR);
    settings.mode.store(1, Ordering::Relaxed);
    assert_eq!(get_site_identity(State(state.clone())).await.unwrap_err(), StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(get_site_elements(State(state.clone())).await.unwrap_err(), StatusCode::INTERNAL_SERVER_ERROR);
}

#[tokio::test]
async fn date_display_saves_only_normalized_fields_and_rejects_unknown_formats() {
    let fixture = Fixture::new(json!({})).await;
    let (state, settings) = controlled_state(&fixture);
    for format in ["day-month-year", "month-day-year", "year-month-day"] {
        let response = put_site_date_display(State(state.clone()), Json(json!({"format":format,"show_time":true,"ignored":"extra"}))).await.unwrap().0;
        assert_eq!(response["date_display"], json!({"format":format,"show_time":true}));
    }
    let response = put_site_date_display(State(state.clone()), Json(json!({}))).await.unwrap().0;
    assert_eq!(response["date_display"], default_site_date_display());
    assert_eq!(put_site_date_display(State(state.clone()), Json(json!({"format":"unknown"}))).await.unwrap_err(), StatusCode::BAD_REQUEST);
    settings.mode.store(2, Ordering::Relaxed);
    assert_eq!(put_site_date_display(State(state.clone()), Json(json!({}))).await.unwrap_err(), StatusCode::INTERNAL_SERVER_ERROR);
}

#[tokio::test]
async fn theme_color_and_font_changes_replace_their_own_settings() {
    let fixture = Fixture::new(json!({})).await;
    let (state, settings) = controlled_state(&fixture);
    for invalid in [json!([]), json!({"primary":false}), json!({"primary":"red;display:none"})] {
        assert_eq!(put_theme_color_overrides(State(state.clone()), Json(invalid)).await.unwrap_err(), StatusCode::BAD_REQUEST);
    }
    let _ = put_theme_color_overrides(State(state.clone()), Json(json!({"primary":"#abcdef"}))).await.unwrap();
    assert_eq!(fixture.settings.get_setting(THEME_COLOR_OVERRIDES_SETTING).unwrap().as_deref(), Some(r##"{"primary":"#abcdef"}"##));
    assert_eq!(fixture.settings.palette_revision().unwrap(), 1);
    let source = serde_json::to_value(&fixture.themes.get_active_theme().await.unwrap().config.colors).unwrap();
    let mut resolved = source.clone(); resolved["primary"] = json!("#abcdef");
    assert_eq!(get_theme_config(State(state.clone())).await.unwrap().0["colors"], resolved);
    for (mode, expected) in [(2, StatusCode::INTERNAL_SERVER_ERROR), (4, StatusCode::BAD_REQUEST)] {
        settings.mode.store(mode, Ordering::Relaxed);
        assert_eq!(put_theme_color_overrides(State(state.clone()), Json(json!({"primary":"#112233"}))).await.unwrap_err(), expected);
        assert_eq!(delete_theme_color_overrides(State(state.clone())).await.unwrap_err(), expected);
        assert_eq!(fixture.settings.get_setting(THEME_COLOR_OVERRIDES_SETTING).unwrap().as_deref(), Some(r##"{"primary":"#abcdef"}"##));
        assert_eq!(fixture.settings.palette_revision().unwrap(), 1);
    }
    settings.mode.store(0, Ordering::Relaxed);
    let _ = delete_theme_color_overrides(State(state.clone())).await.unwrap();
    assert!(fixture.settings.get_setting(THEME_COLOR_OVERRIDES_SETTING).unwrap().is_none());
    assert_eq!(fixture.settings.palette_revision().unwrap(), 2);
    assert_eq!(get_theme_config(State(state.clone())).await.unwrap().0["colors"], source);
    let _ = put_google_font(State(state.clone()), Json(GoogleFontRequest { family:"  Source Sans 3  ".into() })).await.unwrap();
    assert_eq!(fixture.settings.get_setting(THEME_CUSTOM_FONT_SETTING).unwrap().as_deref(), Some(r#"{"source":"google","family":"Source Sans 3"}"#));
    let _ = put_theme_site_font(State(state.clone()), Json("inter".into())).await.unwrap();
    assert!(fixture.settings.get_setting(THEME_CUSTOM_FONT_SETTING).unwrap().is_none());
    assert_eq!(fixture.settings.get_setting(THEME_SITE_FONT_SETTING).unwrap().as_deref(), Some("\"inter\""));
    let _ = delete_theme_site_font(State(state.clone())).await.unwrap();
    assert!(fixture.settings.get_setting(THEME_SITE_FONT_SETTING).unwrap().is_none());
    assert_eq!(put_theme_site_font(State(state.clone()), Json("untrusted".into())).await.unwrap_err(), StatusCode::BAD_REQUEST);
    assert_eq!(put_google_font(State(state.clone()), Json(GoogleFontRequest { family:"bad;name".into() })).await.unwrap_err(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn not_found_settings_require_a_real_page_and_can_be_cleared() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = controlled_state(&fixture);
    assert!(get_not_found_page(State(state.clone())).await.unwrap().0.page_id.is_none());
    for id in ["", "  ", "missing"] {
        assert_eq!(put_not_found_page(State(state.clone()), Json(NotFoundPageSettings { page_id:Some(id.into()) })).await.err(), Some(StatusCode::BAD_REQUEST));
    }
    let _ = put_not_found_page(State(state.clone()), Json(NotFoundPageSettings { page_id:Some("fixture".into()) })).await.unwrap();
    assert_eq!(get_not_found_page(State(state.clone())).await.unwrap().0.page_id.as_deref(), Some("fixture"));
    let _ = put_not_found_page(State(state.clone()), Json(NotFoundPageSettings { page_id:None })).await.unwrap();
    assert!(get_not_found_page(State(state)).await.unwrap().0.page_id.is_none());
}

#[tokio::test]
async fn palette_updates_require_an_active_theme() {
    let fixture = Fixture::new(json!({})).await;
    let (mut state, _) = controlled_state(&fixture);
    state.theme_registry = Arc::new(crate::theme::ThemeRegistry::new(fixture.directory.join("empty-themes")).unwrap());
    assert_eq!(put_theme_color_overrides(State(state.clone()), Json(json!({"primary":"#abcdef"}))).await.unwrap_err(), StatusCode::CONFLICT);
    assert_eq!(delete_theme_color_overrides(State(state)).await.unwrap_err(), StatusCode::CONFLICT);
    assert!(fixture.settings.get_setting(THEME_COLOR_OVERRIDES_SETTING).unwrap().is_none());
}

#[tokio::test]
async fn rejected_palette_markup_does_not_change_settings_or_revision() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = controlled_state(&fixture);
    fixture.settings.set_setting(COOKIE_CONSENT_SETTING, &cookie_consent_defaults().to_string()).unwrap();
    let before = fixture.settings.list_settings().unwrap();
    for value in ["not-a-color", "red/*</StYlE><img src=x onerror=alert(1)>*/"] {
        assert_eq!(put_theme_color_overrides(State(state.clone()), Json(json!({"primary":value}))).await.unwrap_err(), StatusCode::BAD_REQUEST);
        assert_eq!(fixture.settings.list_settings().unwrap(), before);
        assert_eq!(fixture.settings.palette_revision().unwrap(), 0);
    }
}
