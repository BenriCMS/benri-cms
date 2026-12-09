use anyhow::Result;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;

use crate::content_repository::ContentRepository;

/// Cached route entry
#[derive(Debug, Clone)]
struct RouteEntry {
    page_id: String,
    /// Pre-split pattern parts for fast matching
    pattern_parts: Vec<PatternPart>,
}

#[derive(Debug, Clone)]
enum PatternPart {
    Static(String),
    Param(String),
}

/// Route cache with exact and pattern routes
struct RouteCache {
    /// Exact path -> page_id mapping
    exact_routes: HashMap<String, String>,
    /// Pattern routes for dynamic matching
    pattern_routes: Vec<RouteEntry>,
}

impl RouteCache {
    fn new() -> Self {
        Self {
            exact_routes: HashMap::new(),
            pattern_routes: Vec::new(),
        }
    }

    fn add_route(&mut self, page_id: String, path: String) {
        if path.contains(':') {
            // Dynamic route with parameters
            let parts: Vec<PatternPart> = path
                .split('/')
                .map(|part| {
                    if part.starts_with(':') {
                        PatternPart::Param(part[1..].to_string())
                    } else {
                        PatternPart::Static(part.to_string())
                    }
                })
                .collect();

            self.pattern_routes.push(RouteEntry {
                page_id,
                pattern_parts: parts,
            });
        } else {
            // Static route - O(1) lookup
            self.exact_routes.insert(path, page_id);
        }
    }

    fn match_route(&self, path: &str) -> Option<(String, HashMap<String, String>)> {
        // Try exact match first - O(1)
        if let Some(page_id) = self.exact_routes.get(path) {
            return Some((page_id.clone(), HashMap::new()));
        }

        // Try pattern matching
        let path_parts: Vec<&str> = path.split('/').collect();

        for entry in &self.pattern_routes {
            if entry.pattern_parts.len() != path_parts.len() {
                continue;
            }

            let mut params = HashMap::new();
            let mut matched = true;

            for (pattern_part, path_part) in entry.pattern_parts.iter().zip(path_parts.iter()) {
                match pattern_part {
                    PatternPart::Static(s) if s == *path_part => continue,
                    PatternPart::Param(name) => {
                        params.insert(name.clone(), path_part.to_string());
                    }
                    _ => {
                        matched = false;
                        break;
                    }
                }
            }

            if matched {
                return Some((entry.page_id.clone(), params));
            }
        }

        None
    }
}

pub struct RouteMatcher {
    db: Arc<dyn ContentRepository>,
    cache: Arc<RwLock<RouteCache>>,
}

impl RouteMatcher {
    pub fn new(db: Arc<dyn ContentRepository>) -> Self {
        Self {
            db,
            cache: Arc::new(RwLock::new(RouteCache::new())),
        }
    }

    /// Rebuild route cache from database
    pub async fn rebuild_cache(&self) -> Result<()> {
        let pages = self.db.list_pages()?;

        let mut new_cache = RouteCache::new();
        for (page_id, path, _title) in pages {
            new_cache.add_route(page_id, path);
        }

        let mut cache = self.cache.write().await;
        *cache = new_cache;

        tracing::debug!(
            "Route cache rebuilt: {} exact, {} pattern routes",
            cache.exact_routes.len(),
            cache.pattern_routes.len()
        );

        Ok(())
    }

    /// Invalidate cache (call after page create/update/delete)
    pub async fn invalidate(&self) {
        if let Err(e) = self.rebuild_cache().await {
            tracing::warn!("Failed to rebuild route cache: {}", e);
        }
    }

    pub async fn match_route(
        &self,
        path: &str,
    ) -> Result<Option<(String, HashMap<String, String>)>> {
        // Try cache first
        {
            let cache = self.cache.read().await;
            if let Some(result) = cache.match_route(path) {
                return Ok(Some(result));
            }
        }

        // Cache miss - rebuild cache and try again
        // This handles cold start and ensures consistency
        self.rebuild_cache().await?;

        let cache = self.cache.read().await;
        Ok(cache.match_route(path))
    }
}

#[cfg(test)]
mod tests {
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
}
