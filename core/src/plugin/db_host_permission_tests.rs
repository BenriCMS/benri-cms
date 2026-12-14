use super::*;
use core_bindings::root::component::db::Host as CoreHost;
use db_ui_bindings::root::component::db::Host as UiHost;

fn store() -> PluginStoreData {
    PluginStoreData {
        wasi_ctx: WasiCtxBuilder::new().build(),
        table: ResourceTable::new(),
        plugin_db: Arc::new(crate::builtin_tests::NoPluginDatabase),
        plugin_id: "reader".into(),
        owned_tables: HashSet::from(["owned".into()]),
        readable_tables: HashSet::from(["dependency".into()]),
    }
}

#[test]
fn permission_denials_stop_database_calls_in_both_guest_interfaces() {
    let mut state = store();
    for result in [
        CoreHost::ensure_table(&mut state, json!({"name":"foreign"}).to_string())
            .unwrap()
            .map(|_| ()),
        CoreHost::insert(&mut state, "dependency".into(), "{}".into())
            .unwrap()
            .map(|_| ()),
        CoreHost::find(&mut state, "foreign".into(), "{}".into())
            .unwrap()
            .map(|_| ()),
        CoreHost::count(&mut state, "foreign".into(), "{}".into())
            .unwrap()
            .map(|_| ()),
        CoreHost::find_by_id(&mut state, "foreign".into(), "id".into())
            .unwrap()
            .map(|_| ()),
        CoreHost::update(&mut state, "dependency".into(), "id".into(), "{}".into())
            .unwrap()
            .map(|_| ()),
        CoreHost::delete(&mut state, "dependency".into(), "id".into())
            .unwrap()
            .map(|_| ()),
    ] {
        assert!(result.unwrap_err().contains("cannot"));
    }
    for result in [
        UiHost::ensure_table(&mut state, json!({"name":"foreign"}).to_string())
            .unwrap()
            .map(|_| ()),
        UiHost::insert(&mut state, "foreign".into(), "{}".into())
            .unwrap()
            .map(|_| ()),
        UiHost::find(&mut state, "foreign".into(), "{}".into())
            .unwrap()
            .map(|_| ()),
        UiHost::count(&mut state, "foreign".into(), "{}".into())
            .unwrap()
            .map(|_| ()),
        UiHost::find_by_id(&mut state, "foreign".into(), "id".into())
            .unwrap()
            .map(|_| ()),
        UiHost::update(&mut state, "foreign".into(), "id".into(), "{}".into())
            .unwrap()
            .map(|_| ()),
        UiHost::delete(&mut state, "foreign".into(), "id".into())
            .unwrap()
            .map(|_| ()),
    ] {
        assert!(result.unwrap_err().contains("cannot"));
    }
}

#[test]
fn malformed_schema_records_and_queries_fail_before_repository_access() {
    let mut state = store();
    assert!(
        CoreHost::ensure_table(&mut state, "not JSON".into())
            .unwrap()
            .unwrap_err()
            .contains("Invalid schema JSON")
    );
    assert!(
        CoreHost::ensure_table(&mut state, "{}".into())
            .unwrap()
            .unwrap_err()
            .contains("missing 'name'")
    );
    assert!(
        CoreHost::insert(&mut state, "owned".into(), "not JSON".into())
            .unwrap()
            .unwrap_err()
            .contains("Invalid JSON data")
    );
    assert!(
        CoreHost::update(&mut state, "owned".into(), "id".into(), "not JSON".into())
            .unwrap()
            .unwrap_err()
            .contains("Invalid JSON data")
    );
    for table in ["owned", "dependency"] {
        assert!(
            CoreHost::find(&mut state, table.into(), "not JSON".into())
                .unwrap()
                .unwrap_err()
                .contains("Invalid JSON query")
        );
        assert!(
            CoreHost::count(&mut state, table.into(), "not JSON".into())
                .unwrap()
                .unwrap_err()
                .contains("Invalid JSON query")
        );
    }
}

#[derive(Default)]
struct RecordingDatabase {
    calls: std::sync::Mutex<Vec<(String, String, String, Value)>>,
    fail: std::sync::atomic::AtomicBool,
}
impl RecordingDatabase {
    fn record(&self, method: &str, owner: &str, table: &str, payload: Value) -> anyhow::Result<()> {
        if self.fail.load(std::sync::atomic::Ordering::Relaxed) {
            anyhow::bail!("Repository failure");
        }
        self.calls
            .lock()
            .unwrap()
            .push((method.into(), owner.into(), table.into(), payload));
        Ok(())
    }
}
macro_rules! unexpected_methods {
    ($(fn $name:ident($($arg:ident: $arg_type:ty),*) -> $result:ty;)*) => {
        $(fn $name(&self, $($arg: $arg_type),*) -> $result { panic!("Unexpected repository call: {}", stringify!($name)) })*
    };
}
#[allow(unused_variables)]
impl PluginRepository for RecordingDatabase {
    fn ensure_plugin_table(&self, owner: &str, schema: &str) -> anyhow::Result<bool> {
        self.record("ensure", owner, "owned", serde_json::from_str(schema)?)?;
        Ok(true)
    }
    fn insert_plugin_record(
        &self,
        owner: &str,
        table: &str,
        data: &Value,
    ) -> anyhow::Result<String> {
        self.record("insert", owner, table, data.clone())?;
        Ok("record-1".into())
    }
    fn find_plugin_records(
        &self,
        owner: &str,
        table: &str,
        query: &Value,
    ) -> anyhow::Result<Vec<Value>> {
        self.record("find", owner, table, query.clone())?;
        Ok(vec![json!({"id":"record-1","title":"Saved"})])
    }
    fn count_plugin_records(&self, owner: &str, table: &str, query: &Value) -> anyhow::Result<u64> {
        self.record("count", owner, table, query.clone())?;
        Ok(1)
    }
    fn find_plugin_record_by_id(
        &self,
        owner: &str,
        table: &str,
        id: &str,
    ) -> anyhow::Result<Option<Value>> {
        self.record("by-id", owner, table, json!(id))?;
        Ok((id != "missing").then(|| json!({"id":id,"title":"Saved"})))
    }
    fn update_plugin_record(
        &self,
        owner: &str,
        table: &str,
        id: &str,
        data: &Value,
    ) -> anyhow::Result<bool> {
        self.record("update", owner, table, json!({"id":id,"data":data}))?;
        Ok(id != "missing")
    }
    fn delete_plugin_record(&self, owner: &str, table: &str, id: &str) -> anyhow::Result<bool> {
        self.record("delete", owner, table, json!(id))?;
        Ok(id != "missing")
    }
    unexpected_methods! {
        fn register_plugin(id: &str, name: &str, version: &str, wasm_path: &str, metadata: &Value, schema: &Value, ui_config: &Value) -> Result<()>;
        fn get_plugin(id: &str) -> Result<Option<(String, Value, Value, Value)>>;
        fn list_plugins() -> Result<Vec<(String, String, String)>>;
        fn is_table_owned_by_plugin(plugin_id: &str, table_name: &str) -> Result<bool>;
        fn get_table_owner(table_name: &str) -> Result<Option<String>>;
        fn get_plugin_table_schemas(plugin_id: &str) -> Result<HashMap<String, Value>>;
        fn insert_plugin_table(plugin_id: &str, table_name: &str, id: &str, data: &Value) -> Result<()>;
        fn update_plugin_table(plugin_id: &str, table_name: &str, id: &str, data: &Value) -> Result<bool>;
        fn delete_plugin_table(plugin_id: &str, table_name: &str, id: &str) -> Result<bool>;
        fn list_plugin_table_items_paginated(table_name: &str, limit: Option<u32>, offset: Option<u32>) -> Result<Vec<(String, Value)>>;
        fn count_plugin_table_items(table_name: &str) -> Result<u64>;
    }
}

macro_rules! verify_guest_round_trip {
    ($host:ident) => {{
        let database=Arc::new(RecordingDatabase::default());let mut state=store();state.plugin_db=database.clone();
        assert!($host::ensure_table(&mut state,json!({"name":"owned","columns":[]}).to_string()).unwrap().unwrap());
        assert_eq!($host::insert(&mut state,"owned".into(),json!({"title":"Saved"}).to_string()).unwrap().unwrap(),"record-1");
        for table in ["owned","dependency"] {
            let records=$host::find(&mut state,table.into(),json!({"where":{"title":"Saved"}}).to_string()).unwrap().unwrap();
            assert_eq!(serde_json::from_str::<Value>(&records).unwrap(),json!([{"id":"record-1","title":"Saved"}]));
            assert_eq!($host::count(&mut state,table.into(),"{}".into()).unwrap().unwrap(),1);
            let record=$host::find_by_id(&mut state,table.into(),"record-1".into()).unwrap().unwrap().unwrap();
            assert_eq!(serde_json::from_str::<Value>(&record).unwrap()["title"],"Saved");
        }
        assert!($host::find_by_id(&mut state,"owned".into(),"missing".into()).unwrap().unwrap().is_none());
        assert!($host::update(&mut state,"owned".into(),"record-1".into(),"{\"title\":\"Changed\"}".into()).unwrap().unwrap());
        assert!(!$host::update(&mut state,"owned".into(),"missing".into(),"{}".into()).unwrap().unwrap());
        assert!($host::delete(&mut state,"owned".into(),"record-1".into()).unwrap().unwrap());
        assert!(!$host::delete(&mut state,"owned".into(),"missing".into()).unwrap().unwrap());
        let calls=database.calls.lock().unwrap();
        for (_,owner,table,_) in &*calls { assert_eq!(owner,if table=="dependency" {""} else {"reader"}); }
        assert!(calls.iter().any(|(method,_,_,value)|method=="insert" && value==&json!({"title":"Saved"})));
        assert!(calls.iter().any(|(method,_,_,value)|method=="update" && value==&json!({"id":"record-1","data":{"title":"Changed"}})));
    }};
}
#[test]
fn core_guest_database_calls_preserve_payloads_and_owner_scope() {
    verify_guest_round_trip!(CoreHost);
}
#[test]
fn ui_guest_database_calls_preserve_payloads_and_owner_scope() {
    verify_guest_round_trip!(UiHost);
}

macro_rules! verify_guest_errors {
    ($host:ident) => {{
        let database = Arc::new(RecordingDatabase::default());
        database
            .fail
            .store(true, std::sync::atomic::Ordering::Relaxed);
        let mut state = store();
        state.plugin_db = database;
        let results = [
            $host::ensure_table(&mut state, "{\"name\":\"owned\"}".into())
                .unwrap()
                .map(|_| ()),
            $host::insert(&mut state, "owned".into(), "{}".into())
                .unwrap()
                .map(|_| ()),
            $host::find(&mut state, "dependency".into(), "{}".into())
                .unwrap()
                .map(|_| ()),
            $host::count(&mut state, "owned".into(), "{}".into())
                .unwrap()
                .map(|_| ()),
            $host::find_by_id(&mut state, "owned".into(), "record-1".into())
                .unwrap()
                .map(|_| ()),
            $host::update(&mut state, "owned".into(), "record-1".into(), "{}".into())
                .unwrap()
                .map(|_| ()),
            $host::delete(&mut state, "owned".into(), "record-1".into())
                .unwrap()
                .map(|_| ()),
        ];
        for result in results {
            assert_eq!(result.unwrap_err(), "Repository failure");
        }
    }};
}
#[test]
fn core_guest_gets_repository_errors_as_results_instead_of_traps() {
    verify_guest_errors!(CoreHost);
}
#[test]
fn ui_guest_gets_repository_errors_as_results_instead_of_traps() {
    verify_guest_errors!(UiHost);
}
