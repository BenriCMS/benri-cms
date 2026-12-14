use super::*;

#[test]
fn builder_schema_maps_database_types_and_preserves_editing_constraints() {
    let raw = json!({"display_name":"Stored name","editor":"blog","features":["drafts",5],"columns":[
        {"name":"post_title","type":"text","required":true,"description":"Title","default":"New","minimum":1,"maximum":10,"enum":["New","Saved"]},
        {"name":"count","type":"int"},{"name":"price","type":"float"},{"name":"enabled","type":"bool"},{"name":"metadata","type":"json"},{"name":"tags","type":"array"},{"name":"created_at","type":"timestamp","title":"Created"},{"type":"text"},{"name":""}
    ]});
    let schema = builder_schema(&raw, Some("Explicit name"));
    assert_eq!(schema["title"], "Explicit name");
    assert_eq!(schema["x-editor"], "blog");
    for (field, kind) in [
        ("post_title", "string"),
        ("count", "integer"),
        ("price", "number"),
        ("enabled", "boolean"),
        ("metadata", "object"),
        ("tags", "array"),
    ] {
        assert_eq!(schema["properties"][field]["type"], kind);
    }
    assert_eq!(schema["properties"]["post_title"]["title"], "Post Title");
    for key in ["description", "default", "minimum", "maximum", "enum"] {
        assert_eq!(
            schema["properties"]["post_title"][key],
            raw["columns"][0][key]
        );
    }
    assert_eq!(schema["properties"]["created_at"]["format"], "date-time");
    assert_eq!(schema["properties"]["created_at"]["title"], "Created");
    assert_eq!(schema["required"], json!(["post_title"]));
    assert_eq!(
        schema["order"],
        json!([
            "post_title",
            "count",
            "price",
            "enabled",
            "metadata",
            "tags",
            "created_at",
            "status"
        ])
    );
    assert_eq!(schema["properties"]["status"]["default"], "draft");
    assert_eq!(schema["properties"]["status"]["ui:widget"], "status-toggle");
}

#[test]
fn builder_schema_handles_absent_columns_and_uses_stored_or_default_title() {
    assert_eq!(
        builder_schema(&json!({"display_name":"Stored"}), None)["title"],
        "Stored"
    );
    let empty = builder_schema(&json!({}), None);
    assert_eq!(empty["title"], "Data");
    assert_eq!(empty["properties"], json!({}));
    assert_eq!(empty["required"], json!([]));
    assert_eq!(empty["order"], json!([]));
    assert_eq!(empty["x-editor"], Value::Null);
}
