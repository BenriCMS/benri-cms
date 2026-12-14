use super::*;

#[test]
fn pre_save_render_cannot_publish_after_invalidation_and_fresh_render_can() {
    let cache = PageCache::new(60);
    let params = HashMap::new();
    let before_save = cache.generation();
    cache.invalidate_all();
    let after_save = cache.generation();
    cache.set("page", &params, &params, "new content".into(), after_save);
    // Simulates the older render finishing its async media work last.
    cache.set("page", &params, &params, "old content".into(), before_save);
    assert_eq!(cache.get("page", &params, &params).as_deref(), Some("new content"));
    cache.invalidate_all();
    cache.set("page", &params, &params, "stale".into(), after_save);
    assert!(cache.get("page", &params, &params).is_none());
    cache.set("page", &params, &params, "fresh".into(), cache.generation());
    assert_eq!(cache.get("page", &params, &params).as_deref(), Some("fresh"));
}
