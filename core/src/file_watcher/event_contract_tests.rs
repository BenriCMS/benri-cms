use super::*;
use std::fs;

struct Fixture(PathBuf);
impl Fixture {
    fn new() -> Self {
        let root =
            std::env::temp_dir().join(format!("benri-theme-events-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(root.join("light/plugin_styles")).unwrap();
        Self(root.canonicalize().unwrap())
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn theme_events_filter_hidden_unrelated_and_directory_changes() {
    let fixture = Fixture::new();
    let (tx, mut rx) = mpsc::unbounded_channel();
    for path in [
        fixture.0.join("light/site.css"),
        fixture.0.join("light/theme.json"),
    ] {
        fs::write(&path, "{}").unwrap();
        process_event(&path, &fixture.0, &tx);
        let change = rx.try_recv().unwrap();
        assert_eq!(change.theme_id, "light");
        assert_eq!(change.path, path.canonicalize().unwrap());
    }
    fs::create_dir_all(fixture.0.join(".hidden")).unwrap();
    fs::write(fixture.0.join(".hidden/theme.json"), "{}").unwrap();
    for path in [
        fixture.0.join("light/readme.md"),
        fixture.0.join("light/plugin_styles"),
        fixture.0.join(".hidden/theme.json"),
        fixture.0.join("light/app.js"),
    ] {
        process_event(&path, &fixture.0, &tx);
        assert!(
            rx.try_recv().is_err(),
            "Unexpected event for {}",
            path.display()
        );
    }
    process_event(
        &fixture.0.join("../outside.css"),
        &fixture.0.join("light"),
        &tx,
    );
    assert!(rx.try_recv().is_err());
    assert_eq!(extract_theme_id(&fixture.0, &fixture.0), None);
    assert_eq!(
        extract_theme_id(Path::new("/another/theme.css"), &fixture.0),
        None
    );
}

#[test]
fn deleted_styles_still_produce_events_and_closed_receivers_are_safe() {
    let fixture = Fixture::new();
    let deleted = fixture.0.join("light/plugin_styles/removed.css");
    let (tx, mut rx) = mpsc::unbounded_channel();
    process_event(&deleted, &fixture.0, &tx);
    let change = rx.try_recv().unwrap();
    assert_eq!(change.theme_id, "light");
    assert_eq!(change.path, deleted);
    drop(rx);
    process_event(&deleted, &fixture.0, &tx);
}

#[tokio::test]
async fn reload_missing_theme_reports_failure_without_mutating_the_registry() {
    let fixture = Fixture::new();
    let registry = ThemeRegistry::new(&fixture.0).unwrap();
    let revision = registry.revision();
    assert!(
        reload_theme(&registry, "removed")
            .await
            .unwrap_err()
            .to_string()
            .contains("no longer exists")
    );
    assert_eq!(registry.revision(), revision);
    assert_eq!(registry.total_count().await, 0);
}
