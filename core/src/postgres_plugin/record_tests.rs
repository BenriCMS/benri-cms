use super::*;
use serde_json::json;

#[test]
fn inserting_records_applies_defaults_without_replacing_saved_values() {
    let schema = json!({"columns":[{"name":"title","required":true,"default":"Untitled"},{"name":"count","type":"integer","default":10},{"name":"enabled","type":"boolean","default":true},{"type":"text"}]});
    let value = prepared_record(
        &json!({"count":0,"enabled":false,"extra":"kept"}),
        &schema,
        true,
    )
    .unwrap();
    assert_eq!(
        value,
        json!({"title":"Untitled","count":0,"enabled":false,"extra":"kept"})
    );
    assert_eq!(
        prepared_record(&json!({}), &schema, false).unwrap(),
        json!({})
    );
    assert!(prepared_record(&json!([]), &schema, true).is_err());
}

#[test]
fn required_and_typed_plugin_fields_reject_invalid_values() {
    for (kind, valid, invalid) in [
        ("integer", json!(3), json!(1.5)),
        ("int", json!(0), json!("0")),
        ("real", json!(1.5), json!("1.5")),
        ("float", json!(2), json!(false)),
        ("number", json!(2.5), json!([])),
        ("boolean", json!(false), json!(0)),
        ("bool", json!(true), json!("true")),
        ("json", json!({}), json!([])),
        ("object", json!({"a":1}), json!("{}")),
        ("array", json!([]), json!({})),
        ("blob", json!("data"), json!(4)),
        ("binary", json!("data"), json!(false)),
        ("text", json!(""), json!(1)),
    ] {
        let schema = json!({"columns":[{"name":"field","type":kind,"required":true}]});
        assert!(
            prepared_record(&json!({"field":valid}), &schema, true).is_ok(),
            "{kind}"
        );
        assert!(
            prepared_record(&json!({"field":invalid}), &schema, true).is_err(),
            "{kind}"
        );
        assert!(
            prepared_record(&json!({}), &schema, true).is_err(),
            "{kind}"
        );
        assert!(
            prepared_record(&json!({"field":null}), &schema, true).is_err(),
            "{kind}"
        );
        assert!(
            prepared_record(&json!({}), &schema, false).is_ok(),
            "{kind}"
        );
    }
}

#[test]
fn publication_sets_a_timestamp_once_and_clears_it_when_returning_to_draft() {
    let published = prepared_record(&json!({"status":"published"}), &json!({}), true).unwrap();
    assert!(
        chrono::DateTime::parse_from_rfc3339(published["published_at"].as_str().unwrap()).is_ok()
    );
    let saved = json!({"status":"published","published_at":"2026-01-02T03:04:05Z"});
    assert_eq!(prepared_record(&saved, &json!({}), false).unwrap(), saved);
    let scheduled = json!({"status":"scheduled","published_at":"2027-01-02T03:04:05Z"});
    assert_eq!(
        prepared_record(&scheduled, &json!({}), false).unwrap(),
        scheduled
    );
    assert_eq!(
        prepared_record(
            &json!({"status":"draft","published_at":"old"}),
            &json!({}),
            false
        )
        .unwrap()["published_at"],
        Value::Null
    );
}

#[test]
fn filter_values_and_field_names_are_bound_instead_of_interpolated() {
    let query = json!({"id":"x' OR 1=1--", "where":{"title":"injected value","bad-field":"ignored","id":"other"},"where_in":{"status":["draft","published"],"empty":[],"bad":null},"where_lte":{"published_at":"$now","count":5}});
    let mut builder = sqlx::QueryBuilder::<sqlx::Postgres>::new("SELECT id FROM items WHERE true");
    push_filters(&mut builder, query.as_object().unwrap());
    let sql = builder.sql();
    assert!(sql.contains("AND id = $1"));
    assert!(sql.contains(" IN ("));
    assert!(sql.contains(" <= "));
    for value in [
        "OR 1=1",
        "injected value",
        "bad-field",
        "published_at",
        "draft",
        "$now",
    ] {
        assert!(!sql.contains(value), "{sql}");
    }
    let mut empty = sqlx::QueryBuilder::<sqlx::Postgres>::new("SELECT 1");
    let empty_query = json!({"id":42,"where_in":{"status":[]}});
    push_filters(&mut empty, empty_query.as_object().unwrap());
    assert_eq!(empty.sql(), "SELECT 1");
}

#[test]
fn record_ids_override_embedded_ids_and_table_identifiers_remain_restricted() {
    assert_eq!(
        merged_record("actual".into(), json!({"id":"spoof","title":"Kept"})),
        json!({"id":"actual","title":"Kept"})
    );
    assert_eq!(
        merged_record("actual".into(), json!(null)),
        json!({"id":"actual"})
    );
    for name in ["posts", "blog_posts2", "_private"] {
        assert!(safe_name(name));
    }
    for name in [
        "",
        "posts;DROP TABLE users",
        "posts--",
        "public.posts",
        "pósts",
        "a b",
    ] {
        assert!(!safe_name(name));
    }
}
