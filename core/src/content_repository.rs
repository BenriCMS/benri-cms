use anyhow::Result;
use serde_json::Value;

#[derive(Debug, Clone)]
pub struct SitemapPageRecord {
    pub path: String,
    pub seo: Option<Value>,
    pub updated_at: i64,
}

#[derive(Debug, thiserror::Error)]
#[error("Protected page site elements changed during the save")]
pub struct ProtectedSiteElementsChanged;

pub trait ContentRepository: Send + Sync {
    fn create_page(&self, id: &str, path: &str, layout: &Value) -> Result<()>;
    fn get_page(&self, id: &str) -> Result<Option<(String, Value)>>;
    fn get_page_by_path(&self, path: &str) -> Result<Option<(String, Value)>>;
    fn list_pages(&self) -> Result<Vec<(String, String, Option<String>)>>;
    fn list_pages_paginated(
        &self,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<Vec<(String, String, Option<String>)>>;
    fn count_pages(&self) -> Result<u64>;
    /// Fetches only fields required for sitemap generation. Implementations must
    /// keep this query paginated and must not hydrate complete page layouts.
    fn list_sitemap_pages(&self, limit: u32, offset: u32) -> Result<Vec<SitemapPageRecord>>;
    fn update_page(&self, id: &str, layout: &Value) -> Result<()>;
    fn update_page_full(&self, id: &str, path: Option<&str>, layout: &Value) -> Result<u64>;
    /// Atomically preserve the administrator-owned legacy navigation/footer snapshot.
    /// Zero means the target no longer exists; changed protected data is a conflict.
    fn update_page_preserving_site_elements(
        &self, id: &str, path: Option<&str>, layout: &Value, expected: Option<&Value>,
    ) -> Result<u64>;
    /// Repositories with palette transactions must override these guarded writes.
    fn update_page_full_at_palette_revision(
        &self,
        id: &str,
        path: Option<&str>,
        layout: &Value,
        revision: u64,
    ) -> Result<u64> {
        anyhow::ensure!(revision == 0, "Palette revision writes are unsupported");
        self.update_page_full(id, path, layout)
    }
    fn update_page_preserving_site_elements_at_palette_revision(
        &self,
        id: &str,
        path: Option<&str>,
        layout: &Value,
        expected: Option<&Value>,
        revision: u64,
    ) -> Result<u64> {
        anyhow::ensure!(revision == 0, "Palette revision writes are unsupported");
        self.update_page_preserving_site_elements(id, path, layout, expected)
    }
    fn delete_page(&self, id: &str) -> Result<()>;

    fn create_collection(&self, name: &str, schema: &Value) -> Result<()>;
    fn get_collection(&self, name: &str) -> Result<Option<Value>>;
    fn list_collections(&self) -> Result<Vec<String>>;
    fn create_collection_item(
        &self,
        id: &str,
        collection_name: &str,
        data: &Value,
    ) -> Result<()>;
    fn get_collection_item(&self, collection_name: &str, id: &str) -> Result<Option<Value>>;
    fn list_collection_items(&self, collection_name: &str) -> Result<Vec<(String, Value)>>;
    fn list_collection_items_paginated(
        &self,
        collection_name: &str,
        limit: Option<u32>,
        offset: Option<u32>,
    ) -> Result<Vec<(String, Value)>>;
    fn count_collection_items(&self, collection_name: &str) -> Result<u64>;
    fn update_collection_item(
        &self,
        collection_name: &str,
        id: &str,
        data: &Value,
    ) -> Result<()>;
    fn delete_collection_item(&self, collection_name: &str, id: &str) -> Result<()>;
}
