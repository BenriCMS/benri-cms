use cms_plugin_utils::{ClassBuilder, StyleBuilder, escape_attr, escape_html};
use serde::Deserialize;

#[derive(Deserialize, Default)]
#[serde(default)]
struct ImageData {
    url: String,
    alt: String,
    size: Option<u32>,
    width: Option<u32>,
    height: Option<u32>,
    image_scale: Option<u32>,
    image_focus_x: Option<f64>,
    image_focus_y: Option<f64>,
    border_radius: Option<u32>,
    align: String,
    caption: String,
}

pub(super) fn render(data: serde_json::Value) -> String {
    let image: ImageData = match serde_json::from_value(data) {
        Ok(i) => i,
        Err(_) => {
            // Error state - use ClassBuilder for consistency
            let error_classes = ClassBuilder::new("image-block")
                .add("image-block--error")
                .build();
            return format!(
                r#"<div class="{}"><img src="" alt="Invalid data" /></div>"#,
                escape_attr(&error_classes)
            );
        }
    };

    let align = if image.align.is_empty() {
        "left"
    } else {
        &image.align
    };

    // ── Classes ──────────────────────────────────────────────────────
    // Only structural/state classes — not one-value-to-one-class mappings.
    let classes = ClassBuilder::new("image-block")
        // Alignment (structural — affects layout)
        .add_if(align == "left", "image-block--left")
        .add_if(align == "center", "image-block--center")
        .add_if(align == "right", "image-block--right")
        .build();

    // ── Styles (CSS custom properties) ───────────────────────────────
    // Value-based properties are set as CSS vars. The theme CSS reads them
    // via var(--img-*, fallback). Adding a new value requires ZERO changes
    // to CSS — only Rust.
    let mut style = StyleBuilder::new();
    style = style
        .var(
            "--img-scale",
            &format!(
                "{}",
                image.image_scale.unwrap_or(100).clamp(100, 400) as f32 / 100.0
            ),
        )
        .var(
            "--img-position-x",
            &format!("{}%", image.image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)),
        )
        .var(
            "--img-position-y",
            &format!("{}%", image.image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)),
        );

    style = style.var(
        "--img-radius",
        &format!("{}px", image.border_radius.unwrap_or(8).min(64)),
    );

    if let Some(size) = image.size {
        if size > 0 {
            style = style.var("--img-size", &format!("{}%", size.min(100)));
        }
    }

    // Width and height (if specified)
    if let Some(w) = image.width {
        if w > 0 {
            style = style.var("--img-width", &format!("{}px", w));
        }
    }

    if let Some(h) = image.height {
        if h > 0 {
            style = style.var("--img-height", &format!("{}px", h));
        }
    }

    let style_attr = style.build_attr();

    if image.url.trim().is_empty() {
        let placeholder_classes = ClassBuilder::new("image-block")
            .add("image-block--placeholder")
            .add_if(align == "left", "image-block--left")
            .add_if(align == "center", "image-block--center")
            .add_if(align == "right", "image-block--right")
            .build();

        return format!(
            r#"<div class="{}"{}><div class="image-block__placeholder" role="img" aria-label="Image placeholder"><svg class="image-block__placeholder-icon" viewBox="0 0 48 38" aria-hidden="true"><rect x="2" y="2" width="44" height="34" rx="4"></rect><circle cx="34" cy="12" r="4"></circle><path d="M5 31l12-12 8 8 5-5 13 13"></path></svg></div></div>"#,
            escape_attr(&placeholder_classes),
            style_attr,
        );
    }

    // Build image attributes
    let mut img_attrs = vec![
        format!(r#"src="{}""#, escape_attr(&image.url)),
        format!(r#"alt="{}""#, escape_attr(&image.alt)),
        format!(
            r#"style="border-radius:{}px""#,
            image.border_radius.unwrap_or(8).min(64)
        ),
    ];

    // Add width/height as HTML attributes for better browser optimization
    if let Some(w) = image.width {
        if w > 0 {
            img_attrs.push(format!(r#"width="{}""#, w));
        }
    }

    if let Some(h) = image.height {
        if h > 0 {
            img_attrs.push(format!(r#"height="{}""#, h));
        }
    }

    let img_attrs_str = img_attrs.join(" ");

    // Generate HTML
    if !image.caption.is_empty() {
        // Caption alignment is handled via CSS custom property
        let caption_classes = ClassBuilder::new("image-block-caption")
            .add_if(align == "left", "image-block-caption--left")
            .add_if(align == "center", "image-block-caption--center")
            .add_if(align == "right", "image-block-caption--right")
            .build();

        format!(
            r#"<figure class="{}"{}><div class="image-block-wrapper"><img {} /></div><figcaption class="{}">{}</figcaption></figure>"#,
            escape_attr(&classes),
            style_attr,
            img_attrs_str,
            escape_attr(&caption_classes),
            escape_html(&image.caption)
        )
    } else {
        format!(
            r#"<div class="{}"{}><div class="image-block-wrapper"><img {} /></div></div>"#,
            escape_attr(&classes),
            style_attr,
            img_attrs_str
        )
    }
}

#[cfg(test)]
#[path = "image_block/tests.rs"]
mod tests;
