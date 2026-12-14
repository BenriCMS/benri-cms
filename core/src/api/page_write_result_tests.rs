use super::*;

#[test]
fn save_success_requires_an_affected_row_and_conflicts_are_distinct() {
    assert_eq!(page_write_result(Ok(1)), Ok(()));
    assert_eq!(page_write_result(Ok(0)), Err(StatusCode::NOT_FOUND));
    assert_eq!(
        page_write_result(Err(crate::settings_repository::StaleSitePalette.into())),
        Err(StatusCode::CONFLICT)
    );
    assert_eq!(
        page_write_result(Err(
            crate::content_repository::ProtectedSiteElementsChanged.into()
        )),
        Err(StatusCode::CONFLICT)
    );
    assert_eq!(
        page_write_result(Err(anyhow::anyhow!("database unavailable"))),
        Err(StatusCode::INTERNAL_SERVER_ERROR)
    );
}
