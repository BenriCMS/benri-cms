use super::*;

#[test]
fn save_success_requires_an_affected_row_and_conflicts_are_distinct() {
    assert_eq!(page_write_result(Ok(1)), Ok(()));
    assert_eq!(page_write_result(Ok(0)), Err(StatusCode::NOT_FOUND));
    assert_eq!(page_write_result(Err(crate::content_repository::ProtectedSiteElementsChanged.into())), Err(StatusCode::CONFLICT));
    assert_eq!(page_write_result(Err(anyhow::anyhow!("database unavailable"))), Err(StatusCode::INTERNAL_SERVER_ERROR));
}

#[test]
fn revisions_default_legacy_requests_to_zero_and_reject_invalid_values() {
    assert_eq!(request_palette_revision(&json!({})), Ok(0));
    assert_eq!(request_palette_revision(&json!({"palette_revision": 7})), Ok(7));
    for value in [json!(-1), json!(1.5), json!("7"), Value::Null] {
        assert_eq!(request_palette_revision(&json!({"palette_revision": value})), Err(StatusCode::BAD_REQUEST));
    }
    assert_eq!(page_write_result(Err(crate::settings_repository::PaletteChanged.into())), Err(StatusCode::CONFLICT));
}
