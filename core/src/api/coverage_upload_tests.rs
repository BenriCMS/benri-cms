use super::*;
use axum::{Router, body::to_bytes, extract::DefaultBodyLimit, http::Request, routing::post};
use tower::Service;
use crate::{builtin_tests::Fixture, settings_repository::SettingsRepository};

fn multipart_request(parts: &[(&str, &[u8])]) -> Request<Body> {
    let mut bytes = Vec::new();
    for (name, value) in parts {
        bytes.extend_from_slice(format!("--benri-test-boundary\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n").as_bytes());
        bytes.extend_from_slice(value);
        bytes.extend_from_slice(b"\r\n");
    }
    bytes.extend_from_slice(b"--benri-test-boundary--\r\n");
    Request::post("/").header(header::CONTENT_TYPE, "multipart/form-data; boundary=benri-test-boundary").body(Body::from(bytes)).unwrap()
}
async fn response_json(response: Response) -> Value {
    serde_json::from_slice(&to_bytes(response.into_body(), 1024 * 1024).await.unwrap()).unwrap()
}

#[tokio::test]
async fn media_upload_uses_detected_type_and_round_trips_original_bytes() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = crate::test_support::state(&fixture);
    tokio::fs::create_dir_all(&*state.uploads_dir).await.unwrap();
    let router = Router::new().route("/", post(upload_media)).with_state(state.clone());
    let png = b"\x89PNG\r\n\x1a\nfixture";
    let response = router.clone().call(multipart_request(&[("ignored", b"value"), ("file", png)])).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let saved = response_json(response).await;
    assert_eq!(saved["content_type"], "image/png");
    assert_eq!(saved["size"], png.len());
    let filename = saved["filename"].as_str().unwrap();
    assert!(filename.ends_with(".png"));
    assert_eq!(tokio::fs::read(state.uploads_dir.join(filename)).await.unwrap(), png);
    let served = serve_uploaded_media(State(state.clone()), Path(filename.into()), Query(crate::responsive_media::ImageQuery::default())).await.unwrap();
    assert_eq!(served.status(), StatusCode::OK);
    assert_eq!(served.headers()[header::CONTENT_TYPE], "image/png");
    assert_eq!(served.headers()[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
    assert_eq!(&to_bytes(served.into_body(), 1024).await.unwrap()[..], png);
}

#[tokio::test]
async fn media_upload_reports_empty_unsupported_missing_and_write_failures() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = crate::test_support::state(&fixture);
    let router = Router::new().route("/", post(upload_media)).with_state(state);
    for (parts, status, message) in [
        (vec![("file", &b""[..])], StatusCode::BAD_REQUEST, "The selected file is empty"),
        (vec![("file", &b"not an image"[..])], StatusCode::UNSUPPORTED_MEDIA_TYPE, "Choose a PNG"),
        (vec![("other", &b"ignored"[..])], StatusCode::BAD_REQUEST, "No image file"),
        (vec![("file", &b"GIF89a"[..])], StatusCode::INTERNAL_SERVER_ERROR, "Could not save"),
    ] {
        let response = router.clone().call(multipart_request(&parts)).await.unwrap();
        assert_eq!(response.status(), status);
        assert!(response_json(response).await["error"].as_str().unwrap().contains(message));
    }
}

#[tokio::test]
async fn upload_size_limits_return_actionable_errors_before_writing_files() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = crate::test_support::state(&fixture);
    let mut media = Router::new().route("/", post(upload_media)).layer(DefaultBodyLimit::max(32 * 1024 * 1024)).with_state(state.clone());
    let oversized_image = vec![b'x'; MAX_IMAGE_UPLOAD_BYTES + 1];
    let response = media.call(multipart_request(&[("file", &oversized_image)])).await.unwrap();
    assert_eq!(response.status(), StatusCode::PAYLOAD_TOO_LARGE);
    assert!(response_json(response).await["error"].as_str().unwrap().contains("20 MB"));
    let mut fonts = Router::new().route("/", post(upload_custom_font)).layer(DefaultBodyLimit::max(32 * 1024 * 1024)).with_state(state);
    let oversized_font = vec![b'x'; MAX_FONT_UPLOAD_BYTES + 1];
    let response = fonts.call(multipart_request(&[("file", &oversized_font)])).await.unwrap();
    assert_eq!(response.status(), StatusCode::PAYLOAD_TOO_LARGE);
    assert!(response_json(response).await["error"].as_str().unwrap().contains("10 MB"));
}

#[tokio::test]
async fn font_upload_persists_detected_format_and_replaces_the_site_font_choice() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = crate::test_support::state(&fixture);
    tokio::fs::create_dir_all(&*state.uploads_dir).await.unwrap();
    fixture.settings.set_setting(THEME_SITE_FONT_SETTING, "\"inter\"").unwrap();
    let router = Router::new().route("/", post(upload_custom_font)).with_state(state.clone());
    let font = b"wOF2fixture";
    let response = router.clone().call(multipart_request(&[("unused", b"value"), ("family", b"  Custom Family  "), ("file", font)])).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let saved = response_json(response).await;
    assert_eq!(saved["font"]["source"], "upload");
    assert_eq!(saved["font"]["family"], "Custom Family");
    assert_eq!(saved["font"]["format"], "woff2");
    assert_eq!(saved["content_type"], "font/woff2");
    let filename = saved["font"]["url"].as_str().unwrap().trim_start_matches("/uploads/");
    assert_eq!(tokio::fs::read(state.uploads_dir.join(filename)).await.unwrap(), font);
    assert!(fixture.settings.get_setting(THEME_SITE_FONT_SETTING).unwrap().is_none());
    let settings: Value = serde_json::from_str(&fixture.settings.get_setting(THEME_CUSTOM_FONT_SETTING).unwrap().unwrap()).unwrap();
    assert_eq!(settings, saved["font"]);
    assert_eq!(delete_custom_font(State(state)).await.unwrap().0, json!({"ok":true}));
    assert!(fixture.settings.get_setting(THEME_CUSTOM_FONT_SETTING).unwrap().is_none());
}

#[tokio::test]
async fn font_upload_rejects_missing_names_files_and_unsupported_content() {
    let fixture = Fixture::new(json!({})).await;
    let (state, _) = crate::test_support::state(&fixture);
    let router = Router::new().route("/", post(upload_custom_font)).with_state(state);
    for (parts, status, message) in [
        (vec![("file", &b""[..])], StatusCode::BAD_REQUEST, "font file is empty"),
        (vec![("file", &b"not a font"[..])], StatusCode::UNSUPPORTED_MEDIA_TYPE, "Choose a WOFF2"),
        (vec![("family", &b"bad;family"[..]), ("file", &b"wOF2"[..])], StatusCode::BAD_REQUEST, "valid font family"),
        (vec![("file", &b"wOF2"[..])], StatusCode::BAD_REQUEST, "valid font family"),
        (vec![("family", &b"Valid Name"[..])], StatusCode::BAD_REQUEST, "No font file"),
        (vec![("family", &b"Valid Name"[..]), ("file", &b"wOF2"[..])], StatusCode::INTERNAL_SERVER_ERROR, "Could not save"),
    ] {
        let response = router.clone().call(multipart_request(&parts)).await.unwrap();
        assert_eq!(response.status(), status);
        assert!(response_json(response).await["error"].as_str().unwrap().contains(message));
    }
}
