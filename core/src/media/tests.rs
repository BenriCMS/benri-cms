use super::*;
use serde_json::json;

#[test]
fn finds_nested_rich_text_absolute_urls_and_drafts_without_prefix_matches() {
    for value in [
        json!({"blocks": [{"images": ["/uploads/photo.png"]}]}),
        json!({"html": "<img src=\"https://site.test/uploads/photo.png?v=2\">"}),
        json!({"draft": {"image": "/uploads/photo.png#crop"}}),
        json!("background-image:url('/uploads/photo.png')"),
    ] {
        assert!(contains_reference(&value, "/uploads/photo.png"), "{value}");
    }
    for value in [
        json!("/uploads/photo.png.webp"),
        json!("/uploads/photo.png-2"),
        json!("/uploads/photo.png/other"),
        json!(null),
    ] {
        assert!(!contains_reference(&value, "/uploads/photo.png"));
    }
}

#[test]
fn reports_each_location_once_and_preserves_location_details() {
    let usage = MediaUsage {
        kind: "page",
        id: "home".into(),
        title: "Home (/)".into(),
    };
    let sources = vec![MediaSource {
        usage: usage.clone(),
        content: json!(["/uploads/a.jpg", "/uploads/a.jpg"]),
    }];
    assert_eq!(usage_for(&sources, "a.jpg"), vec![usage]);
    assert!(usage_for(&sources, "unused.jpg").is_empty());
}

#[test]
fn filenames_cannot_escape_upload_directory() {
    for invalid in [
        "", ".", "..", "../a.png", "a/b.png", "a\\b.png", "%2e%2e", "a\0.png",
    ] {
        assert!(!valid_image_filename(invalid), "{invalid}");
    }
    assert!(valid_image_filename("a-b_2.png"));
}

use crate::content_repository::SitemapPageRecord;
use std::sync::{
    Mutex,
    atomic::{AtomicUsize, Ordering},
};

type PageSource = (String, String, Option<String>, Option<Value>);
type CollectionSource = (String, Option<Value>, Vec<(String, Value)>);

#[derive(Default)]
struct ReadContent {
    pages: Vec<PageSource>,
    collections: Vec<CollectionSource>,
    fail_at: &'static str,
    calls: Mutex<Vec<&'static str>>,
}
impl ReadContent {
    fn read(&self, method: &'static str) -> Result<()> {
        self.calls.lock().unwrap().push(method);
        anyhow::ensure!(self.fail_at != method, "{method} is unavailable");
        Ok(())
    }
}
macro_rules! unsupported_content_methods {
    ($(fn $name:ident($($arg:ident: $arg_type:ty),*) -> $result:ty;)*) => {
        $(fn $name(&self, $($arg: $arg_type),*) -> $result { panic!("Unexpected content mutation: {}", stringify!($name)) })*
    };
}
#[allow(unused_variables)]
impl ContentRepository for ReadContent {
    fn list_pages(&self) -> Result<Vec<(String, String, Option<String>)>> {
        self.read("list_pages")?;
        Ok(self
            .pages
            .iter()
            .map(|(id, path, title, _)| (id.clone(), path.clone(), title.clone()))
            .collect())
    }
    fn get_page(&self, id: &str) -> Result<Option<(String, Value)>> {
        self.read("get_page")?;
        Ok(self
            .pages
            .iter()
            .find(|(page_id, _, _, _)| page_id == id)
            .and_then(|(_, path, _, data)| data.clone().map(|value| (path.clone(), value))))
    }
    fn list_collections(&self) -> Result<Vec<String>> {
        self.read("list_collections")?;
        Ok(self
            .collections
            .iter()
            .map(|(name, _, _)| name.clone())
            .collect())
    }
    fn get_collection(&self, name: &str) -> Result<Option<Value>> {
        self.read("get_collection")?;
        Ok(self
            .collections
            .iter()
            .find(|(collection, _, _)| collection == name)
            .and_then(|(_, schema, _)| schema.clone()))
    }
    fn list_collection_items(&self, name: &str) -> Result<Vec<(String, Value)>> {
        self.read("list_collection_items")?;
        Ok(self
            .collections
            .iter()
            .find(|(collection, _, _)| collection == name)
            .map(|(_, _, items)| items.clone())
            .unwrap_or_default())
    }
    unsupported_content_methods! {
        fn create_page(id:&str,path:&str,layout:&Value)->Result<()>;
        fn get_page_by_path(path:&str)->Result<Option<(String,Value)>>;
        fn list_pages_paginated(limit:Option<u32>,offset:Option<u32>)->Result<Vec<(String,String,Option<String>)>>;
        fn count_pages()->Result<u64>;
        fn list_sitemap_pages(limit:u32,offset:u32)->Result<Vec<SitemapPageRecord>>;
        fn update_page(id:&str,layout:&Value)->Result<()>;
        fn update_page_full(id:&str,path:Option<&str>,layout:&Value)->Result<u64>;
        fn update_page_preserving_site_elements(id:&str,path:Option<&str>,layout:&Value,expected:Option<&Value>)->Result<u64>;
        fn delete_page(id:&str)->Result<()>;
        fn create_collection(name:&str,schema:&Value)->Result<()>;
        fn create_collection_item(id:&str,collection_name:&str,data:&Value)->Result<()>;
        fn get_collection_item(collection_name:&str,id:&str)->Result<Option<Value>>;
        fn list_collection_items_paginated(collection_name:&str,limit:Option<u32>,offset:Option<u32>)->Result<Vec<(String,Value)>>;
        fn count_collection_items(collection_name:&str)->Result<u64>;
        fn update_collection_item(collection_name:&str,id:&str,data:&Value)->Result<()>;
        fn delete_collection_item(collection_name:&str,id:&str)->Result<()>;
    }
}

#[derive(Default)]
struct ReadSettings {
    values: Vec<(String, String)>,
    fail: bool,
    reads: AtomicUsize,
}
impl SettingsRepository for ReadSettings {
    fn list_settings(&self) -> Result<Vec<(String, String)>> {
        self.reads.fetch_add(1, Ordering::Relaxed);
        anyhow::ensure!(!self.fail, "list_settings is unavailable");
        Ok(self.values.clone())
    }
    fn get_setting(&self, _: &str) -> Result<Option<String>> {
        panic!("Source loading should batch settings reads")
    }
    fn set_setting(&self, _: &str, _: &str) -> Result<()> {
        panic!("Unexpected settings mutation")
    }
    fn compare_and_set_setting(&self, _: &str, _: Option<&str>, _: &str) -> Result<bool> {
        panic!("Unexpected settings mutation")
    }
    fn delete_setting(&self, _: &str) -> Result<()> {
        panic!("Unexpected settings mutation")
    }
}

fn populated_content() -> ReadContent {
    ReadContent {
        pages: vec![(
            "home".into(),
            "/".into(),
            Some("Home".into()),
            Some(json!({"image":"/uploads/shared.png"})),
        )],
        collections: vec![(
            "blog".into(),
            Some(json!({"default_image":"/uploads/shared.png"})),
            vec![(
                "first".into(),
                json!({"title":"First article","image":"/uploads/shared.png"}),
            )],
        )],
        ..ReadContent::default()
    }
}

#[test]
fn loads_page_collection_item_and_settings_sources_once_for_an_entire_media_listing() {
    let content = populated_content();
    let settings = ReadSettings {
        values: vec![(
            "site_navigation".into(),
            json!({"logo":"/uploads/shared.png"}).to_string(),
        )],
        ..ReadSettings::default()
    };
    let sources = load_sources(&content, &settings).unwrap();
    assert_eq!(
        usage_for(&sources, "shared.png"),
        vec![
            MediaUsage {
                kind: "page",
                id: "home".into(),
                title: "Home (/)".into()
            },
            MediaUsage {
                kind: "collection",
                id: "blog".into(),
                title: "blog".into()
            },
            MediaUsage {
                kind: "collection_item",
                id: "blog/first".into(),
                title: "blog: First article".into()
            },
            MediaUsage {
                kind: "settings",
                id: "site_navigation".into(),
                title: "Site navigation".into()
            },
        ]
    );
    assert!(usage_for(&sources, "unused.png").is_empty());
    assert!(usage_for(&sources, "another.png").is_empty());
    assert_eq!(
        *content.calls.lock().unwrap(),
        vec![
            "list_pages",
            "get_page",
            "list_collections",
            "get_collection",
            "list_collection_items"
        ]
    );
    assert_eq!(settings.reads.load(Ordering::Relaxed), 1);
}

#[test]
fn source_titles_fall_back_to_routes_names_or_ids_and_deleted_content_is_skipped() {
    let reference = json!({"image":"/uploads/shared.png"});
    let content = ReadContent {
        pages: vec![
            (
                "empty-title".into(),
                "/empty".into(),
                Some("".into()),
                Some(reference.clone()),
            ),
            (
                "no-title".into(),
                "/untitled".into(),
                None,
                Some(reference.clone()),
            ),
            (
                "deleted".into(),
                "/deleted".into(),
                Some("Deleted".into()),
                None,
            ),
        ],
        collections: vec![
            (
                "people".into(),
                None,
                vec![
                    (
                        "named".into(),
                        json!({"name":"Team member","image":"/uploads/shared.png"}),
                    ),
                    ("unnamed".into(), reference.clone()),
                ],
            ),
            ("empty".into(), None, vec![]),
        ],
        ..ReadContent::default()
    };
    let sources = load_sources(&content, &ReadSettings::default()).unwrap();
    let usages = usage_for(&sources, "shared.png");
    assert_eq!(
        usages
            .iter()
            .map(|usage| usage.title.as_str())
            .collect::<Vec<_>>(),
        vec![
            "/empty",
            "/untitled",
            "people: Team member",
            "people: unnamed"
        ]
    );
    assert!(!usages.iter().any(|usage| usage.id == "deleted"));
}

#[test]
fn settings_sources_include_known_labels_unknown_keys_and_non_json_authored_content() {
    let settings = ReadSettings {
        values: vec![
            (
                "site_navigation".into(),
                json!({"logo":"/uploads/shared.png"}).to_string(),
            ),
            (
                "site_footer_block".into(),
                json!({"logo":"/uploads/shared.png"}).to_string(),
            ),
            (
                "plugin.seo.settings".into(),
                json!({"social_image":"/uploads/shared.png"}).to_string(),
            ),
            (
                "site.identity".into(),
                json!({"favicon":"/uploads/shared.png"}).to_string(),
            ),
            (
                "custom.css".into(),
                "background:url('/uploads/shared.png')".into(),
            ),
        ],
        ..ReadSettings::default()
    };
    let sources = load_sources(&ReadContent::default(), &settings).unwrap();
    let usages = usage_for(&sources, "shared.png");
    assert_eq!(
        usages
            .iter()
            .map(|usage| usage.title.as_str())
            .collect::<Vec<_>>(),
        vec![
            "Site navigation",
            "Site footer",
            "SEO settings",
            "Site identity",
            "custom.css"
        ]
    );
    assert!(usages.iter().all(|usage| usage.kind == "settings"));
}

#[test]
fn every_content_read_failure_is_returned_instead_of_reporting_images_as_unused() {
    for method in [
        "list_pages",
        "get_page",
        "list_collections",
        "get_collection",
        "list_collection_items",
    ] {
        let content = ReadContent {
            fail_at: method,
            ..populated_content()
        };
        let settings = ReadSettings::default();
        let error = load_sources(&content, &settings)
            .err()
            .expect("A failed content read must fail source loading");
        assert_eq!(error.to_string(), format!("{method} is unavailable"));
        assert_eq!(settings.reads.load(Ordering::Relaxed), 0);
    }
    let settings = ReadSettings {
        fail: true,
        ..ReadSettings::default()
    };
    let error = load_sources(&populated_content(), &settings)
        .err()
        .expect("A failed settings read must fail source loading");
    assert_eq!(error.to_string(), "list_settings is unavailable");
}
