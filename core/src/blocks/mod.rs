//! Built-in visual blocks shipped with Core. Their stable IDs and schemas are
//! shared with the editor; only their rendering backend differs from extensions.

use crate::plugin::PluginContext;
use anyhow::{Result, bail};
use serde_json::Value;

mod badge;
mod button;
mod image_block;
mod raw_html;
mod separator;
mod text_block;

/// Definitions are embedded so basic blocks do not depend on the plugin directory.
pub fn definitions() -> Vec<Value> {
    [
        include_str!("definitions/raw-html.json"),
        include_str!("definitions/button.json"),
        include_str!("definitions/text-block.json"),
        include_str!("definitions/separator.json"),
        include_str!("definitions/badge.json"),
        include_str!("definitions/image-block.json"),
    ]
    .into_iter()
    .map(|definition| serde_json::from_str(definition).expect("valid built-in block definition"))
    .collect()
}

pub fn contains(id: &str) -> bool {
    matches!(
        id,
        "raw-html" | "button" | "text-block" | "separator" | "badge" | "image-block"
    )
}

pub fn render(id: &str, data: Value, _context: &PluginContext) -> Result<String> {
    Ok(match id {
        "raw-html" => raw_html::render(data),
        "button" => button::render(data),
        "text-block" => text_block::render(data),
        "separator" => separator::render(data),
        "badge" => badge::render(data),
        "image-block" => image_block::render(data),
        _ => bail!("Unknown built-in block: {}", id),
    })
}

#[cfg(test)]
#[path = "tests.rs"]
mod tests;
