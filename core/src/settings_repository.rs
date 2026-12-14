use anyhow::Result;

pub(crate) const PALETTE_REVISION_SETTING: &str = "site_palette.revision";
pub(crate) const PALETTE_LOCK_KEY1: i32 = 1650814578;
pub(crate) const PALETTE_LOCK_KEY2: i32 = 1885432948;

#[derive(Debug, thiserror::Error)]
#[error("Site colors changed while this draft was open; reload before saving")]
pub struct PaletteChanged;

pub trait SettingsRepository: Send + Sync {
    /// Save a site palette and recolor existing pages/shared elements atomically.
    /// Implementations must not leave the palette saved after a partial recolor.
    /// `colors` is the resolved palette for recoloring, while `overrides` stores
    /// only explicit caller choices. `None` resets to theme defaults.
    fn apply_site_palette(
        &self,
        _colors: &serde_json::Value,
        _overrides: Option<&serde_json::Value>,
    ) -> Result<()> {
        anyhow::bail!("This settings repository does not support atomic site palette updates")
    }
    fn palette_revision(&self) -> Result<u64> {
        self.get_setting(PALETTE_REVISION_SETTING)?
            .map(|value| value.parse().map_err(Into::into))
            .unwrap_or(Ok(0))
    }
    /// PostgreSQL overrides this to check the revision and save all elements
    /// under the same palette lock. The default supports in-memory repositories.
    fn save_site_elements(
        &self,
        elements: &[(String, String)],
        only_if_missing: bool,
        revision: u64,
    ) -> Result<()> {
        if !only_if_missing && self.palette_revision()? != revision {
            return Err(PaletteChanged.into());
        }
        for (key, value) in elements {
            if only_if_missing {
                self.compare_and_set_setting(key, None, value)?;
            } else {
                self.set_setting(key, value)?;
            }
        }
        Ok(())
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

#[derive(Debug, thiserror::Error)]
#[error(
    "The palette cannot be applied to Cookie Consent: its colors must use six-digit hex values"
)]
pub(crate) struct InvalidConsentPalette;
