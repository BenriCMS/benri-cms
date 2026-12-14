use super::*;
use crate::{auth::AuthUser, builtin_tests::Fixture, content_repository::{ContentRepository, SitemapPageRecord}, plugin_repository::PluginRepository};
use std::{collections::BTreeMap, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}};
use axum::extract::Extension;

#[derive(Default)]
struct Content {
    pages: Mutex<BTreeMap<String, (String, Value)>>,
    schemas: Mutex<BTreeMap<String, Value>>,
    items: Mutex<BTreeMap<(String, String), Value>>,
    fail: AtomicBool,
    race: AtomicBool,
}
impl Content {
    fn check(&self) -> anyhow::Result<()> {
        if self.fail.load(Ordering::Relaxed) { anyhow::bail!("Content repository unavailable"); }
        Ok(())
    }
}
impl ContentRepository for Content {
    fn create_page(&self, id: &str, path: &str, layout: &Value) -> anyhow::Result<()> { self.check()?; self.pages.lock().unwrap().insert(id.into(), (path.into(), layout.clone())); Ok(()) }
    fn get_page(&self, id: &str) -> anyhow::Result<Option<(String, Value)>> { self.check()?; Ok(self.pages.lock().unwrap().get(id).cloned()) }
    fn get_page_by_path(&self, path: &str) -> anyhow::Result<Option<(String, Value)>> { self.check()?; Ok(self.pages.lock().unwrap().iter().find(|(_, (saved, _))| saved == path).map(|(id, (_, layout))| (id.clone(), layout.clone()))) }
    fn list_pages(&self) -> anyhow::Result<Vec<(String, String, Option<String>)>> { self.check()?; Ok(self.pages.lock().unwrap().iter().map(|(id, (path, layout))| (id.clone(), path.clone(), layout["title"].as_str().map(str::to_string))).collect()) }
    fn list_pages_paginated(&self, limit: Option<u32>, offset: Option<u32>) -> anyhow::Result<Vec<(String, String, Option<String>)>> { Ok(self.list_pages()?.into_iter().skip(offset.unwrap_or(0) as usize).take(limit.unwrap_or(u32::MAX) as usize).collect()) }
    fn count_pages(&self) -> anyhow::Result<u64> { self.check()?; Ok(self.pages.lock().unwrap().len() as u64) }
    fn list_sitemap_pages(&self, limit: u32, offset: u32) -> anyhow::Result<Vec<SitemapPageRecord>> { Ok(self.list_pages_paginated(Some(limit),Some(offset))?.into_iter().map(|(_,path,_)| SitemapPageRecord { path, seo: None, updated_at: 0 }).collect()) }
    fn update_page(&self, id: &str, layout: &Value) -> anyhow::Result<()> { self.update_page_full(id,None,layout)?; Ok(()) }
    fn update_page_full(&self, id: &str, path: Option<&str>, layout: &Value) -> anyhow::Result<u64> { self.check()?; let mut pages=self.pages.lock().unwrap(); let Some(saved)=pages.get_mut(id) else {return Ok(0)}; if let Some(path)=path {saved.0=path.into();} saved.1=layout.clone(); Ok(1) }
    fn update_page_preserving_site_elements(&self, id: &str, path: Option<&str>, layout: &Value, expected: Option<&Value>) -> anyhow::Result<u64> {
        if self.race.load(Ordering::Relaxed) { return Err(crate::content_repository::ProtectedSiteElementsChanged.into()); }
        let saved=self.get_page(id)?;
        if saved.as_ref().and_then(|(_,layout)| layout.pointer("/localization/site_elements")) != expected { return Err(crate::content_repository::ProtectedSiteElementsChanged.into()); }
        self.update_page_full(id,path,layout)
    }
    fn delete_page(&self, id: &str) -> anyhow::Result<()> { self.check()?; self.pages.lock().unwrap().remove(id); Ok(()) }
    fn create_collection(&self, name: &str, schema: &Value) -> anyhow::Result<()> { self.check()?; self.schemas.lock().unwrap().insert(name.into(),schema.clone()); Ok(()) }
    fn get_collection(&self, name: &str) -> anyhow::Result<Option<Value>> { self.check()?; Ok(self.schemas.lock().unwrap().get(name).cloned()) }
    fn list_collections(&self) -> anyhow::Result<Vec<String>> { self.check()?; Ok(self.schemas.lock().unwrap().keys().cloned().collect()) }
    fn create_collection_item(&self, id: &str, name: &str, data: &Value) -> anyhow::Result<()> { self.check()?; self.items.lock().unwrap().insert((name.into(),id.into()),data.clone()); Ok(()) }
    fn get_collection_item(&self, name: &str, id: &str) -> anyhow::Result<Option<Value>> { self.check()?; Ok(self.items.lock().unwrap().get(&(name.into(),id.into())).cloned()) }
    fn list_collection_items(&self, name: &str) -> anyhow::Result<Vec<(String, Value)>> { self.check()?; Ok(self.items.lock().unwrap().iter().filter(|((collection,_),_)| collection==name).map(|((_,id),data)| (id.clone(),data.clone())).collect()) }
    fn list_collection_items_paginated(&self, name: &str, limit: Option<u32>, offset: Option<u32>) -> anyhow::Result<Vec<(String, Value)>> { Ok(self.list_collection_items(name)?.into_iter().skip(offset.unwrap_or(0) as usize).take(limit.unwrap_or(u32::MAX) as usize).collect()) }
    fn count_collection_items(&self, name: &str) -> anyhow::Result<u64> { Ok(self.list_collection_items(name)?.len() as u64) }
    fn update_collection_item(&self, name: &str, id: &str, data: &Value) -> anyhow::Result<()> { self.create_collection_item(id,name,data) }
    fn delete_collection_item(&self, name: &str, id: &str) -> anyhow::Result<()> { self.check()?; self.items.lock().unwrap().remove(&(name.into(),id.into())); Ok(()) }
}

macro_rules! unused_plugin_methods {
    ($(fn $name:ident($($arg:ident: $arg_type:ty),*) -> $result:ty;)*) => {
        $(fn $name(&self, $($arg: $arg_type),*) -> $result { panic!("Unexpected plugin repository call: {}", stringify!($name)) })*
    };
}
#[derive(Default)]
struct Plugins { items: Mutex<BTreeMap<String, Value>>, fail: AtomicBool }
#[allow(unused_variables)]
impl PluginRepository for Plugins {
    fn get_table_owner(&self, name: &str) -> anyhow::Result<Option<String>> { if self.fail.load(Ordering::Relaxed) { anyhow::bail!("Plugin repository unavailable"); } Ok((name=="plugin_items").then(|| "fixture-plugin".into())) }
    fn insert_plugin_table(&self, owner: &str, name: &str, id: &str, data: &Value) -> anyhow::Result<()> { assert_eq!(owner,"fixture-plugin"); assert_eq!(name,"plugin_items"); self.items.lock().unwrap().insert(id.into(),data.clone()); Ok(()) }
    fn update_plugin_table(&self, owner: &str, name: &str, id: &str, data: &Value) -> anyhow::Result<bool> { self.insert_plugin_table(owner,name,id,data)?; Ok(true) }
    fn delete_plugin_table(&self, owner: &str, name: &str, id: &str) -> anyhow::Result<bool> { assert_eq!(owner,"fixture-plugin"); assert_eq!(name,"plugin_items"); Ok(self.items.lock().unwrap().remove(id).is_some()) }
    fn list_plugin_table_items_paginated(&self, name: &str, limit: Option<u32>, offset: Option<u32>) -> anyhow::Result<Vec<(String, Value)>> { assert_eq!(name,"plugin_items"); Ok(self.items.lock().unwrap().iter().skip(offset.unwrap_or(0) as usize).take(limit.unwrap_or(u32::MAX) as usize).map(|(id,data)| (id.clone(),data.clone())).collect()) }
    fn count_plugin_table_items(&self, name: &str) -> anyhow::Result<u64> { assert_eq!(name,"plugin_items"); Ok(self.items.lock().unwrap().len() as u64) }
    unused_plugin_methods! {
        fn register_plugin(id: &str, name: &str, version: &str, wasm_path: &str, metadata: &Value, schema: &Value, ui_config: &Value) -> anyhow::Result<()>;
        fn get_plugin(id: &str) -> anyhow::Result<Option<(String,Value,Value,Value)>>;
        fn list_plugins() -> anyhow::Result<Vec<(String,String,String)>>;
        fn is_table_owned_by_plugin(plugin_id: &str, name: &str) -> anyhow::Result<bool>;
        fn get_plugin_table_schemas(plugin_id: &str) -> anyhow::Result<HashMap<String,Value>>;
        fn ensure_plugin_table(plugin_id: &str, schema: &str) -> anyhow::Result<bool>;
        fn insert_plugin_record(plugin_id: &str, name: &str, data: &Value) -> anyhow::Result<String>;
        fn find_plugin_records(plugin_id: &str, name: &str, query: &Value) -> anyhow::Result<Vec<Value>>;
        fn count_plugin_records(plugin_id: &str, name: &str, query: &Value) -> anyhow::Result<u64>;
        fn find_plugin_record_by_id(plugin_id: &str, name: &str, id: &str) -> anyhow::Result<Option<Value>>;
        fn update_plugin_record(plugin_id: &str, name: &str, id: &str, data: &Value) -> anyhow::Result<bool>;
        fn delete_plugin_record(plugin_id: &str, name: &str, id: &str) -> anyhow::Result<bool>;
    }
}
fn state(fixture: &Fixture) -> (AppState, Arc<Content>, Arc<Plugins>) {
    let (mut state,_)=crate::test_support::state(fixture);
    let content=Arc::new(Content::default()); let plugins=Arc::new(Plugins::default());
    state.content_db=content.clone(); state.plugin_db=plugins.clone();
    state.route_matcher=Arc::new(crate::routing::RouteMatcher::new(content.clone()));
    (state,content,plugins)
}
fn user(id: &str, role: &str) -> Extension<AuthUser> { Extension(AuthUser { id:id.into(),email:format!("{id}@example.test"),role:role.into() }) }

#[tokio::test]
async fn pages_create_update_list_get_and_delete_preserve_saved_documents() {
    let fixture=Fixture::new(json!({})).await; let (state,content,_)=state(&fixture);
    let layout=json!({"title":"Original","root":{"id":"root","type":"container","children":[]}});
    let saved=create_page(State(state.clone()),user("admin","admin"),Json(json!({"id":"one","path":"/original","layout":layout}))).await.unwrap().0;
    assert_eq!(saved,json!({"id":"one","path":"/original"}));
    assert_eq!(get_page(State(state.clone()),Path("one".into())).await.unwrap().0["layout"],layout);
    let updated=json!({"title":"Updated","root":{"id":"root","type":"container","children":[]}});
    let _=update_page(State(state.clone()),user("editor","editor"),Path("one".into()),Json(json!({"path":"/updated","layout":updated}))).await.unwrap();
    assert_eq!(content.get_page("one").unwrap(),Some(("/updated".into(),updated.clone())));
    let listed=list_pages(State(state.clone()),Query(PaginationParams { limit:Some(1),offset:None })).await.unwrap().0;
    assert_eq!(listed,json!({"items":[{"id":"one","path":"/updated","title":"Updated"}],"total":1,"limit":1,"offset":0}));
    assert_eq!(delete_page(State(state.clone()),Path("one".into())).await.unwrap(),StatusCode::NO_CONTENT);
    assert_eq!(get_page(State(state),Path("one".into())).await.unwrap_err(),StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn page_validation_rejects_bad_metadata_and_editor_changes_to_shared_elements() {
    let fixture=Fixture::new(json!({})).await; let (state,content,_)=state(&fixture);
    for payload in [json!({}),json!({"id":"one"}),json!({"id":"one","path":"/one"}),json!({"id":"one","path":"/one","layout":{"browser_title":4}}),json!({"id":"one","path":"/one","layout":{"seo":{"index":"yes"}}}),json!({"id":"one","path":"/one","layout":{"appearance":{"default_mode":"invalid"}}})] {
        assert_eq!(create_page(State(state.clone()),user("editor","editor"),Json(payload)).await.unwrap_err(),StatusCode::BAD_REQUEST);
    }
    let protected=json!({"title":"Saved","localization":{"site_elements":{"navigation":{"logo_text":"Brand"}}}});
    assert_eq!(create_page(State(state.clone()),user("editor","editor"),Json(json!({"id":"one","path":"/one","layout":protected}))).await.unwrap_err(),StatusCode::FORBIDDEN);
    content.create_page("one","/one",&protected).unwrap();
    assert_eq!(update_page(State(state.clone()),user("editor","editor"),Path("one".into()),Json(json!({"layout":{"title":"Removed protected data"}}))).await.unwrap_err(),StatusCode::FORBIDDEN);
    let _=update_page(State(state.clone()),user("admin","admin"),Path("one".into()),Json(json!({"layout":{"title":"Admin change"}}))).await.unwrap();
    assert_eq!(content.get_page("one").unwrap().unwrap().1,json!({"title":"Admin change"}));
    content.race.store(true,Ordering::Relaxed);
    assert_eq!(update_page(State(state.clone()),user("editor","editor"),Path("one".into()),Json(json!({"layout":{"title":"Lost update"}}))).await.unwrap_err(),StatusCode::CONFLICT);
    assert_eq!(update_page(State(state.clone()),user("admin","admin"),Path("missing".into()),Json(json!({"layout":{}}))).await.unwrap_err(),StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn page_order_is_validated_and_scoped_to_the_current_user() {
    let fixture=Fixture::new(json!({})).await; let (state,content,_)=state(&fixture);
    content.create_page("one","/one",&json!({})).unwrap();content.create_page("two","/two",&json!({})).unwrap();
    assert_eq!(get_page_order(State(state.clone()),user("alice","admin")).await.unwrap().0,Vec::<String>::new());
    for order in [vec!["missing".into()],vec!["one".into(),"one".into()]] { assert_eq!(put_page_order(State(state.clone()),user("alice","admin"),Json(order)).await.unwrap_err(),StatusCode::BAD_REQUEST); }
    assert_eq!(put_page_order(State(state.clone()),user("alice","admin"),Json(vec!["two".into(),"one".into()])).await.unwrap(),StatusCode::NO_CONTENT);
    assert_eq!(get_page_order(State(state.clone()),user("alice","admin")).await.unwrap().0,vec!["two","one"]);
    assert!(get_page_order(State(state.clone()),user("bob","editor")).await.unwrap().0.is_empty());
    let listed=list_pages(State(state),Query(PaginationParams { limit:Some(1),offset:Some(1) })).await.unwrap().0;
    assert_eq!(listed["total"],2);assert_eq!(listed["items"][0]["id"],"two");
}

#[tokio::test]
async fn normal_collections_round_trip_schema_items_and_pagination() {
    let fixture=Fixture::new(json!({})).await; let (state,_,_)=state(&fixture);
    let schema=json!({"type":"object","properties":{"title":{"type":"string"}}});
    let saved=create_collection(State(state.clone()),Json(json!({"name":"articles","schema":schema}))).await.unwrap().0;
    assert_eq!(saved,json!({"name":"articles","schema":schema}));
    assert_eq!(get_collection(State(state.clone()),Path("articles".into())).await.unwrap().0,saved);
    assert_eq!(list_collections(State(state.clone())).await.unwrap().0,json!(["articles"]));
    assert_eq!(create_collection(State(state.clone()),Json(json!({"name":"articles","schema":{}}))).await.unwrap_err(),StatusCode::CONFLICT);
    for (id,title) in [("one","First"),("two","Second")] { let _=create_collection_item(State(state.clone()),Path("articles".into()),Json(json!({"id":id,"data":{"title":title}}))).await.unwrap(); }
    let listed=list_collection_items(State(state.clone()),Path("articles".into()),Query(PaginationParams { limit:Some(1),offset:Some(1) })).await.unwrap().0;
    assert_eq!(listed,json!({"items":[{"id":"two","data":{"title":"Second"}}],"total":2,"limit":1,"offset":1}));
    let _=update_collection_item(State(state.clone()),Path(("articles".into(),"one".into())),Json(json!({"data":{"title":"Edited"}}))).await.unwrap();
    assert_eq!(get_collection_item(State(state.clone()),Path(("articles".into(),"one".into()))).await.unwrap().0["data"],json!({"title":"Edited"}));
    assert_eq!(delete_collection_item(State(state.clone()),Path(("articles".into(),"one".into()))).await.unwrap(),StatusCode::NO_CONTENT);
    assert_eq!(get_collection_item(State(state),Path(("articles".into(),"one".into()))).await.unwrap_err(),StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn plugin_owned_collection_operations_dispatch_to_the_owner_repository() {
    let fixture=Fixture::new(json!({})).await; let (state,content,plugins)=state(&fixture);
    assert_eq!(create_collection(State(state.clone()),Json(json!({"name":"plugin_items","schema":{}}))).await.unwrap_err(),StatusCode::CONFLICT);
    let _=create_collection_item(State(state.clone()),Path("plugin_items".into()),Json(json!({"id":"one","data":{"title":"Created"}}))).await.unwrap();
    let _=update_collection_item(State(state.clone()),Path(("plugin_items".into(),"one".into())),Json(json!({"data":{"title":"Updated"}}))).await.unwrap();
    assert_eq!(plugins.items.lock().unwrap().get("one"),Some(&json!({"title":"Updated"})));
    assert!(content.items.lock().unwrap().is_empty());
    let listed=list_collection_items(State(state.clone()),Path("plugin_items".into()),Query(PaginationParams::default())).await.unwrap().0;
    assert_eq!(listed["total"],1);assert_eq!(listed["items"][0]["data"]["title"],"Updated");
    assert_eq!(delete_collection_item(State(state.clone()),Path(("plugin_items".into(),"one".into()))).await.unwrap(),StatusCode::NO_CONTENT);
    assert!(plugins.items.lock().unwrap().is_empty());
}

#[tokio::test]
async fn content_handlers_report_bad_requests_missing_records_and_storage_failures() {
    let fixture=Fixture::new(json!({})).await; let (state,content,plugins)=state(&fixture);
    for name in ["", "BadName", "bad-name", "bad name"] { assert_eq!(create_collection(State(state.clone()),Json(json!({"name":name,"schema":{}}))).await.unwrap_err(),StatusCode::BAD_REQUEST); }
    assert_eq!(create_collection_item(State(state.clone()),Path("articles".into()),Json(json!({"data":{}}))).await.unwrap_err(),StatusCode::BAD_REQUEST);
    assert_eq!(update_collection_item(State(state.clone()),Path(("articles".into(),"one".into())),Json(json!({}))).await.unwrap_err(),StatusCode::BAD_REQUEST);
    assert_eq!(get_collection(State(state.clone()),Path("missing".into())).await.unwrap_err(),StatusCode::NOT_FOUND);
    content.fail.store(true,Ordering::Relaxed);
    assert_eq!(get_page(State(state.clone()),Path("one".into())).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(list_pages(State(state.clone()),Query(PaginationParams::default())).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(delete_page(State(state.clone()),Path("one".into())).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(list_collections(State(state.clone())).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(get_collection(State(state.clone()),Path("articles".into())).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(create_collection_item(State(state.clone()),Path("articles".into()),Json(json!({"id":"one","data":{}}))).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(update_collection_item(State(state.clone()),Path(("articles".into(),"one".into())),Json(json!({"data":{}}))).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(delete_collection_item(State(state.clone()),Path(("articles".into(),"one".into()))).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    plugins.fail.store(true,Ordering::Relaxed);
    assert_eq!(list_collection_items(State(state.clone()),Path("plugin_items".into()),Query(PaginationParams::default())).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(create_collection_item(State(state.clone()),Path("plugin_items".into()),Json(json!({"id":"one","data":{}}))).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(update_collection_item(State(state.clone()),Path(("plugin_items".into(),"one".into())),Json(json!({"data":{}}))).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
    assert_eq!(delete_collection_item(State(state),Path(("plugin_items".into(),"one".into()))).await.unwrap_err(),StatusCode::INTERNAL_SERVER_ERROR);
}

#[tokio::test]
async fn media_listing_and_deletion_recheck_usage_and_ignore_non_image_files() {
    let fixture=Fixture::new(json!({})).await; let (state,content,_)=state(&fixture);
    tokio::fs::create_dir_all(&*state.uploads_dir).await.unwrap();
    for name in ["used.png","unused.png","font.woff2","document.txt"] { tokio::fs::write(state.uploads_dir.join(name),b"fixture").await.unwrap(); }
    tokio::fs::create_dir(state.uploads_dir.join("directory.png")).await.unwrap();
    content.create_page("one","/one",&json!({"image":"/uploads/used.png"})).unwrap();
    let listed=list_media(State(state.clone())).await.unwrap().0;
    assert_eq!(listed["items"].as_array().unwrap().len(),2);
    let used=listed["items"].as_array().unwrap().iter().find(|item|item["filename"]=="used.png").unwrap();
    assert_eq!(used["usage"][0]["id"],"one");
    let error=delete_media(State(state.clone()),Path("used.png".into())).await.unwrap_err();
    assert_eq!(error.0,StatusCode::CONFLICT);assert_eq!(error.1.0["usage"][0]["id"],"one");
    assert_eq!(delete_media(State(state.clone()),Path("unused.png".into())).await.unwrap(),StatusCode::NO_CONTENT);
    assert!(!state.uploads_dir.join("unused.png").exists());
    assert_eq!(delete_media(State(state.clone()),Path("unused.png".into())).await.unwrap(),StatusCode::NO_CONTENT);
    for name in ["../used.png","font.woff2","directory.png"] { assert_eq!(delete_media(State(state.clone()),Path(name.into())).await.unwrap_err().0,StatusCode::BAD_REQUEST); }
    content.fail.store(true,Ordering::Relaxed);
    assert_eq!(delete_media(State(state.clone()),Path("used.png".into())).await.unwrap_err().0,StatusCode::INTERNAL_SERVER_ERROR);
    assert!(state.uploads_dir.join("used.png").exists());
}
