use anyhow::Result;

#[derive(Debug, thiserror::Error)]
#[error("Site colors changed since this document was loaded; reload before saving")]
pub struct StaleSitePalette;

pub trait SettingsRepository: Send + Sync {
    /// Save a site palette and recolor existing pages/shared elements atomically.
    /// Implementations must not leave the palette saved after a partial recolor.
    /// With `reset`, apply the supplied theme colors and remove the saved override.
    fn apply_site_palette(&self, _colors: &serde_json::Value, _reset: bool) -> Result<()> {
        anyhow::bail!("This settings repository does not support atomic site palette updates")
    }
    fn get_setting(&self, key: &str) -> Result<Option<String>>;
    fn set_setting(&self, key: &str, value: &str) -> Result<()>;
    fn compare_and_set_setting(
        &self,
        key: &str,
        expected_value: Option<&str>,
        value: &str,
    ) -> Result<bool>;
    fn delete_setting(&self, key: &str) -> Result<()>;
    fn list_settings(&self) -> Result<Vec<(String, String)>>;
}
