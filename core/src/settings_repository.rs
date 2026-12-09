use anyhow::Result;

pub trait SettingsRepository: Send + Sync {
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
