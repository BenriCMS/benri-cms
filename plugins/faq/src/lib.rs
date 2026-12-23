#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{ClassBuilder, StyleBuilder, escape_attr, escape_html};
use serde::Deserialize;

struct Component;

#[derive(Deserialize)]
#[serde(default)]
struct FaqData {
    items: Vec<FaqItem>,
    section_label: String,
    show_label: bool,
    label_color: String,
    label_background: String,
    label_style: String,
    heading: String,
    heading_color: String,
    heading_font_size: f64,
    heading_font_family: String,
    heading_line_height: f64,
    heading_font_weight: String,
    heading_alignment: String,
    description: String,
    show_description: bool,
    description_color: String,
    description_alignment: String,
    categories: Vec<FaqCategory>,
    show_categories: bool,
    allow_multiple: bool,
    initial_state: String,
    layout: String,
    container_width: String,
    item_background: String,
    item_background_color: String,
    item_border: String,
    border_color: String,
    spacing: f64,
    section_padding: f64,
    item_padding: f64,
    section_background_type: String,
    section_background_color: String,
    section_background_gradient: String,
    section_background_image: String,
    section_background_position: String,
    section_background_fit: String,
    section_background_focus_x: f64,
    section_background_focus_y: f64,
    shadow: String,
    icon_color: String,
    icon_size: f64,
    icon_stroke_width: f64,
    icon_custom: String,
    divider_enabled: bool,
    divider_color: String,
    divider_thickness: f64,
    animation_enabled: bool,
    animation_speed: String,
    click_area: String,
    header_image_enabled: bool,
    header_image: String,
    header_image_position: String,
    header_image_fit: String,
    header_focus_x: f64,
    header_focus_y: f64,
    header_height: String,
    header_overlay_enabled: bool,
    header_overlay_color: String,
    header_overlay_opacity: f64,
    header_text_over_image: bool,
    header_text_alignment: String,
    header_text_color: String,
    icon_style: String,
    icon_position: String,
    heading_level: u8,
    question_font_size: f64,
    question_font_family: String,
    question_font_weight: String,
    question_line_height: f64,
    question_color: String,
    question_text_decoration: Vec<String>,
    question_alignment: String,
    answer_font_size: f64,
    answer_font_family: String,
    answer_font_weight: String,
    answer_line_height: f64,
    answer_color: String,
    answer_text_decoration: Vec<String>,
    answer_alignment: String,
    gap: f64,
    border_radius: f64,
    custom_class: String,
}

impl Default for FaqData {
    fn default() -> Self {
        Self {
            items: vec![FaqItem {
                question: "What would you like visitors to know?".into(),
                answer: "<p>Add a clear, helpful answer here.</p>".into(),
                category: String::new(),
                initially_open: false,
            }],
            section_label: "FAQs".into(),
            show_label: true,
            label_color: String::new(),
            label_background: String::new(),
            label_style: "plain".into(),
            heading: "Questions & Answers".into(),
            heading_color: String::new(),
            heading_font_size: 42.0,
            heading_font_family: "inherit".into(),
            heading_line_height: 1.15,
            heading_font_weight: "700".into(),
            heading_alignment: "left".into(),
            description: String::new(),
            show_description: true,
            description_color: String::new(),
            description_alignment: "left".into(),
            categories: Vec::new(),
            show_categories: false,
            allow_multiple: false,
            initial_state: "all_closed".into(),
            layout: "full_width".into(),
            container_width: "wide".into(),
            item_background: "gray".into(),
            item_background_color: String::new(),
            item_border: "none".into(),
            border_color: String::new(),
            // Keep the legacy `gap` fallback active for older data that only
            // stored `gap`; new blocks receive the schema's explicit spacing.
            spacing: 8.0,
            section_padding: 48.0,
            item_padding: 20.0,
            section_background_type: "transparent".into(),
            section_background_color: String::new(),
            section_background_gradient: String::new(),
            section_background_image: String::new(),
            section_background_position: "center".into(),
            section_background_fit: "cover".into(),
            section_background_focus_x: 50.0,
            section_background_focus_y: 50.0,
            shadow: "none".into(),
            icon_color: String::new(),
            icon_size: 20.0,
            icon_stroke_width: 2.0,
            icon_custom: String::new(),
            divider_enabled: false,
            divider_color: String::new(),
            divider_thickness: 1.0,
            animation_enabled: true,
            animation_speed: "normal".into(),
            click_area: "row".into(),
            header_image_enabled: false,
            header_image: String::new(),
            header_image_position: "center".into(),
            header_image_fit: "cover".into(),
            header_focus_x: 50.0,
            header_focus_y: 50.0,
            header_height: "medium".into(),
            header_overlay_enabled: false,
            header_overlay_color: "#0f172a".into(),
            header_overlay_opacity: 35.0,
            header_text_over_image: false,
            header_text_alignment: "center".into(),
            header_text_color: "#ffffff".into(),
            icon_style: "plus".into(),
            icon_position: "right".into(),
            heading_level: 3,
            question_font_size: 18.0,
            question_font_family: "inherit".into(),
            question_font_weight: "400".into(),
            question_line_height: 1.35,
            question_color: String::new(),
            question_text_decoration: vec!["none".into()],
            question_alignment: "left".into(),
            answer_font_size: 16.0,
            answer_font_family: "inherit".into(),
            answer_font_weight: "400".into(),
            answer_line_height: 1.65,
            answer_color: String::new(),
            answer_text_decoration: vec!["none".into()],
            answer_alignment: "left".into(),
            gap: 16.0,
            border_radius: 12.0,
            custom_class: String::new(),
        }
    }
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct FaqItem {
    question: String,
    answer: String,
    category: String,
    initially_open: bool,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct FaqCategory {
    name: String,
    #[serde(default = "default_true")]
    visible: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct RenderContext {
    block_id: String,
}

impl Guest for Component {
    fn render(data: String, context: String) -> String {
        render_faq(&data, &context)
    }
}

/// Native entry point used by tests and the browser fixture.
pub fn render_faq(data: &str, context: &str) -> String {
    let faq: FaqData = serde_json::from_str(data).unwrap_or_default();
    let context: RenderContext = serde_json::from_str(context).unwrap_or_default();
    let items = faq
        .items
        .iter()
        .filter(|item| !item.question.trim().is_empty())
        .collect::<Vec<_>>();
    if items.is_empty() {
        return String::new();
    }

    let icon_style = allowed(
        &faq.icon_style,
        &["chevron", "plus", "arrow", "custom", "none"],
        "chevron",
    );
    let icon_position = allowed(&faq.icon_position, &["left", "right"], "right");
    let heading_level = faq.heading_level.clamp(2, 6);
    let instance_id = normalize_id(if context.block_id.trim().is_empty() {
        "faq"
    } else {
        context.block_id.trim()
    });
    let layout = allowed(
        &faq.layout,
        &[
            "centered",
            "full_width",
            "two_column",
            "numbered",
            "link_style",
            "hero_grid",
        ],
        "centered",
    );
    let initial_state = allowed(
        &faq.initial_state,
        &["all_closed", "first_open", "selected"],
        "all_closed",
    );
    let header_focus_y = if faq.header_image_position == "top" {
        "0%".to_string()
    } else if faq.header_image_position == "bottom" {
        "100%".to_string()
    } else {
        format!("{}%", faq.header_focus_y.clamp(0.0, 100.0))
    };
    let section_focus_y = if faq.section_background_position == "top" {
        "0%".to_string()
    } else if faq.section_background_position == "bottom" {
        "100%".to_string()
    } else {
        format!("{}%", faq.section_background_focus_y.clamp(0.0, 100.0))
    };
    let header_image_src = safe_image_url(&faq.header_image);
    let section_image_src = safe_image_url(&faq.section_background_image);
    let has_header_image = faq.header_image_enabled && !header_image_src.is_empty();
    let (item_gap, item_gap_max) = if (faq.spacing - 8.0).abs() < f64::EPSILON {
        (faq.gap, 32.0)
    } else {
        (faq.spacing, 48.0)
    };
    let classes = ClassBuilder::new("faq")
        .add(&format!("faq--layout-{}", layout))
        .add(&format!(
            "faq--width-{}",
            allowed(
                &faq.container_width,
                &["narrow", "medium", "wide", "full"],
                "medium"
            )
        ))
        .add(&format!("faq--icon-{}", icon_style))
        .add(&format!("faq--icon-{}", icon_position))
        .add(&format!(
            "faq--item-bg-{}",
            allowed(
                &faq.item_background,
                &["theme", "transparent", "white", "gray", "custom"],
                "theme"
            )
        ))
        .add(&format!(
            "faq--border-{}",
            allowed(&faq.item_border, &["full", "bottom", "none"], "full")
        ))
        .add(&format!(
            "faq--shadow-{}",
            allowed(&faq.shadow, &["none", "subtle", "medium"], "none")
        ))
        .add(&format!(
            "faq--animation-{}",
            allowed(&faq.animation_speed, &["slow", "normal", "fast"], "normal")
        ))
        .add_if(!faq.animation_enabled, "faq--no-animation")
        .add_if(faq.click_area == "icon", "faq--icon-only-click")
        .add_if(faq.show_categories, "faq--categories")
        .add_if(has_header_image, "faq--has-header-image")
        .add_if(
            faq.header_overlay_enabled && has_header_image,
            "faq--header-overlay",
        )
        .add_if(
            faq.header_text_over_image && has_header_image,
            "faq--header-text-over-image",
        )
        .add_if(
            faq.header_text_over_image && has_header_image,
            &format!(
                "faq--header-align-{}",
                allowed(
                    &faq.header_text_alignment,
                    &["left", "center", "right"],
                    "center"
                )
            ),
        )
        .add_if(
            faq.section_background_type == "image" && !section_image_src.is_empty(),
            "faq--background-image",
        )
        .add_if(!faq.divider_enabled, "faq--hide-dividers")
        .add_if(
            has_header_image,
            &format!(
                "faq--header-height-{}",
                allowed(&faq.header_height, &["small", "medium", "large"], "medium")
            ),
        )
        .add_if(faq.allow_multiple, "faq--multiple")
        .add_if(!faq.custom_class.trim().is_empty(), faq.custom_class.trim())
        .build();
    let style = StyleBuilder::new()
        .var(
            "--faq-gap",
            &format!("{}px", item_gap.clamp(0.0, item_gap_max)),
        )
        .var(
            "--faq-radius",
            &format!("{}px", faq.border_radius.clamp(0.0, 32.0)),
        )
        .var(
            "--faq-section-padding",
            &format!("{}px", faq.section_padding.clamp(0.0, 120.0)),
        )
        .var(
            "--faq-item-padding",
            &format!("{}px", faq.item_padding.clamp(8.0, 48.0)),
        )
        .var(
            "--faq-icon-size",
            &format!("{}px", faq.icon_size.clamp(12.0, 36.0)),
        )
        .var(
            "--faq-icon-stroke",
            &format!("{}px", faq.icon_stroke_width.clamp(1.0, 5.0)),
        )
        .var(
            "--faq-divider-width",
            &format!("{}px", faq.divider_thickness.clamp(0.0, 4.0)),
        )
        .var(
            "--faq-overlay-opacity",
            &format!("{}%", faq.header_overlay_opacity.clamp(0.0, 90.0)),
        )
        .var(
            "--faq-header-position",
            allowed(
                &faq.header_image_position,
                &["top", "center", "bottom"],
                "center",
            ),
        )
        .var(
            "--faq-header-fit",
            allowed(&faq.header_image_fit, &["cover", "contain"], "cover"),
        )
        .var(
            "--faq-header-focus-x",
            &format!("{}%", faq.header_focus_x.clamp(0.0, 100.0)),
        )
        .var("--faq-header-focus-y", &header_focus_y)
        .var(
            "--faq-heading-size",
            &format!("{}px", faq.heading_font_size.clamp(18.0, 72.0)),
        )
        .var(
            "--faq-heading-weight",
            allowed(
                &faq.heading_font_weight,
                &["400", "500", "600", "700", "800"],
                "700",
            ),
        )
        .var(
            "--faq-heading-line-height",
            &format!("{}", faq.heading_line_height.clamp(1.0, 2.0)),
        )
        .var(
            "--faq-question-line-height",
            &format!("{}", faq.question_line_height.clamp(1.0, 2.0)),
        )
        .var(
            "--faq-answer-line-height",
            &format!("{}", faq.answer_line_height.clamp(1.0, 2.0)),
        )
        .var(
            "--faq-heading-align",
            allowed(
                &faq.heading_alignment,
                &["left", "center", "right"],
                "center",
            ),
        )
        .var(
            "--faq-description-align",
            allowed(
                &faq.description_alignment,
                &["left", "center", "right"],
                "center",
            ),
        )
        .var(
            "--faq-header-text-align",
            allowed(
                &faq.header_text_alignment,
                &["left", "center", "right"],
                "center",
            ),
        )
        .var(
            "--faq-question-size",
            &format!("{}px", faq.question_font_size.clamp(12.0, 72.0)),
        )
        .var(
            "--faq-question-weight",
            allowed(
                &faq.question_font_weight,
                &["400", "500", "600", "700", "800"],
                "600",
            ),
        )
        .var(
            "--faq-question-align",
            allowed(
                &faq.question_alignment,
                &["left", "center", "right"],
                "left",
            ),
        )
        .var(
            "--faq-answer-size",
            &format!("{}px", faq.answer_font_size.clamp(10.0, 48.0)),
        )
        .var(
            "--faq-answer-weight",
            allowed(
                &faq.answer_font_weight,
                &["400", "500", "600", "700"],
                "400",
            ),
        )
        .var(
            "--faq-answer-align",
            allowed(&faq.answer_alignment, &["left", "center", "right"], "left"),
        )
        .raw_if(
            !font_family_to_css(&faq.question_font_family).is_empty(),
            &format!(
                "--faq-question-font: {}",
                font_family_to_css(&faq.question_font_family)
            ),
        )
        .raw_if(
            !font_family_to_css(&faq.heading_font_family).is_empty(),
            &format!(
                "--faq-heading-font: {}",
                font_family_to_css(&faq.heading_font_family)
            ),
        )
        .raw_if(
            !font_family_to_css(&faq.answer_font_family).is_empty(),
            &format!(
                "--faq-answer-font: {}",
                font_family_to_css(&faq.answer_font_family)
            ),
        )
        .raw_if(
            !faq.question_color.trim().is_empty(),
            &format!("--faq-question-color: {}", safe_color(&faq.question_color)),
        )
        .raw_if(
            !faq.answer_color.trim().is_empty(),
            &format!("--faq-answer-color: {}", safe_color(&faq.answer_color)),
        )
        .raw_if(
            !faq.heading_color.trim().is_empty(),
            &format!("--faq-heading-color: {}", safe_color(&faq.heading_color)),
        )
        .raw_if(
            !faq.description_color.trim().is_empty(),
            &format!(
                "--faq-description-color: {}",
                safe_color(&faq.description_color)
            ),
        )
        .raw_if(
            !faq.label_color.trim().is_empty(),
            &format!("--faq-label-color: {}", safe_color(&faq.label_color)),
        )
        .raw_if(
            !faq.label_background.trim().is_empty(),
            &format!(
                "--faq-label-background: {}",
                safe_color(&faq.label_background)
            ),
        )
        .raw_if(
            !faq.item_background_color.trim().is_empty(),
            &format!(
                "--faq-item-background: {}",
                safe_color(&faq.item_background_color)
            ),
        )
        .raw_if(
            !faq.border_color.trim().is_empty(),
            &format!("--faq-border-color: {}", safe_color(&faq.border_color)),
        )
        .raw_if(
            !faq.icon_color.trim().is_empty(),
            &format!("--faq-icon-color: {}", safe_color(&faq.icon_color)),
        )
        .raw_if(
            !faq.divider_color.trim().is_empty(),
            &format!("--faq-divider-color: {}", safe_color(&faq.divider_color)),
        )
        .raw_if(
            !faq.section_background_color.trim().is_empty(),
            &format!(
                "--faq-section-background: {}",
                safe_color(&faq.section_background_color)
            ),
        )
        .raw_if(
            !faq.section_background_gradient.trim().is_empty(),
            &format!(
                "--faq-section-gradient: {}",
                safe_gradient(&faq.section_background_gradient)
            ),
        )
        .raw_if(
            faq.section_background_type == "image" && !section_image_src.is_empty(),
            &format!(
                "--faq-section-image: url('{}')",
                escape_attr(&section_image_src)
            ),
        )
        .var(
            "--faq-section-image-position",
            allowed(
                &faq.section_background_position,
                &["top", "center", "bottom"],
                "center",
            ),
        )
        .var(
            "--faq-section-image-fit",
            allowed(&faq.section_background_fit, &["cover", "contain"], "cover"),
        )
        .var(
            "--faq-section-image-focus-x",
            &format!("{}%", faq.section_background_focus_x.clamp(0.0, 100.0)),
        )
        .var("--faq-section-image-focus-y", &section_focus_y)
        .raw_if(
            !faq.header_overlay_color.trim().is_empty(),
            &format!(
                "--faq-overlay-color: {}",
                safe_color(&faq.header_overlay_color)
            ),
        )
        .raw_if(
            !faq.header_text_color.trim().is_empty(),
            &format!(
                "--faq-header-text-color: {}",
                safe_color(&faq.header_text_color)
            ),
        )
        .raw_if(
            faq.icon_style == "custom" && !faq.icon_custom.trim().is_empty(),
            &format!(
                "--faq-custom-icon: \"{}\"",
                escape_attr(faq.icon_custom.trim())
            ),
        )
        .var(
            "--faq-question-decoration",
            text_decoration(&faq.question_text_decoration),
        )
        .var(
            "--faq-question-font-style",
            font_style(&faq.question_text_decoration),
        )
        .var(
            "--faq-answer-decoration",
            text_decoration(&faq.answer_text_decoration),
        )
        .var(
            "--faq-answer-font-style",
            font_style(&faq.answer_text_decoration),
        )
        .build_attr();

    let expose_panels_as_regions = items.len() <= 6;
    let mut rendered_items = String::new();
    let mut has_open_item = false;
    if faq.show_categories && !faq.categories.is_empty() {
        for (category_index, category) in faq
            .categories
            .iter()
            .enumerate()
            .filter(|(_, category)| !category.name.trim().is_empty())
        {
            let matching = items
                .iter()
                .enumerate()
                .filter(|(_, item)| item.category == category.name)
                .collect::<Vec<_>>();
            rendered_items.push_str(&format!("<section class=\"faq__category\" data-faq-category-index=\"{}\" data-faq-category-visible=\"{}\" data-faq-category-empty=\"{}\"><h{} class=\"faq__category-title\" data-faq-category-name>{}</h{}><div class=\"faq__items\">", category_index, category.visible, matching.is_empty(), heading_level, escape_html(category.name.trim()), heading_level));
            for (index, item) in matching {
                let requested_open = (initial_state == "selected" && item.initially_open)
                    || (initial_state == "first_open" && index == 0);
                let is_open = requested_open && (faq.allow_multiple || !has_open_item);
                has_open_item |= is_open;
                rendered_items.push_str(&render_item(
                    item,
                    index,
                    is_open,
                    heading_level,
                    &instance_id,
                    icon_style,
                    expose_panels_as_regions,
                    layout == "numbered",
                    &faq.icon_custom,
                ));
            }
            rendered_items.push_str("</div></section>");
        }
        let unassigned = items
            .iter()
            .enumerate()
            .filter(|(_, item)| {
                item.category.trim().is_empty()
                    || !faq
                        .categories
                        .iter()
                        .any(|category| category.name == item.category)
            })
            .collect::<Vec<_>>();
        if !unassigned.is_empty() {
            rendered_items.push_str("<div class=\"faq__items\">");
            for (index, item) in unassigned {
                let requested_open = (initial_state == "selected" && item.initially_open)
                    || (initial_state == "first_open" && index == 0);
                let is_open = requested_open && (faq.allow_multiple || !has_open_item);
                has_open_item |= is_open;
                rendered_items.push_str(&render_item(
                    item,
                    index,
                    is_open,
                    heading_level,
                    &instance_id,
                    icon_style,
                    expose_panels_as_regions,
                    layout == "numbered",
                    &faq.icon_custom,
                ));
            }
            rendered_items.push_str("</div>");
        }
    } else {
        rendered_items.push_str("<div class=\"faq__items\">");
        for (index, item) in items.iter().enumerate() {
            let requested_open = (initial_state == "selected" && item.initially_open)
                || (initial_state == "first_open" && index == 0);
            let is_open = requested_open && (faq.allow_multiple || !has_open_item);
            has_open_item |= is_open;
            rendered_items.push_str(&render_item(
                item,
                index,
                is_open,
                heading_level,
                &instance_id,
                icon_style,
                expose_panels_as_regions,
                layout == "numbered",
                &faq.icon_custom,
            ));
        }
        rendered_items.push_str("</div>");
    }
    let header_image = if has_header_image {
        format!(
            "<div class=\"faq__header-image\" style=\"background-image:url('{}')\" role=\"img\" aria-label=\"FAQ header image\"></div>",
            escape_attr(&header_image_src)
        )
    } else {
        String::new()
    };
    let label = if faq.show_label && !faq.section_label.trim().is_empty() {
        format!(
            "<p class=\"faq__label faq__label--{}\" data-faq-edit=\"label\">{}</p>",
            allowed(&faq.label_style, &["plain", "pill"], "plain"),
            escape_html(faq.section_label.trim())
        )
    } else {
        String::new()
    };
    let heading = if !faq.heading.trim().is_empty() {
        format!(
            "<h2 class=\"faq__title\" data-faq-edit=\"heading\">{}</h2>",
            escape_html(faq.heading.trim())
        )
    } else {
        String::new()
    };
    let description = if faq.show_description && !faq.description.trim().is_empty() {
        format!(
            "<p class=\"faq__description\" data-faq-edit=\"description\">{}</p>",
            escape_html(faq.description.trim())
        )
    } else {
        String::new()
    };

    format!(
        r#"<section class="{}"{} data-faq data-faq-mode="{}" data-faq-click-area="{}" data-faq-animation="{}" aria-label="Frequently asked questions">{}<header class="faq__header">{}{}{}{}</header><div class="faq__content">{}</div></section>{}"#,
        escape_attr(&classes),
        style,
        if faq.allow_multiple {
            "multiple"
        } else {
            "single"
        },
        allowed(&faq.click_area, &["row", "icon"], "row"),
        faq.animation_enabled,
        header_image,
        if faq.header_overlay_enabled && has_header_image {
            "<span class=\"faq__header-overlay\" aria-hidden=\"true\"></span>"
        } else {
            ""
        },
        label,
        heading,
        description,
        rendered_items,
        accordion_script(),
    )
}

fn render_item(
    item: &FaqItem,
    index: usize,
    is_open: bool,
    heading_level: u8,
    instance_id: &str,
    icon_style: &str,
    expose_as_region: bool,
    numbered: bool,
    custom_icon: &str,
) -> String {
    let button_id = format!("{}-question-{}", instance_id, index + 1);
    let panel_id = format!("{}-answer-{}", instance_id, index + 1);
    let hidden = if is_open { "" } else { " hidden" };
    let icon = render_icon(icon_style, custom_icon);
    let safe_answer = ammonia::Builder::default().clean(&item.answer).to_string();
    let region_role = if expose_as_region {
        r#" role="region""#
    } else {
        ""
    };
    format!(
        r#"<div class="faq__item" data-faq-item data-faq-item-index="{}"><h{} class="faq__heading"><button class="faq__question" type="button" id="{}" aria-expanded="{}" aria-controls="{}" data-faq-trigger><span class="faq__question-text" data-faq-edit="question">{}{}</span>{}</button></h{}><div class="faq__answer" id="{}"{} aria-labelledby="{}" data-faq-panel{}><div class="faq__answer-content" data-faq-edit="answer">{}</div></div></div>"#,
        index,
        heading_level,
        escape_attr(&button_id),
        is_open,
        escape_attr(&panel_id),
        if numbered {
            format!(
                "<span class=\"faq__number\" aria-hidden=\"true\">{:02}</span>",
                index + 1
            )
        } else {
            String::new()
        },
        escape_html(item.question.trim()),
        icon,
        heading_level,
        escape_attr(&panel_id),
        region_role,
        escape_attr(&button_id),
        hidden,
        safe_answer,
    )
}

fn render_icon(style: &str, custom: &str) -> String {
    match style {
        "plus" => {
            r#"<span class="faq__icon" aria-hidden="true"><span class="faq__icon-closed">+</span><span class="faq__icon-open">−</span></span>"#.into()
        }
        "arrow" => {
            r#"<span class="faq__icon" aria-hidden="true"><span class="faq__icon-closed">→</span><span class="faq__icon-open">↓</span></span>"#.into()
        }
        "custom" if !custom.trim().is_empty() => format!(r#"<span class="faq__icon faq__icon--custom" aria-hidden="true">{}</span>"#, escape_html(custom.trim())),
        "none" => String::new(),
        _ => {
            r#"<span class="faq__icon" aria-hidden="true"><span class="faq__chevron"></span></span>"#.into()
        }
    }
}

fn normalize_id(value: &str) -> String {
    let normalized = value
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || matches!(character, '-' | '_') {
                character
            } else {
                '-'
            }
        })
        .collect::<String>();
    format!("faq-{}", normalized.trim_matches('-'))
}

fn allowed<'a>(value: &'a str, options: &[&str], fallback: &'a str) -> &'a str {
    if options.contains(&value) {
        value
    } else {
        fallback
    }
}

fn safe_color(value: &str) -> String {
    let value = value.trim();
    if cms_plugin_utils::is_projected_color(value) { return value.to_string(); }
    if value.starts_with("light-dark(") || value.starts_with("var(--cms-only") { return "transparent".into(); }
    if value.is_empty() || value.len() > 64 {
        return "transparent".into();
    }
    if value.chars().all(|c| {
        c.is_ascii_alphanumeric() || matches!(c, '#' | '(' | ')' | ',' | '%' | '.' | '-' | ' ')
    }) {
        value.to_string()
    } else {
        "transparent".into()
    }
}

fn safe_gradient(value: &str) -> String {
    let value = value.trim();
    if value.len() <= 240
        && value.chars().all(|c| {
            c.is_ascii_alphanumeric() || matches!(c, '#' | '(' | ')' | ',' | '%' | '.' | '-' | ' ')
        })
    {
        value.to_string()
    } else {
        "linear-gradient(135deg, #eff6ff, #ffffff)".into()
    }
}

fn safe_image_url(value: &str) -> String {
    let value = value.trim();
    let lower = value.to_ascii_lowercase();
    if (lower.starts_with("https://") || lower.starts_with("http://") || value.starts_with('/'))
        && !lower.starts_with("//")
        && !lower.contains("javascript:")
        && !value.chars().any(char::is_control)
    {
        value.to_string()
    } else {
        String::new()
    }
}

fn font_family_to_css(font: &str) -> &str {
    match font {
        "" | "inherit" | "theme" | "theme-default" => "",
        "body" => "var(--theme-font-body, sans-serif)",
        "heading" => "var(--theme-font-heading, sans-serif)",
        "mono" => "var(--theme-font-mono, monospace)",
        value
            if value.chars().all(|character| {
                character.is_ascii_alphanumeric()
                    || matches!(character, ' ' | '-' | '_' | ',' | '.')
            }) =>
        {
            value
        }
        _ => "",
    }
}

fn text_decoration(values: &[String]) -> &'static str {
    if values.iter().any(|value| value == "underline") {
        "underline"
    } else {
        "none"
    }
}

fn font_style(values: &[String]) -> &'static str {
    if values.iter().any(|value| value == "italic") {
        "italic"
    } else {
        "normal"
    }
}

fn accordion_script() -> &'static str {
    r#"<script data-consent-category="necessary">(function(){document.querySelectorAll('[data-faq]:not([data-faq-ready])').forEach(function(root){root.setAttribute('data-faq-ready','');var triggers=Array.from(root.querySelectorAll('[data-faq-trigger]'));var speed=root.classList.contains('faq--animation-slow')?320:root.classList.contains('faq--animation-fast')?100:180;function setOpen(trigger,open){var panel=document.getElementById(trigger.getAttribute('aria-controls'));trigger.setAttribute('aria-expanded',String(open));if(!panel)return;if(!open&&root.dataset.faqAnimation==='true'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches&&!panel.hidden){panel.classList.add('faq__answer--closing');window.setTimeout(function(){panel.hidden=true;panel.classList.remove('faq__answer--closing');},speed);return;}panel.hidden=!open;}triggers.forEach(function(trigger,index){trigger.addEventListener('click',function(event){if(root.dataset.faqClickArea==='icon'&&root.querySelector('.faq__icon')&&event.detail>0&&!event.target.closest('.faq__icon'))return;var opening=trigger.getAttribute('aria-expanded')!=='true';if(opening&&root.dataset.faqMode!=='multiple'){triggers.forEach(function(other){if(other!==trigger)setOpen(other,false);});}setOpen(trigger,opening);});trigger.addEventListener('keydown',function(event){var next=index;if(event.key==='ArrowDown')next=(index+1)%triggers.length;else if(event.key==='ArrowUp')next=(index-1+triggers.length)%triggers.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=triggers.length-1;else return;event.preventDefault();triggers[next].focus();});});});}());</script>"#
}

bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod tests {
    #[test]
    fn projected_question_color_preserves_light_inheritance_and_dark_override() {
        let color = "var(--cms-only-dark, revert-layer) var(--cms-only-light, #abcdef)";
        let html = render_faq(&serde_json::json!({"question_color":color}).to_string(), "{}");
        assert!(html.contains(&format!("--faq-question-color: {color}")));
        assert!(!html.contains("--faq-question-color: transparent"));
        for invalid in ["light-dark(#fff, url(x))", "light-dark(#fff, #000);color:red"] {
            assert_eq!(safe_color(invalid), "transparent");
        }
        for field in ["answer_color", "heading_color", "description_color", "label_color", "label_background", "item_background_color", "border_color", "icon_color", "divider_color", "section_background_color", "header_overlay_color", "header_text_color"] {
            let mut data = serde_json::json!({"section_background_type":"color"});
            data[field] = serde_json::Value::String(color.into());
            assert!(render_faq(&data.to_string(), "{}").contains(color), "{field}");
        }
    }

    use super::*;

    #[test]
    fn default_section_uses_the_faqs_full_width_card_design() {
        let data = FaqData::default();
        assert_eq!(data.section_label, "FAQs");
        assert_eq!(data.heading, "Questions & Answers");
        assert_eq!(data.layout, "full_width");
        assert_eq!(data.container_width, "wide");
        assert_eq!(data.item_background, "gray");
        assert_eq!(data.item_border, "none");
        assert_eq!(data.icon_style, "plus");
        assert_eq!(data.icon_position, "right");
        assert_eq!(data.initial_state, "all_closed");
        assert!(data.label_color.is_empty());
        assert!(data.heading_color.is_empty());
        assert!(data.question_color.is_empty());
        assert!(data.icon_color.is_empty());
        assert_eq!(data.section_background_type, "transparent");
        assert!(data.section_background_color.is_empty());

        let html = render_faq("{}", r#"{"block_id":"default-design"}"#);
        assert!(html.contains("faq--layout-full_width"));
        assert!(html.contains("faq--width-wide"));
        assert!(html.contains("faq--item-bg-gray"));
        assert!(html.contains("faq--border-none"));
        assert!(html.contains("data-faq-edit=\"label\">FAQs</p>"));
        assert!(html.contains("data-faq-edit=\"heading\">Questions &amp; Answers</h2>"));
        assert!(html.contains("--faq-gap: 16px"));
        assert!(html.contains("--faq-radius: 12px"));
        assert!(html.contains("--faq-section-padding: 48px"));
        assert!(!html.contains("--faq-label-color:"));
        assert!(!html.contains("--faq-heading-color:"));
        assert!(!html.contains("--faq-question-color:"));
        assert!(!html.contains("--faq-icon-color:"));
        assert!(!html.contains("--faq-section-background:"));
        assert!(html.contains(r#"faq__icon-closed">+</span>"#));
        assert!(html.contains("aria-expanded=\"false\""));
    }

    #[test]
    fn renders_accessible_disclosure_markup_and_escaped_questions() {
        let html = render_faq(
            r#"{"items":[{"question":"Shipping & <returns>","answer":"<p>Within 30 days.</p>"}]}"#,
            r#"{"block_id":"block-42"}"#,
        );
        assert!(html.contains("Shipping &amp; &lt;returns&gt;"));
        assert!(html.contains(r#"id="faq-block-42-question-1""#));
        assert!(html.contains(r#"aria-controls="faq-block-42-answer-1""#));
        assert!(html.contains(r#"role="region" aria-labelledby="faq-block-42-question-1""#));
        assert!(html.contains(r#"aria-expanded="false""#));
        assert!(html.contains(r#"data-faq-panel hidden"#));
        assert!(html.contains("<p>Within 30 days.</p>"));
        assert!(html.contains(r#"data-consent-category="necessary""#));
    }

    #[test]
    fn sanitizes_executable_markup_from_rich_text_answers() {
        let html = render_faq(
            r#"{"items":[{"question":"Safe?","answer":"<p onclick=\"alert(1)\">Formatted <strong>answer</strong>.</p><a href=\"javascript:alert(2)\">Bad link</a><script data-consent-category=\"necessary\">alert(3)</script>"}]}"#,
            r#"{"block_id":"hostile"}"#,
        );

        assert!(html.contains("<strong>answer</strong>"));
        assert!(!html.contains("onclick"));
        assert!(!html.contains("javascript:"));
        assert!(!html.contains("alert(3)"));
        assert_eq!(html.matches("<script").count(), 1);
    }

    #[test]
    fn single_mode_starts_with_every_answer_closed() {
        let html = render_faq(
            r#"{"items":[{"question":"One","initially_open":true},{"question":"Two","initially_open":true}],"initial_state":"all_open","allow_multiple":false}"#,
            r#"{"block_id":"single"}"#,
        );
        assert_eq!(html.matches(r#"aria-expanded="true""#).count(), 0);
        assert_eq!(html.matches(r#"data-faq-panel hidden"#).count(), 2);
        assert!(html.contains(r#"data-faq-mode="single""#));
    }

    #[test]
    fn multiple_mode_starts_with_every_answer_closed() {
        let html = render_faq(
            r#"{"items":[{"question":"One"},{"question":"Two"}],"initial_state":"all_open","allow_multiple":true}"#,
            r#"{"block_id":"multiple"}"#,
        );
        assert_eq!(html.matches(r#"aria-expanded="true""#).count(), 0);
        assert_eq!(html.matches(r#"data-faq-panel hidden"#).count(), 2);
        assert!(html.contains(r#"data-faq-mode="multiple""#));
    }

    #[test]
    fn selected_initial_items_render_open_with_accessible_state() {
        let html = render_faq(
            r#"{"items":[{"question":"One","initially_open":true},{"question":"Two"}],"initial_state":"selected","allow_multiple":true,"layout":"two_column","heading":"Shipping FAQ","section_label":"Help","description":"Customer answers"}"#,
            r#"{"block_id":"selected"}"#,
        );
        assert_eq!(html.matches(r#"aria-expanded="true""#).count(), 1);
        assert!(html.contains("faq--layout-two_column"));
        assert!(html.contains("data-faq-mode=\"multiple\""));
        assert!(html.contains("data-faq-edit=\"heading\">Shipping FAQ"));
        assert!(html.contains("data-faq-edit=\"label\">Help"));
        assert!(html.contains("data-faq-edit=\"description\">Customer answers"));
    }

    #[test]
    fn categories_are_ordered_and_empty_categories_are_editor_managed() {
        let html = render_faq(
            r#"{"items":[{"question":"Shipping","category":"Delivery"}],"show_categories":true,"categories":[{"name":"Delivery"},{"name":"Returns"}] }"#,
            "{}",
        );
        assert!(html.find("Delivery").unwrap() < html.find("Returns").unwrap());
        assert!(html.contains("data-faq-category-empty=\"true\""));
    }

    #[test]
    fn header_and_section_background_images_are_positioned_safely() {
        let html = render_faq(
            r#"{"items":[{"question":"Image question"}],"layout":"hero_grid","header_image_enabled":true,"header_image":"/media/header.jpg","header_image_position":"bottom","header_focus_x":24,"header_overlay_enabled":true,"header_text_over_image":true,"section_background_type":"image","section_background_image":"/media/section.jpg","section_background_focus_x":30,"icon_style":"custom","icon_custom":"◇"}"#,
            "{}",
        );
        assert!(html.contains("faq--layout-hero_grid"));
        assert!(html.contains("faq--has-header-image"));
        assert!(html.contains("faq--header-text-over-image"));
        assert!(html.contains("--faq-header-focus-x: 24%"));
        assert!(html.contains("--faq-header-focus-y: 100%"));
        assert!(html.contains("--faq-section-image-focus-x: 30%"));
        assert!(html.contains("url('/media/section.jpg')"));
        assert!(html.contains("faq__icon--custom"));
    }

    #[test]
    fn skips_blank_questions_and_empty_sets() {
        assert_eq!(render_faq(r#"{"items":[]}"#, "{}"), "");
        assert_eq!(
            render_faq(r#"{"items":[{"question":"   ","answer":"Ignored"}]}"#, "{}"),
            ""
        );
    }

    #[test]
    fn clamps_appearance_and_falls_back_from_unknown_options() {
        let html = render_faq(
            r#"{"items":[{"question":"Question"}],"heading_level":9,"gap":99,"border_radius":-2,"icon_style":"bad","icon_position":"bad"}"#,
            r#"{"block_id":"unsafe id!?"}"#,
        );
        assert!(html.contains("<h6"));
        assert!(html.contains("faq--icon-chevron"));
        assert!(html.contains("faq--icon-right"));
        assert!(html.contains("--faq-gap: 32px"));
        assert!(html.contains("--faq-radius: 0px"));
        assert!(html.contains("faq-unsafe-id-question-1"));
    }
}
