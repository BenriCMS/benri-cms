#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{
    ClassBuilder, StyleBuilder, escape_attr, escape_html, scope_scroll_animation_css,
    scroll_animation_script, spacing_to_css,
};
use serde::Deserialize;

struct Component;

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct GridCell {
    cell_type: String,
    title: String,
    html: String,
    image: String,
    image_alt: String,
    image_scale: Option<f64>,
    image_focus_x: Option<f64>,
    image_focus_y: Option<f64>,
    text: String,
    link_url: String,
    link_text: String,
    link_new_tab: bool,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ContentGridData {
    columns: String,
    gap: String,
    padding_top: String,
    padding_bottom: String,
    padding_horizontal: String,
    items: Vec<GridCell>,
    custom_class: String,
    animate: bool,
    animation_style: String,
    custom_animation_css: String,
    #[serde(rename = "_cell_html")]
    cell_html: Vec<String>,
}

fn image_style(cell: &GridCell) -> String {
    StyleBuilder::new()
        .var(
            "--cg-image-scale",
            &format!("{}", cell.image_scale.unwrap_or(100.0).clamp(100.0, 400.0) / 100.0),
        )
        .var(
            "--cg-image-position-x",
            &format!("{}%", cell.image_focus_x.unwrap_or(50.0).clamp(0.0, 100.0)),
        )
        .var(
            "--cg-image-position-y",
            &format!("{}%", cell.image_focus_y.unwrap_or(50.0).clamp(0.0, 100.0)),
        )
        .build_attr()
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let grid: ContentGridData = serde_json::from_str(&data).unwrap_or_default();
        let columns = match grid.columns.as_str() {
            "1" | "3" | "4" => grid.columns.as_str(),
            _ => "2",
        };
        let custom_animation = if grid.animate {
            scope_scroll_animation_css(&grid.custom_animation_css, ".content-grid")
        } else {
            None
        };
        let has_custom_animation = custom_animation.is_some();
        let animation_style = match grid.animation_style.as_str() {
            "fade-in" | "scale" | "slide-left" | "slide-right" => grid.animation_style.as_str(),
            _ => "fade-up",
        };
        let classes = ClassBuilder::new("content-grid")
            .add(&format!("content-grid--cols-{columns}"))
            .add_if(grid.animate, "content-grid--animate")
            .add_if(has_custom_animation, "content-grid--anim-custom")
            .add_if(
                grid.animate && !has_custom_animation && animation_style == "fade-up",
                "content-grid--anim-fade-up",
            )
            .add_if(
                grid.animate && !has_custom_animation && animation_style == "fade-in",
                "content-grid--anim-fade-in",
            )
            .add_if(
                grid.animate && !has_custom_animation && animation_style == "scale",
                "content-grid--anim-scale",
            )
            .add_if(
                grid.animate && !has_custom_animation && animation_style == "slide-left",
                "content-grid--anim-slide-left",
            )
            .add_if(
                grid.animate && !has_custom_animation && animation_style == "slide-right",
                "content-grid--anim-slide-right",
            )
            .add_if(!grid.custom_class.is_empty(), &escape_attr(&grid.custom_class))
            .build();

        let mut style = StyleBuilder::new();
        if !grid.gap.is_empty() {
            style = style.var("--cg-gap", &spacing_to_css(&grid.gap));
        }
        if !grid.padding_top.is_empty() {
            style = style.var("--cg-pt", &spacing_to_css(&grid.padding_top));
        }
        if !grid.padding_bottom.is_empty() {
            style = style.var("--cg-pb", &spacing_to_css(&grid.padding_bottom));
        }
        if !grid.padding_horizontal.is_empty() {
            style = style.var("--cg-px", &spacing_to_css(&grid.padding_horizontal));
        }

        let cells = if !grid.cell_html.is_empty() {
            grid.cell_html
                .iter()
                .map(|html| {
                    format!(
                        r#"<div class="content-grid__cell content-grid__cell--plugin">{}</div>"#,
                        html
                    )
                })
                .collect()
        } else if grid.items.is_empty() {
            (0..columns.parse::<usize>().unwrap_or(2))
                .map(|_| empty_cell())
                .collect::<String>()
        } else {
            grid.items
                .iter()
                .enumerate()
                .map(|(index, cell)| render_cell(cell, index))
                .collect()
        };

        let animation_attrs = if grid.animate {
            match custom_animation.as_ref() {
                Some(custom) => format!(
                    r#" data-scroll-animate data-scroll-animation="{}""#,
                    custom.scope
                ),
                None => " data-scroll-animate".to_string(),
            }
        } else {
            String::new()
        };
        let custom_animation_style = custom_animation
            .as_ref()
            .map(|custom| format!(r#"<style type="text/css">{}</style>"#, custom.css))
            .unwrap_or_default();
        let animation_script = if grid.animate {
            scroll_animation_script()
        } else {
            ""
        };

        format!(
            r#"<section class="{}"{}{}><div class="content-grid__inner">{}</div></section>{}{}"#,
            escape_attr(&classes),
            style.build_attr(),
            animation_attrs,
            cells,
            custom_animation_style,
            animation_script
        )
    }
}

fn empty_cell() -> String {
    r#"<div class="content-grid__cell content-grid__cell--empty"><span>Add a grid cell</span></div>"#
        .to_string()
}

fn render_cell(cell: &GridCell, index: usize) -> String {
    match cell.cell_type.as_str() {
        "html" => format!(
            r#"<div class="content-grid__cell content-grid__cell--html">{}</div>"#,
            cell.html
        ),
        "image" => render_image(cell, index),
        "button" => render_button(cell),
        "text" => format!(
            r#"<div class="content-grid__cell content-grid__cell--text">{}</div>"#,
            escape_html(&cell.text).replace('\n', "<br />")
        ),
        _ => render_card(cell, index),
    }
}

fn image_html(cell: &GridCell, index: usize) -> String {
    if cell.image.is_empty() {
        String::new()
    } else {
        format!(
            r#"<div class="content-grid__image-wrap" data-content-grid-image-index="{index}"{}><img src="{}" alt="{}" class="content-grid__image" loading="lazy" /></div>"#,
            image_style(cell),
            escape_attr(&cell.image),
            escape_attr(&cell.image_alt)
        )
    }
}

fn render_image(cell: &GridCell, index: usize) -> String {
    let image = image_html(cell, index);
    if image.is_empty() {
        empty_cell()
    } else {
        format!(r#"<div class="content-grid__cell content-grid__cell--image">{image}</div>"#)
    }
}

fn link_html(cell: &GridCell, class_name: &str) -> String {
    if cell.link_url.is_empty() && cell.link_text.is_empty() {
        return String::new();
    }
    let label = if cell.link_text.is_empty() {
        "Learn more"
    } else {
        &cell.link_text
    };
    if cell.link_url.is_empty() {
        return format!(r#"<span class="{class_name}">{}</span>"#, escape_html(label));
    }
    let target = if cell.link_new_tab {
        r#" target="_blank" rel="noopener noreferrer""#
    } else {
        ""
    };
    format!(
        r#"<a href="{}" class="{class_name}"{target}>{}</a>"#,
        escape_attr(&cell.link_url),
        escape_html(label)
    )
}

fn render_button(cell: &GridCell) -> String {
    format!(
        r#"<div class="content-grid__cell content-grid__cell--button">{}</div>"#,
        link_html(cell, "content-grid__button")
    )
}

fn render_card(cell: &GridCell, index: usize) -> String {
    let title = if cell.title.is_empty() {
        String::new()
    } else {
        format!(r#"<h3 class="content-grid__title">{}</h3>"#, escape_html(&cell.title))
    };
    let text = if cell.text.is_empty() {
        String::new()
    } else {
        format!(r#"<p class="content-grid__text">{}</p>"#, escape_html(&cell.text))
    };
    format!(
        r#"<article class="content-grid__cell content-grid__cell--card">{}<div class="content-grid__body">{}{}{}</div></article>"#,
        image_html(cell, index),
        title,
        text,
        link_html(cell, "content-grid__link")
    )
}

bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod image_position_tests {
    use super::*;

    #[test]
    fn image_crop_is_scoped_and_clamped_without_losing_content() {
        let html = Component::render(serde_json::json!({"items": [
            {"text": "Before", "cell_type": "text"},
            {"image": "/photo.jpg", "image_alt": "A photo", "image_scale": 900,
             "image_focus_x": -20, "image_focus_y": 75.25, "title": "With photo"},
            {"image": "/second.jpg", "image_alt": "Default photo"}
        ]}).to_string(), "{}".into());
        assert!(html.contains("--cg-image-scale: 4"));
        assert!(html.contains("--cg-image-position-x: 0%"));
        assert!(html.contains("--cg-image-position-y: 75.25%"));
        assert!(html.contains("--cg-image-scale: 1"));
        assert!(html.contains("--cg-image-position-x: 50%"));
        assert!(html.contains("alt=\"A photo\""));
        assert!(html.contains("Before"));
        assert!(html.contains("With photo"));
        assert!(html.contains("data-content-grid-image-index=\"1\""));
    }
}

#[cfg(test)]
mod scroll_animation_tests {
    use super::*;

    #[test]
    fn custom_scroll_animation_is_scoped_and_replaces_the_preset_class() {
        let html = Component::render(
            r#"{"animate":true,"animation_style":"scale","custom_animation_css":"& .content-grid__inner { opacity: 0; } &.is-scroll-visible .content-grid__inner { opacity: 1; }"}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("content-grid--anim-custom"));
        assert!(!html.contains("content-grid--anim-scale"));
        assert!(html.contains("data-scroll-animate"));
        assert!(html.contains(".content-grid[data-scroll-animation=\""));
        assert!(html.contains(".is-scroll-visible .content-grid__inner"));
    }
}
