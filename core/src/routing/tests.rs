use super::RouteCache;

#[test]
fn exact_routes_take_precedence_over_dynamic_routes() {
    let mut cache = RouteCache::new();
    cache.add_route("post-page".into(), "/posts/:slug".into());
    cache.add_route("archive-page".into(), "/posts/archive".into());

    let (page_id, params) = cache.match_route("/posts/archive").unwrap();

    assert_eq!(page_id, "archive-page");
    assert!(params.is_empty());
}

#[test]
fn dynamic_routes_extract_named_parameters() {
    let mut cache = RouteCache::new();
    cache.add_route("post-page".into(), "/authors/:author/posts/:slug".into());

    let (page_id, params) = cache
        .match_route("/authors/anna/posts/testing-strategy")
        .unwrap();

    assert_eq!(page_id, "post-page");
    assert_eq!(params.get("author").unwrap(), "anna");
    assert_eq!(params.get("slug").unwrap(), "testing-strategy");
}

#[test]
fn routes_only_match_the_same_shape_and_segment_count() {
    let mut cache = RouteCache::new();
    cache.add_route("post-page".into(), "/posts/:slug".into());

    assert!(cache.match_route("/pages/hello").is_none());
    assert!(cache.match_route("/posts/hello/comments").is_none());
}
