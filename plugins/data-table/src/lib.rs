#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{escape_attr, escape_html, ClassBuilder, StyleBuilder};
use std::collections::HashMap;
use serde::Deserialize;
use serde_json::Value;

struct Component;

#[derive(Deserialize, Default)]
#[serde(default)]
struct RenderContext {
    block_id: String,
}

#[derive(Deserialize)]
#[serde(default)]
struct ComparisonData {
    eyebrow: String,
    title: String,
    subtitle: String,
    row_heading: String,
    plans: Vec<Plan>,
    heading_styles: HashMap<String, HeadingStyle>,
    features: Vec<Feature>,
    show_differences_only: bool,
    footnotes: String,
    desktop_layout: String,
    tablet_layout: String,
    mobile_layout: String,
    sticky_header: bool,
    striped: bool,
    bordered: bool,
    border_radius: f64,
    highlight_color: String,
    header_background: String,
    border_color: String,
    custom_class: String,
}

impl Default for ComparisonData {
    fn default() -> Self {
        Self {
            eyebrow: String::new(),
            title: "Compare your options".into(),
            subtitle: "Choose the details that matter to your visitors.".into(),
            row_heading: "Details".into(),
            plans: vec![
                Plan::new("Option A"),
                Plan::new("Option B"),
                Plan::new("Option C"),
            ],
            heading_styles: HashMap::new(),
            features: vec![
                Feature::new(
                    "First comparison point",
                    "Group (optional)",
                    vec![
                        FeatureValue::new("text", "Value A"),
                        FeatureValue::new("text", "Value B"),
                        FeatureValue::new("text", "Value C"),
                    ],
                ),
                Feature::new(
                    "Email support",
                    "Support",
                    vec![
                        FeatureValue {
                            kind: "boolean".into(),
                            included: false,
                            ..FeatureValue::default()
                        },
                        FeatureValue {
                            kind: "boolean".into(),
                            included: true,
                            ..FeatureValue::default()
                        },
                        FeatureValue {
                            kind: "boolean".into(),
                            included: true,
                            tooltip: "Replies within one business day.".into(),
                            ..FeatureValue::default()
                        },
                    ],
                ),
                Feature::new(
                    "Priority onboarding",
                    "Support",
                    vec![
                        FeatureValue::default(),
                        FeatureValue::default(),
                        FeatureValue {
                            kind: "boolean".into(),
                            included: true,
                            ..FeatureValue::default()
                        },
                    ],
                ),
            ],
            show_differences_only: false,
            footnotes: String::new(),
            desktop_layout: "table".into(),
            tablet_layout: "cards".into(),
            mobile_layout: "cards".into(),
            sticky_header: true,
            striped: false,
            bordered: true,
            border_radius: 8.0,
            highlight_color: String::new(),
            header_background: String::new(),
            border_color: String::new(),
            custom_class: String::new(),
        }
    }
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct Plan {
    name: String,
    primary_value_label: String,
    #[serde(rename = "primary_value", alias = "price")]
    price: String,
    #[serde(rename = "primary_value_note", alias = "price_condition")]
    price_condition: String,
    description: String,
    bullet_list: String,
    note: String,
    highlighted: bool,
    highlight_label: String,
    highlight_variant: String,
    highlight_icon: String,
    highlight_icon_position: String,
    highlight_icon_left: String,
    highlight_icon_right: String,
    cta_label: String,
    cta_url: String,
    background_color: String,
    text_color: String,
    padding: f64,
    border_color: String,
    border_width: String,
    border_radius: String,
    heading_elements: Vec<String>,
}

impl Plan {
    fn new(name: &str) -> Self {
        Self {
            name: name.into(),
            primary_value_label: String::new(),
            price: String::new(),
            price_condition: String::new(),
            description: String::new(),
            bullet_list: String::new(),
            note: String::new(),
            highlighted: false,
            highlight_label: "Highlighted".into(),
            highlight_variant: "default".into(),
            highlight_icon: String::new(),
            highlight_icon_position: "left".into(),
            highlight_icon_left: String::new(),
            highlight_icon_right: String::new(),
            cta_label: String::new(),
            cta_url: String::new(),
            background_color: String::new(),
            text_color: String::new(),
            padding: 0.0,
            border_color: String::new(),
            border_width: "theme".into(),
            border_radius: "theme".into(),
            heading_elements: vec!["name".into(), "value_label".into(), "value".into(), "value_note".into(), "description".into()],
        }
    }
}

fn option_style_attr(plan: &Plan, include_radius: bool) -> String {
    let mut style = StyleBuilder::new();
    if !plan.background_color.trim().is_empty() {
        style = style.prop("background-color", plan.background_color.trim());
    }
    if !plan.text_color.trim().is_empty() {
        style = style.var("--theme-text", plan.text_color.trim());
    }
    if plan.padding.is_finite() && plan.padding > 0.0 {
        style = style.prop("padding", &format!("{}px", plan.padding));
    }
    if !plan.border_color.trim().is_empty() {
        style = style.prop("border-color", plan.border_color.trim());
    }
    let border_width = match plan.border_width.as_str() {
        "none" => Some("0px"),
        "thin" => Some("1px"),
        "normal" => Some("2px"),
        "thick" => Some("4px"),
        _ => None,
    };
    if let Some(width) = border_width {
        style = style.prop("border-width", width);
        if width != "0px" {
            style = style.prop("border-style", "solid");
        }
    }
    if include_radius {
        let radius = match plan.border_radius.as_str() {
            "none" => Some("0"),
            "sm" => Some("0.375rem"),
            "md" => Some("0.5rem"),
            "lg" => Some("0.75rem"),
            "xl" => Some("1rem"),
            _ => None,
        };
        if let Some(radius) = radius {
            style = style.prop("border-radius", radius);
        }
    }
    style.build_attr()
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct HeadingStyle {
    font_family: String,
    font_size: f64,
    font_weight: String,
    color: String,
    text_decoration: Vec<String>,
    alignment: String,
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct Feature {
    label: String,
    group: String,
    values: Vec<FeatureValue>,
}

impl Feature {
    fn new(label: &str, group: &str, values: Vec<FeatureValue>) -> Self {
        Self {
            label: label.into(),
            group: group.into(),
            values,
        }
    }
}

#[derive(Deserialize, Default, Clone)]
#[serde(default)]
struct FeatureValue {
    #[serde(rename = "type")]
    kind: String,
    included: bool,
    value: String,
    condition: String,
    url: String,
    icon: String,
    accessible_label: String,
    tooltip: String,
    tooltip_label: String,
    included_label: String,
    excluded_label: String,
    fallback_label: String,
}

impl FeatureValue {
    fn new(kind: &str, value: &str) -> Self {
        Self {
            kind: kind.into(),
            value: value.into(),
            ..Self::default()
        }
    }
}

impl Guest for Component {
    fn render(data: String, context: String) -> String {
        render_comparison_with_context(&data, &context)
    }
}

/// Native entry point used by tests and browser fixtures.
pub fn render_comparison(data: &str) -> String {
    render_comparison_with_context(data, "{}")
}

pub fn render_comparison_with_context(data: &str, context: &str) -> String {
    let raw: Value = serde_json::from_str(data).unwrap_or(Value::Null);
    let mut comparison: ComparisonData = serde_json::from_value(raw.clone()).unwrap_or_default();
    let context: RenderContext = serde_json::from_str(context).unwrap_or_default();
    let instance_id = normalize_id(if context.block_id.trim().is_empty() {
        "comparison"
    } else {
        context.block_id.trim()
    });
    let title_id = format!("{instance_id}-title");
    if raw.get("plans").is_none() {
        if let (Some(columns), Some(rows)) = (raw.get("columns"), raw.get("rows")) {
            migrate_legacy(&mut comparison, columns, rows);
        }
    }
    if comparison.plans.is_empty() {
        return String::new();
    }

    let desktop = allowed(&comparison.desktop_layout, &["table", "cards"], "table");
    let tablet = allowed(&comparison.tablet_layout, &["cards", "scroll"], "cards");
    let mobile = allowed(&comparison.mobile_layout, &["cards", "scroll"], "cards");
    let classes = ClassBuilder::new("plan-comparison")
        .add(&format!("plan-comparison--desktop-{desktop}"))
        .add(&format!("plan-comparison--tablet-{tablet}"))
        .add(&format!("plan-comparison--mobile-{mobile}"))
        .add_if(comparison.sticky_header, "plan-comparison--sticky")
        .add_if(comparison.striped, "plan-comparison--striped")
        .add_if(comparison.bordered, "plan-comparison--bordered")
        .add_if(
            comparison.show_differences_only,
            "plan-comparison--differences",
        )
        .add_if(
            !comparison.custom_class.trim().is_empty(),
            comparison.custom_class.trim(),
        )
        .build();
    let style = StyleBuilder::new()
        .var(
            "--comparison-plan-count",
            &comparison.plans.len().to_string(),
        )
        .var(
            "--comparison-radius",
            &format!("{}px", comparison.border_radius.clamp(0.0, 32.0)),
        )
        .var_if(
            !comparison.highlight_color.trim().is_empty(),
            "--comparison-highlight",
            comparison.highlight_color.trim(),
        )
        .var_if(
            !comparison.header_background.trim().is_empty(),
            "--comparison-header-background",
            comparison.header_background.trim(),
        )
        .var_if(
            !comparison.border_color.trim().is_empty(),
            "--comparison-border",
            comparison.border_color.trim(),
        )
        .build_attr();

    let visible_features: Vec<&Feature> = comparison
        .features
        .iter()
        .filter(|feature| {
            !comparison.show_differences_only || differs(&feature.values, comparison.plans.len())
        })
        .collect();
    let table = render_table(&comparison, &visible_features);
    let cards = render_plan_cards(&comparison, &visible_features);
    let heading = if comparison.title.trim().is_empty() {
        "Comparison"
    } else {
        comparison.title.trim()
    };
    let title = if comparison.title.trim().is_empty() {
        String::new()
    } else {
        format!(
            "<h2 class=\"plan-comparison__title\" data-comparison-edit=\"title\">{}</h2>",
            escape_html(comparison.title.trim())
        )
    };
    let eyebrow = if comparison.eyebrow.trim().is_empty() { String::new() } else {
        format!("<p class=\"plan-comparison__eyebrow\" data-comparison-edit=\"eyebrow\">{}</p>", escape_html(comparison.eyebrow.trim()))
    };
    let subtitle = if comparison.subtitle.trim().is_empty() {
        String::new()
    } else {
        format!(
            "<p class=\"plan-comparison__subtitle\" data-comparison-edit=\"subtitle\">{}</p>",
            escape_html(comparison.subtitle.trim())
        )
    };
    let footnotes = if comparison.footnotes.trim().is_empty() {
        String::new()
    } else {
        format!(
            "<div class=\"plan-comparison__footnotes\" data-comparison-edit=\"footnotes\">{}</div>",
            escape_html(comparison.footnotes.trim())
        )
    };
    let needs_keyboard_scroll = desktop == "table" || tablet == "scroll" || mobile == "scroll";
    let tabindex = if needs_keyboard_scroll {
        r#" tabindex="0""#
    } else {
        ""
    };
    let title_markup = if title.is_empty() {
        format!(
            "<h2 class=\"plan-comparison__title\" id=\"{}\" data-comparison-edit=\"title\">{}</h2>",
            escape_attr(&title_id),
            escape_html(heading)
        )
    } else {
        title.replace(
            "<h2 class=\"plan-comparison__title\" data-comparison-edit=\"title\">",
            &format!(
                "<h2 class=\"plan-comparison__title\" id=\"{}\" data-comparison-edit=\"title\">",
                escape_attr(&title_id)
            ),
        )
    };

    format!(
        r#"<section class="{}"{} aria-labelledby="{}"><header class="plan-comparison__intro">{}</header><div class="plan-comparison__table-wrap" role="region" aria-label="{}"{}>{}</div>{}{}</section>"#,
        escape_attr(&classes),
        style,
        escape_attr(&title_id),
        format!("{}{}{}", eyebrow, title_markup, subtitle),
        escape_attr(heading),
        tabindex,
        table,
        cards,
        footnotes
    )
}

fn render_table(comparison: &ComparisonData, features: &[&Feature]) -> String {
    let head = comparison
        .plans
        .iter()
        .enumerate()
        .map(|(index, plan)| render_plan_header(plan, index, &comparison.heading_styles))
        .collect::<String>();
    let mut groups: Vec<(String, Vec<(usize, &Feature)>)> = Vec::new();
    for (index, feature) in features.iter().enumerate() {
        let feature_index = comparison
            .features
            .iter()
            .position(|source| std::ptr::eq(source, *feature))
            .unwrap_or(index);
        let group = feature.group.trim().to_string();
        match groups.last_mut() {
            Some((name, rows)) if name == &group => rows.push((feature_index, *feature)),
            _ => groups.push((group, vec![(feature_index, *feature)])),
        }
    }
    let body = groups.into_iter().map(|(group, rows)| {
        let group_heading = if group.is_empty() { String::new() } else {
            let group_index = rows.first().map(|(index, _)| *index).unwrap_or(0);
            format!("<tr class=\"plan-comparison__group-row\"><th scope=\"rowgroup\" colspan=\"{}\"><span{}{}>{}</span></th></tr>", comparison.plans.len() + 1, edit_marker("row_group", Some(group_index), None), heading_style_attr(&comparison.heading_styles, "table_group"), escape_html(&group))
        };
        let rows_html = rows.into_iter().map(|(index, feature)| {
            let cells = comparison.plans.iter().enumerate().map(|(plan_index, plan)| {
                let value = feature.values.get(plan_index).cloned().unwrap_or_default();
                format!("<td class=\"plan-comparison__value\" data-feature=\"{}\" data-plan=\"{}\" data-plan-name=\"{}\"{}>{}</td>", index, plan_index, escape_attr(&plan.name), option_style_attr(plan, false), render_value(&value, index, plan_index, &comparison.heading_styles))
            }).collect::<String>();
            format!("<tr class=\"plan-comparison__feature-row\"><th scope=\"row\"><span{}{}>{}</span></th>{}</tr>", edit_marker("row_label", Some(index), None), heading_style_attr(&comparison.heading_styles, "table_row_label"), escape_html(if feature.label.trim().is_empty() { "Comparison point" } else { feature.label.trim() }), cells)
        }).collect::<String>();
        format!("<tbody>{}{}</tbody>", group_heading, rows_html)
    }).collect::<String>();
    format!(
        "<table class=\"plan-comparison__table\"><caption class=\"visually-hidden\">{}</caption><thead><tr><th scope=\"col\"><span data-comparison-edit=\"row_heading\"{}>{}</span></th>{}</tr></thead>{}</table>",
        escape_html(if comparison.title.trim().is_empty() { "Comparison" } else { comparison.title.trim() }),
        heading_style_attr(&comparison.heading_styles, "table_column_heading"),
        escape_html(if comparison.row_heading.trim().is_empty() { "Details" } else { comparison.row_heading.trim() }), head, body
    )
}

fn render_plan_header(plan: &Plan, index: usize, styles: &HashMap<String, HeadingStyle>) -> String {
    let class = if plan.highlighted {
        " plan-comparison__plan--highlighted"
    } else {
        ""
    };
    format!("<th scope=\"col\" class=\"plan-comparison__plan{}\" data-plan-column=\"{}\"{}>{}</th>", class, index, option_style_attr(plan, false), render_plan_heading_content(plan, index, styles, false, None))
}

fn plan_heading_elements(plan: &Plan) -> Vec<String> {
    if !plan.heading_elements.is_empty() { return plan.heading_elements.clone(); }
    let mut defaults = vec!["name"];
    if !plan.primary_value_label.trim().is_empty() { defaults.push("value_label"); }
    if !plan.price.trim().is_empty() { defaults.push("value"); }
    if !plan.price_condition.trim().is_empty() { defaults.push("value_note"); }
    if !plan.description.trim().is_empty() { defaults.push("description"); }
    if !plan.bullet_list.trim().is_empty() { defaults.push("list"); }
    if !plan.note.trim().is_empty() { defaults.push("note"); }
    if plan.highlighted { defaults.push("badge"); }
    if !plan.cta_label.trim().is_empty() { defaults.push("cta"); }
    defaults.into_iter().map(str::to_string).collect()
}

fn render_plan_heading_content(plan: &Plan, index: usize, styles: &HashMap<String, HeadingStyle>, card_layout: bool, badge_reference: Option<&Plan>) -> String {
    let mut elements = plan_heading_elements(plan);
    let has_badge = plan.highlighted && elements.iter().any(|key| key == "badge");
    if !elements.iter().any(|key| key == "badge") {
        if let Some(reference) = badge_reference {
            let reference_elements = plan_heading_elements(reference);
            let badge_position = reference_elements.iter().position(|key| key == "badge").unwrap();
            // Locate the slot relative to shared elements, preserving authored
            // ordering even when the other card omits optional heading fields.
            let next = reference_elements[badge_position + 1..].iter()
                .find_map(|key| elements.iter().position(|element| element == key));
            let previous = reference_elements[..badge_position].iter().rev()
                .find_map(|key| elements.iter().position(|element| element == key).map(|position| position + 1));
            elements.insert(next.or(previous).unwrap_or(0), "badge".into());
        }
    }
    elements.iter().map(|key| match key.as_str() {
        "name" => {
            let tag = if card_layout { "h3" } else { "span" };
            format!("<{tag} class=\"plan-comparison__plan-name\"{}{}>{}</{tag}>", edit_marker("option_name", None, Some(index)), heading_style_attr(styles, "option_name"), escape_html(if plan.name.trim().is_empty() { "Option" } else { plan.name.trim() }))
        }
        "value_label" => render_primary_label(plan, index, styles),
        "value" => render_primary_value(plan, index, styles),
        "value_note" if !plan.price_condition.trim().is_empty() => format!("<span class=\"plan-comparison__condition\"{}{}>{}</span>", edit_marker("option_value_note", None, Some(index)), heading_style_attr(styles, "option_value_note"), escape_html(plan.price_condition.trim())),
        "description" if !plan.description.trim().is_empty() => format!("<span class=\"plan-comparison__description\"{}{}>{}</span>", edit_marker("option_description", None, Some(index)), heading_style_attr(styles, "option_description"), escape_html(plan.description.trim())),
        "list" => {
            let items = plan.bullet_list.lines().enumerate().filter(|(_, line)| !line.trim().is_empty()).map(|(line_index, line)| {
                format!("<li><span{}>{}</span></li>", edit_marker("option_list", Some(line_index), Some(index)), escape_html(line.trim()))
            }).collect::<String>();
            if items.is_empty() { String::new() } else { format!("<ul class=\"plan-comparison__list\"{}>{}</ul>", heading_style_attr(styles, "option_list"), items) }
        },
        "note" if !plan.note.trim().is_empty() => format!("<p class=\"plan-comparison__note\"{}{}>{}</p>", edit_marker("option_note", None, Some(index)), heading_style_attr(styles, "option_note"), escape_html(plan.note.trim())),
        "badge" if has_badge => render_badge(plan, Some(index), styles),
        "badge" => badge_reference.map(|reference| render_badge(reference, None, styles)).unwrap_or_default(),
        "cta" => render_cta(plan, index, styles),
        _ => String::new(),
    }).filter(|markup| !markup.is_empty()).collect::<Vec<_>>().join(" ")
}

fn render_primary_label(plan: &Plan, index: usize, styles: &HashMap<String, HeadingStyle>) -> String {
    if plan.primary_value_label.trim().is_empty() { return String::new(); }
    format!(
        "<span class=\"plan-comparison__primary-label\"{}{}>{}</span>",
        edit_marker("option_value_label", None, Some(index)),
        heading_style_attr(styles, "option_value_label"),
        escape_html(plan.primary_value_label.trim())
    )
}

fn render_primary_value(plan: &Plan, index: usize, styles: &HashMap<String, HeadingStyle>) -> String {
    if plan.price.trim().is_empty() { return String::new(); }
    format!(
        "<span class=\"plan-comparison__price\"{}{}>{}</span>",
        edit_marker("option_value", None, Some(index)),
        heading_style_attr(styles, "option_value"),
        escape_html(plan.price.trim())
    )
}

fn heading_style_attr(styles: &HashMap<String, HeadingStyle>, key: &str) -> String {
    let Some(style) = styles.get(key) else { return String::new(); };
    let mut styles = Vec::new();
    let family = match style.font_family.as_str() {
        "" | "inherit" | "theme" | "theme-default" => "",
        "body" => "var(--theme-font-body, sans-serif)",
        "heading" => "var(--theme-font-heading, sans-serif)",
        "mono" => "var(--theme-font-mono, monospace)",
        value if value.bytes().all(|byte| byte.is_ascii_alphanumeric() || b" ,-'\"".contains(&byte)) => value,
        _ => "",
    };
    if !family.is_empty() { styles.push(format!("font-family:{}", family)); }
    if (1.0..=64.0).contains(&style.font_size) { styles.push(format!("font-size:{}px", style.font_size)); }
    if ["400", "500", "600", "700"].contains(&style.font_weight.as_str()) { styles.push(format!("font-weight:{}", style.font_weight)); }
    if cms_plugin_utils::is_projected_color(&style.color) || (style.color.len() == 7 && style.color.starts_with('#') && style.color[1..].bytes().all(|byte| byte.is_ascii_hexdigit())) { styles.push(format!("color:{}", style.color)); }
    if ["left", "center", "right"].contains(&style.alignment.as_str()) { styles.push(format!("text-align:{}", style.alignment)); }
    let mut decorations = Vec::new();
    if style.text_decoration.iter().any(|item| item == "underline") { decorations.push("underline"); }
    if style.text_decoration.iter().any(|item| item == "line-through") { decorations.push("line-through"); }
    if !decorations.is_empty() { styles.push(format!("text-decoration:{}", decorations.join(" "))); }
    if style.text_decoration.iter().any(|item| item == "bold") { styles.push("font-weight:700".to_string()); }
    if style.text_decoration.iter().any(|item| item == "italic") { styles.push("font-style:italic".to_string()); }
    if styles.is_empty() { String::new() } else { format!(" style=\"{}\"", escape_attr(&styles.join(";"))) }
}

fn render_plan_cards(comparison: &ComparisonData, features: &[&Feature]) -> String {
    let badge_reference = comparison.plans.iter().find(|plan|
        plan.highlighted && plan_heading_elements(plan).iter().any(|key| key == "badge"));
    let cards = comparison.plans.iter().enumerate().map(|(plan_index, plan)| {
        let mut feature_list = String::new();
        let mut previous_group = String::new();
        let mut group_open = false;
        for feature in features.iter() {
            let feature_index = comparison.features.iter().position(|source| std::ptr::eq(source, *feature)).unwrap_or(0);
            let group = feature.group.trim().to_string();
            if !group_open || group != previous_group {
                if group_open { feature_list.push_str("</dl></div>"); }
                feature_list.push_str("<div class=\"plan-comparison__card-group\">");
                if !group.is_empty() { feature_list.push_str(&format!("<h4><span{}{}>{}</span></h4>", edit_marker("row_group", Some(feature_index), None), heading_style_attr(&comparison.heading_styles, "table_group"), escape_html(&group))); }
                feature_list.push_str("<dl>");
                previous_group = group;
                group_open = true;
            }
            let value = feature.values.get(plan_index).cloned().unwrap_or_default();
            feature_list.push_str(&format!("<div class=\"plan-comparison__card-feature\"><dt><span{}{}>{}</span></dt><dd>{}</dd></div>", edit_marker("row_label", Some(feature_index), None), heading_style_attr(&comparison.heading_styles, "table_row_label"), escape_html(if feature.label.trim().is_empty() { "Comparison point" } else { feature.label.trim() }), render_value(&value, feature_index, plan_index, &comparison.heading_styles)));
        }
        if group_open { feature_list.push_str("</dl></div>"); }
        let class = if plan.highlighted { " plan-comparison__card--highlighted" } else { "" };
        format!("<article class=\"plan-comparison__card{}\" data-plan-column=\"{}\"{}><div class=\"plan-comparison__card-heading\">{}</div><div class=\"plan-comparison__card-features\">{}</div></article>", class, plan_index, option_style_attr(plan, true), render_plan_heading_content(plan, plan_index, &comparison.heading_styles, true, badge_reference), feature_list)
    }).collect::<String>();
    format!(
        "<div class=\"plan-comparison__cards\" aria-label=\"Comparison options and details\">{}</div>",
        cards
    )
}

fn render_cta(plan: &Plan, option_index: usize, styles: &HashMap<String, HeadingStyle>) -> String {
    let (Some(url), label) = (safe_url(&plan.cta_url), plan.cta_label.trim()) else {
        return String::new();
    };
    if label.is_empty() {
        return String::new();
    }
    format!(
        "<a class=\"plan-comparison__cta\" href=\"{}\"><span{}{}>{}</span></a>",
        escape_attr(url),
        edit_marker("option_cta", None, Some(option_index)),
        heading_style_attr(styles, "option_cta"),
        escape_html(label)
    )
}

fn render_badge(plan: &Plan, option_index: Option<usize>, styles: &HashMap<String, HeadingStyle>) -> String {
    if !plan.highlighted {
        return String::new();
    }
    let label = if plan.highlight_label.trim().is_empty() {
        "Highlighted"
    } else {
        plan.highlight_label.trim()
    };
    let variant = match plan.highlight_variant.as_str() {
        "pill" | "ghost" | "outline" | "success" | "warning" | "info" | "danger" => plan.highlight_variant.as_str(),
        _ => "default",
    };
    let (left_icon, right_icon) = comparison_badge_icons(plan);
    format!(
        "<span class=\"plan-comparison__badge plan-comparison__badge--{}{}\"{}>{}<span{}{}>{}</span>{}</span>",
        escape_attr(variant),
        if option_index.is_none() { " plan-comparison__badge--spacer" } else { "" },
        if option_index.is_none() { " aria-hidden=\"true\" inert" } else { "" },
        render_comparison_badge_icon(left_icon, "left"),
        option_index.map(|index| edit_marker("option_badge", None, Some(index))).unwrap_or_default(),
        heading_style_attr(styles, "option_badge"),
        escape_html(label),
        render_comparison_badge_icon(right_icon, "right")
    )
}

fn comparison_badge_icons(plan: &Plan) -> (&str, &str) {
    match plan.highlight_icon_position.as_str() {
        "both" => (if plan.highlight_icon_left.is_empty() { &plan.highlight_icon } else { &plan.highlight_icon_left }, if plan.highlight_icon_right.is_empty() { &plan.highlight_icon } else { &plan.highlight_icon_right }),
        "right" => ("", &plan.highlight_icon),
        _ => (&plan.highlight_icon, ""),
    }
}

fn render_comparison_badge_icon(value: &str, position: &str) -> String {
    let value = value.trim();
    if value.is_empty() { return String::new(); }
    let content = if value.starts_with("<svg") && value.ends_with("</svg>") { value.to_string() } else { escape_html(value) };
    format!("<span class=\"plan-comparison__badge-icon plan-comparison__badge-icon--{}\" aria-hidden=\"true\">{}</span>", escape_attr(position), content)
}

fn edit_marker(field: &str, row_index: Option<usize>, option_index: Option<usize>) -> String {
    let row = row_index
        .map(|index| format!(" data-row-index=\"{index}\""))
        .unwrap_or_default();
    let option = option_index
        .map(|index| format!(" data-option-index=\"{index}\""))
        .unwrap_or_default();
    format!(
        " data-comparison-edit=\"{}\"{}{}",
        escape_attr(field),
        row,
        option
    )
}

fn render_value(value: &FeatureValue, row_index: usize, option_index: usize, styles: &HashMap<String, HeadingStyle>) -> String {
    let marker = |field| edit_marker(field, Some(row_index), Some(option_index));
    let rendered = match value.kind.as_str() {
        "boolean" => {
            let fallback = if value.included {
                "Included"
            } else {
                "Not included"
            };
            let label = if value.included {
                value.included_label.trim()
            } else {
                value.excluded_label.trim()
            };
            let label = if label.is_empty() { fallback } else { label };
            format!("<span class=\"plan-comparison__boolean\" aria-label=\"{}\"><span aria-hidden=\"true\">{}</span><span{}>{}</span></span>", escape_attr(label), if value.included { "✓" } else { "×" }, marker(if value.included { "cell_included_label" } else { "cell_excluded_label" }), escape_html(label))
        }
        "number" | "text" => {
            let is_fallback = value.value.trim().is_empty();
            let text = if is_fallback {
                if value.fallback_label.trim().is_empty() {
                    "Not available"
                } else {
                    value.fallback_label.trim()
                }
            } else {
                value.value.trim()
            };
            format!(
                "<span{}>{}</span>",
                marker(if is_fallback {
                    "cell_fallback_label"
                } else {
                    "cell_value"
                }),
                escape_html(text)
            )
        }
        "price" => {
            let is_fallback = value.value.trim().is_empty();
            let amount = escape_html(if is_fallback {
                if value.fallback_label.trim().is_empty() {
                    "Not available"
                } else {
                    value.fallback_label.trim()
                }
            } else {
                value.value.trim()
            });
            let amount = format!(
                "<span{}>{}</span>",
                marker(if is_fallback {
                    "cell_fallback_label"
                } else {
                    "cell_value"
                }),
                amount
            );
            if value.condition.trim().is_empty() {
                amount
            } else {
                format!(
                    "{} <span class=\"plan-comparison__value-condition\"{}>{}</span>",
                    amount,
                    marker("cell_condition"),
                    escape_html(value.condition.trim())
                )
            }
        }
        "tooltip" => {
            let is_fallback = value.value.trim().is_empty();
            let text = if is_fallback {
                if value.fallback_label.trim().is_empty() {
                    "More details"
                } else {
                    value.fallback_label.trim()
                }
            } else {
                value.value.trim()
            };
            format!(
                "<span{}>{}</span>",
                marker(if is_fallback {
                    "cell_fallback_label"
                } else {
                    "cell_value"
                }),
                escape_html(text)
            )
        }
        "link" => match (safe_url(&value.url), value.value.trim()) {
            (Some(url), label) if !label.is_empty() => format!(
                "<a href=\"{}\"><span{}>{}</span></a>",
                escape_attr(url),
                marker("cell_value"),
                escape_html(label)
            ),
            _ => format!(
                "<span{}>{}</span>",
                marker("cell_fallback_label"),
                escape_html(if value.fallback_label.trim().is_empty() {
                    "Not available"
                } else {
                    value.fallback_label.trim()
                })
            ),
        },
        "icon" => {
            let has_accessible_label = !value.accessible_label.trim().is_empty();
            let accessible = if !has_accessible_label {
                if value.fallback_label.trim().is_empty() {
                    "Not available"
                } else {
                    value.fallback_label.trim()
                }
            } else {
                value.accessible_label.trim()
            };
            format!("<span class=\"plan-comparison__icon-value\"><span aria-hidden=\"true\">{}</span><span{}>{}</span></span>", icon_symbol(&value.icon), marker(if has_accessible_label { "cell_accessible_label" } else { "cell_fallback_label" }), escape_html(accessible))
        }
        _ => format!(
            "<span{}>{}</span>",
            marker("cell_fallback_label"),
            escape_html(if value.fallback_label.trim().is_empty() {
                "Not available"
            } else {
                value.fallback_label.trim()
            })
        ),
    };
    let tooltip = if value.tooltip.trim().is_empty() {
        String::new()
    } else {
        format!("<details class=\"plan-comparison__tooltip\"><summary><span{}>{}</span></summary><div{}>{}</div></details>", marker("cell_tooltip_label"), escape_html(if value.tooltip_label.trim().is_empty() { "Details" } else { value.tooltip_label.trim() }), marker("cell_tooltip"), escape_html(value.tooltip.trim()))
    };
    format!(
        "<span class=\"plan-comparison__value-content\"{}>{}{}</span>",
        heading_style_attr(styles, "table_value"), rendered, tooltip
    )
}

fn icon_symbol(icon: &str) -> &'static str {
    match icon {
        "cross" => "×",
        "star" => "★",
        "info" => "ⓘ",
        "arrow" => "→",
        _ => "✓",
    }
}

fn normalize_id(value: &str) -> String {
    let normalized: String = value
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || character == '-' || character == '_' {
                character
            } else {
                '-'
            }
        })
        .collect();
    if normalized.is_empty() {
        "comparison".into()
    } else {
        normalized
    }
}

fn safe_url(value: &str) -> Option<&str> {
    let url = value.trim();
    if url.is_empty() {
        return None;
    }
    let lower = url.to_ascii_lowercase();
    if lower.starts_with("javascript:")
        || lower.starts_with("data:")
        || lower.starts_with("vbscript:")
    {
        return None;
    }
    if lower.starts_with("https://")
        || lower.starts_with("http://")
        || lower.starts_with("mailto:")
        || lower.starts_with("tel:")
        || url.starts_with('/')
        || url.starts_with('#')
        || !url.contains(':')
    {
        Some(url)
    } else {
        None
    }
}

fn differs(values: &[FeatureValue], plan_count: usize) -> bool {
    if plan_count < 2 {
        return false;
    }
    let first = values.first().cloned().unwrap_or_default();
    (1..plan_count)
        .any(|index| !same_value(&first, &values.get(index).cloned().unwrap_or_default()))
}

fn same_value(left: &FeatureValue, right: &FeatureValue) -> bool {
    left.kind == right.kind
        && left.included == right.included
        && left.value == right.value
        && left.condition == right.condition
        && left.url == right.url
        && left.icon == right.icon
        && left.accessible_label == right.accessible_label
        && left.tooltip == right.tooltip
}

fn migrate_legacy(comparison: &mut ComparisonData, columns: &Value, rows: &Value) {
    let Some(columns) = columns.as_array() else {
        return;
    };
    if columns.len() < 2 {
        return;
    }
    comparison.plans = columns
        .iter()
        .skip(1)
        .map(|column| Plan {
            name: column
                .get("heading")
                .and_then(Value::as_str)
                .unwrap_or("Plan")
                .into(),
            cta_label: String::new(),
            ..Plan::default()
        })
        .collect();
    comparison.features = rows
        .as_array()
        .into_iter()
        .flatten()
        .map(|row| {
            let cells = row.get("cells").and_then(Value::as_array);
            let label = cells
                .and_then(|values| values.first())
                .and_then(Value::as_str)
                .unwrap_or("Feature");
            let values = (0..comparison.plans.len())
                .map(|index| {
                    FeatureValue::new(
                        "text",
                        cells
                            .and_then(|cells| cells.get(index + 1))
                            .and_then(Value::as_str)
                            .unwrap_or(""),
                    )
                })
                .collect();
            Feature::new(label, "", values)
        })
        .collect();
}

fn allowed<'a>(value: &'a str, choices: &[&str], fallback: &'a str) -> &'a str {
    if choices.contains(&value) {
        value
    } else {
        fallback
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn projected_heading_colors_reach_actual_option_output() {
        for color in ["light-dark(#123456, #abcdef)", "light-dark(#123456, #123456)", "var(--cms-only-dark, revert-layer) var(--cms-only-light, #abcdef)"] {
            let html = render_comparison(&serde_json::json!({"plans":[{"name":"First"}],"heading_styles":{"option_name":{"color":color}}}).to_string());
            assert!(html.contains(&format!("color:{color}")), "{color}");
        }
        let html = render_comparison(&serde_json::json!({"plans":[{"name":"First"}],"heading_styles":{"option_name":{"color":"light-dark(#fff, url(x))"}}}).to_string());
        assert!(!html.contains("url(x)"));
    }

    use super::*;
    use serde_json::json;

    fn comparison_data() -> &'static str {
        r##"{
            "title":"Plan comparison",
            "plans":[
              {"name":"Basic","price":"$0","cta_label":"Start","cta_url":"/start"},
              {"name":"Pro","price":"$20","highlighted":true,"highlight_label":"Popular","cta_label":"Choose Pro","cta_url":"/pro"}
            ],
            "features":[
              {"label":"Projects","group":"Usage","values":[{"type":"number","value":"3"},{"type":"number","value":"20"}]},
              {"label":"Email support","group":"Support","values":[{"type":"boolean","included":false},{"type":"boolean","included":true,"tooltip":"Replies in one day."}]}
            ]
        }"##
    }

    #[test]
    fn renders_plan_content_semantic_table_and_recommended_badge() {
        let html = render_comparison(comparison_data());
        assert!(html.contains("<th scope=\"col\" class=\"plan-comparison__plan"));
        assert!(html.contains("<article class=\"plan-comparison__card\" data-plan-column=\"0\""));
        assert!(html.contains("Email support"));
        assert!(html.contains("Popular"));
        assert!(html.contains("$20"));
        assert!(html.contains("href=\"/pro\""));
        assert!(html.contains("Usage"));
    }

    #[test]
    fn reserves_missing_card_badges_without_edit_targets_or_table_placeholders() {
        let data = json!({
            "plans": [
                {"name":"Basic", "primary_value":"Free", "heading_elements":["name","value"]},
                {"name":"Pro", "primary_value":"Paid", "highlighted":true,
                 "highlight_label":"A longer badge", "highlight_variant":"outline",
                 "heading_elements":["name","badge","value"]}
            ],
            "features": []
        });
        let html = render_comparison(&data.to_string());
        let (table, cards) = html.split_once("class=\"plan-comparison__cards\"").unwrap();
        assert!(!table.contains("badge--spacer"));
        let basic = cards.split("</article>").next().unwrap();
        assert_eq!(cards.matches("badge--spacer").count(), 1);
        let spacer = basic.split("plan-comparison__badge--outline").nth(1).unwrap();
        assert!(spacer.starts_with(" plan-comparison__badge--spacer\" aria-hidden=\"true\" inert"));
        assert!(!basic.contains("data-comparison-edit=\"option_badge\""));
        assert!(basic.find("option_name").unwrap() < basic.find("badge--spacer").unwrap());
        assert!(basic.find("badge--spacer").unwrap() < basic.find("option_value").unwrap());
        assert!(basic.contains("A longer badge"));

        let mut no_badges = data;
        no_badges["plans"][1]["highlighted"] = json!(false);
        assert!(!render_comparison(&no_badges.to_string()).contains("badge--spacer"));
    }

    #[test]
    fn missing_badge_slots_follow_shared_elements_and_preserve_saved_order() {
        let html = render_comparison(&json!({
            "plans": [
                {"name":"Basic", "description":"Details", "heading_elements":["description","name"]},
                {"name":"Pro", "primary_value":"Paid", "description":"Pro details", "highlighted":true,
                 "heading_elements":["name","value","badge","description"]}
            ],
            "features": []
        }).to_string());
        let cards = html.split("class=\"plan-comparison__cards\"").nth(1).unwrap();
        let basic = cards.split("</article>").next().unwrap();
        assert!(basic.find("badge--spacer").unwrap() < basic.find("option_description").unwrap());
        assert!(basic.find("option_description").unwrap() < basic.find("option_name").unwrap());
        let pro = cards.split("</article>").nth(1).unwrap();
        assert!(pro.find("option_value").unwrap() < pro.find("option_badge").unwrap());
        assert!(pro.find("option_badge").unwrap() < pro.find("option_description").unwrap());
    }

    #[test]
    fn renders_danger_badges_with_independent_rich_icons() {
        let data = json!({
          "plans":[{
            "name":"Critical",
            "highlighted":true,
            "highlight_label":"Act now",
            "highlight_variant":"danger",
            "highlight_icon_position":"both",
            "highlight_icon_left":"<svg><path id=\"left\"/></svg>",
            "highlight_icon_right":"<svg><path id=\"right\"/></svg>",
            "heading_elements":["name","badge"]
          }],
          "features":[{"label":"Support","values":[{"type":"text","value":"Priority"}]}]
        });
        let html = render_comparison(&data.to_string());
        assert!(html.contains("plan-comparison__badge--danger"));
        assert!(html.contains("plan-comparison__badge-icon--left"));
        assert!(html.contains("plan-comparison__badge-icon--right"));
        assert!(html.contains("<svg><path id=\"left\"/></svg>"));
        assert!(html.contains("<svg><path id=\"right\"/></svg>"));
    }

    #[test]
    fn preserves_saved_feature_order_across_repeated_groups() {
        let data = json!({
          "plans":[{"name":"Choice"}],
          "features":[
            {"label":"Point alpha","group":"Shared","values":[{"type":"text","value":"A"}]},
            {"label":"Point beta","group":"Different","values":[{"type":"text","value":"B"}]},
            {"label":"Point gamma","group":"Shared","values":[{"type":"text","value":"C"}]}
          ]
        });
        let html = render_comparison(&data.to_string());
        let table = html.split("</table>").next().unwrap();
        let cards = html.split("class=\"plan-comparison__cards\"").nth(1).unwrap();
        for markup in [table, cards] {
            let alpha = markup.find("Point alpha").unwrap();
            let beta = markup.find("Point beta").unwrap();
            let gamma = markup.find("Point gamma").unwrap();
            assert!(alpha < beta && beta < gamma);
        }
        assert_eq!(table.matches(">Shared</span>").count(), 2);
    }

    #[test]
    fn renders_generic_option_headline_values_and_custom_row_heading() {
        let data = json!({
          "title":"Compare these cameras",
          "row_heading":"Camera specifications",
          "plans":[
            {"name":"Northstar X","primary_value_label":"Sensor","primary_value":"Full frame","primary_value_note":"24 MP"},
            {"name":"Pocket 4","primary_value_label":"Weight","primary_value":"340 g","primary_value_note":"with battery"}
          ],
          "features":[{"label":"Weather sealing","group":"Build","values":[{"type":"text","value":"Yes"},{"type":"text","value":"No"}]}]
        });
        let html = render_comparison(&data.to_string());
        assert!(html.contains("Camera specifications"));
        assert!(html.contains("data-comparison-edit=\"option_value_label\""));
        assert!(html.contains("data-comparison-edit=\"option_value\""));
        assert!(html.contains(">Sensor</span>"));
        assert!(html.contains(">Full frame</span>"));
        assert!(html.contains(">Weight</span>"));
        assert!(html.contains("24 MP"));
        assert!(html.contains("340 g"));
        assert!(html.contains("Weather sealing"));
        assert!(!html.contains("Contact us"));
    }

    #[test]
    fn applies_option_appearance_to_table_columns_and_cards() {
        let data = json!({
          "plans":[{
            "name":"Studio","highlighted":true,"background_color":"#f4f7ff",
            "text_color":"#182848","padding":24,"border_color":"#8294bd",
            "border_width":"thin","border_radius":"lg"
          }],
          "features":[{"label":"Support","values":[{"type":"text","value":"Email"}]}]
        });
        let html = render_comparison(&data.to_string());
        assert!(html.contains("--theme-text: #182848"));
        assert!(html.contains("background-color: #f4f7ff"));
        assert!(html.contains("padding: 24px"));
        assert!(html.contains("border-color: #8294bd"));
        assert!(html.contains("border-width: 1px"));
        assert!(html.contains("border-radius: 0.75rem"));
    }

    #[test]
    fn option_heading_elements_can_be_hidden_and_styled() {
        let data = json!({
          "plans":[{"name":"Choice","primary_value":"$10","description":"Hidden copy","highlighted":true,"highlight_label":"Top pick","heading_elements":["name","value"]}],
          "heading_styles":{"option_value":{"font_family":"heading","font_size":22,"font_weight":"700","color":"#123456","text_decoration":["underline"],"alignment":"left"}},
          "features":[{"label":"A detail","values":[{"type":"text","value":"Yes"}]}]
        });
        let html = render_comparison(&data.to_string());
        assert!(html.contains("font-family:var(--theme-font-heading, sans-serif);font-size:22px;font-weight:700;color:#123456;text-align:left;text-decoration:underline"));
        assert!(html.contains("$10"));
        assert!(!html.contains("Hidden copy"));
        assert!(!html.contains("Top pick"));
    }

    #[test]
    fn option_heading_elements_render_in_saved_order_for_tables_and_cards() {
        let data = json!({
          "plans":[{"name":"Choice","primary_value_label":"From","primary_value":"$10","primary_value_note":"once","description":"A description","highlighted":true,"highlight_label":"Top pick","cta_label":"Choose","cta_url":"/choose","heading_elements":["description","badge","value","name","value_label","value_note","cta"]}],
          "features":[{"label":"A detail","values":[{"type":"text","value":"Yes"}]}]
        });
        let html = render_comparison(&data.to_string());
        let assert_order = |markup: &str| {
            let mut cursor = 0;
            for marker in ["option_description", "option_badge", "option_value\"", "option_name", "option_value_label", "option_value_note", "option_cta"] {
                let position = markup[cursor..].find(marker).expect("ordered heading marker");
                cursor += position + marker.len();
            }
        };
        let table_heading = html.split("class=\"plan-comparison__plan plan-comparison__plan--highlighted\"").nth(1).unwrap().split("</th>").next().unwrap();
        let card_heading = html.split("class=\"plan-comparison__card-heading\"").nth(1).unwrap().split("</div>").next().unwrap();
        assert_order(table_heading);
        assert_order(card_heading);
    }

    #[test]
    fn applies_shared_font_styles_to_table_text_and_responsive_cards() {
        let data = json!({
          "row_heading":"Specifications",
          "plans":[{"name":"Choice"}],
          "heading_styles":{
            "table_column_heading":{"font_family":"heading"},
            "table_group":{"font_family":"mono"},
            "table_row_label":{"font_family":"Georgia, serif"},
            "table_value":{"font_family":"body"}
          },
          "features":[{"label":"Weight","group":"Build","values":[{"type":"text","value":"Light"}]}]
        });
        let html = render_comparison(&data.to_string());
        assert!(html.contains("data-comparison-edit=\"row_heading\" style=\"font-family:var(--theme-font-heading, sans-serif)\""));
        assert_eq!(html.matches("style=\"font-family:var(--theme-font-mono, monospace)\"").count(), 2);
        assert_eq!(html.matches("style=\"font-family:Georgia, serif\"").count(), 2);
        assert_eq!(html.matches("class=\"plan-comparison__value-content\" style=\"font-family:var(--theme-font-body, sans-serif)\"").count(), 2);
    }

    #[test]
    fn renders_boolean_accessible_text_and_keyboard_tooltips() {
        let html = render_comparison(comparison_data());
        assert!(html.contains("aria-label=\"Not included\""));
        assert!(html.contains("aria-label=\"Included\""));
        assert!(html.contains("<details class=\"plan-comparison__tooltip\"><summary"));
        assert!(html.contains("Replies in one day."));
    }

    #[test]
    fn hides_equal_features_when_difference_mode_is_enabled() {
        let html = render_comparison(
            r#"{
          "plans":[{"name":"A"},{"name":"B"}],
          "show_differences_only":true,
          "features":[
            {"label":"Same","values":[{"type":"text","value":"Yes"},{"type":"text","value":"Yes"}]},
            {"label":"Different","values":[{"type":"text","value":"No"},{"type":"text","value":"Yes"}]}
          ]
        }"#,
        );
        assert!(!html.contains("<th scope=\"row\">Same</th>"));
        assert!(html.contains("Different"));
    }

    #[test]
    fn preserves_legacy_table_data_as_basic_plans_and_features() {
        let html = render_comparison(
            r#"{
          "columns":[{"heading":"Feature"},{"heading":"Starter"},{"heading":"Pro"}],
          "rows":[{"cells":["Projects","3","Unlimited"]}]
        }"#,
        );
        assert!(html.contains("Starter"));
        assert!(html.contains("Unlimited"));
        assert!(html.contains("Projects"));
    }

    #[test]
    fn renders_independent_lists_and_notes_in_saved_order_without_shared_rows() {
        let html = render_comparison(&json!({
            "eyebrow": "Host your way",
            "desktop_layout": "cards",
            "plans": [
                {"name":"Self-hosted", "bullet_list":"All features\n\nOwn <database>", "note":"Server costs apply.", "cta_label":"Start", "cta_url":"/start", "heading_elements":["name","list","cta","note"]},
                {"name":"Cloud", "bullet_list":"Managed backups", "note":"Coming soon", "heading_elements":["name","list","note"]}
            ],
            "features": []
        }).to_string());
        let cards = html.split("class=\"plan-comparison__cards\"").nth(1).unwrap();
        let first = cards.split("</article>").next().unwrap();
        assert_eq!(cards.matches("<li>").count(), 3);
        assert!(first.contains("Own &lt;database&gt;"));
        assert!(!first.contains("Managed backups"));
        assert!(first.contains("data-row-index=\"2\""));
        assert!(first.find("<ul").unwrap() < first.find("option_cta").unwrap());
        assert!(first.find("option_cta").unwrap() < first.find("option_note").unwrap());
        assert!(!cards.contains("<dt>"));
        assert!(html.contains("data-comparison-edit=\"eyebrow\">Host your way"));
    }

    #[test]
    fn escapes_output_and_rejects_unsafe_links() {
        let html = render_comparison(
            r##"{
          "plans":[{"name":"<Starter>","cta_label":"Start","cta_url":"javascript:alert(1)"}],
          "features":[{"label":"About","values":[{"type":"link","value":"Unsafe","url":"javascript:alert(1)"}]}]
        }"##,
        );
        assert!(html.contains("&lt;Starter&gt;"));
        assert!(!html.contains("href=\"javascript:"));
    }
}

bindings::export!(Component with_types_in bindings);
