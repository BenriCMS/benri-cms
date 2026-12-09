#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{
    ClassBuilder, StyleBuilder, escape_attr, scope_scroll_animation_css,
    scroll_animation_script, spacing_to_css,
};
use serde::Deserialize;

struct Component;

#[derive(Deserialize)]
#[serde(default)]
struct SliderData {
    preset: String,
    height: serde_json::Value,
    slides_visible: Option<u32>,
    padding: Option<u32>,
    padding_horizontal: String,
    padding_top: String,
    padding_bottom: String,
    show_arrows: bool,
    arrow_style: String,
    arrow_icon: String,
    arrow_icon_size: u32,
    arrow_thickness: f32,
    arrow_position: String,
    show_dots: bool,
    autoplay: bool,
    autoplay_interval: u32,
    #[serde(rename = "loop")]
    loop_slides: bool,
    pause_on_hover: bool,
    gap: String,
    border_radius: serde_json::Value,
    seamless: bool,
    custom_class: String,
    animation_css: String,
    animate: bool,
    animation_style: String,
    custom_animation_css: String,
    #[serde(rename = "_cell_html")]
    cell_html: Vec<String>,
}

impl Default for SliderData {
    fn default() -> Self {
        Self {
            preset: "classic".into(),
            height: serde_json::json!(450),
            slides_visible: Some(1),
            padding: None,
            padding_horizontal: "sm".into(),
            padding_top: "sm".into(),
            padding_bottom: "sm".into(),
            show_arrows: true,
            arrow_style: "bordered".into(),
            arrow_icon: "arrow".into(),
            arrow_icon_size: 24,
            arrow_thickness: 2.5,
            arrow_position: "over".into(),
            show_dots: true,
            autoplay: false,
            autoplay_interval: 5,
            loop_slides: true,
            pause_on_hover: true,
            gap: "md".into(),
            border_radius: serde_json::json!(16),
            seamless: false,
            custom_class: String::new(),
            animation_css: String::new(),
            animate: false,
            animation_style: "fade-up".into(),
            custom_animation_css: String::new(),
            cell_html: Vec::new(),
        }
    }
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        render_slider(&data)
    }
}

/// Native entry point used by acceptance tests to exercise the exact renderer
/// that is exported from the WebAssembly component.
pub fn render_slider(data: &str) -> String {
        let slider: SliderData = serde_json::from_str(data).unwrap_or_default();

        let preset = allowed(&slider.preset, &["classic", "cards", "filmstrip", "custom"], "classic");
        let height = slider_height_px(&slider.height);
        let radius = slider_radius_px(&slider.border_radius);
        let interval = slider.autoplay_interval.clamp(2, 15) * 1000;
        let configured_slides_visible = match preset {
            "classic" => 1,
            "filmstrip" => 2,
            "cards" => 3,
            _ => slider.slides_visible.unwrap_or(1).clamp(1, 6),
        };
        // Do not reserve columns for slides that do not exist. In particular,
        // a lone Cards or Filmstrip slide must fill the viewport instead of
        // leaving scrollable empty space beside it.
        let total = slider.cell_html.len();
        let slides_visible = configured_slides_visible.min(total.max(1) as u32);
        let slide_width = if slides_visible == 1 {
            "100%".to_string()
        } else {
            let gaps = std::iter::repeat_n("var(--slider-gap)", (slides_visible - 1) as usize)
                .collect::<Vec<_>>()
                .join(" - ");
            format!(
                "calc((100% - {}) / {})",
                gaps, slides_visible
            )
        };
        let legacy_padding = format!("{}px", slider.padding.unwrap_or(8).min(64));
        let mut padding_horizontal = if slider.padding_horizontal.is_empty() { legacy_padding.clone() } else { spacing_to_css(&slider.padding_horizontal) };
        // Overlay arrows use this value in calc(), which requires a length.
        if padding_horizontal == "0" {
            padding_horizontal = "0px".into();
        }
        let mut padding_top = if slider.padding_top.is_empty() { legacy_padding.clone() } else { spacing_to_css(&slider.padding_top) };
        // This value is added to a length in the arrow positioning calc().
        if padding_top == "0" {
            padding_top = "0px".into();
        }
        let padding_bottom = if slider.padding_bottom.is_empty() { legacy_padding } else { spacing_to_css(&slider.padding_bottom) };
        let mut slider_gap = spacing_to_css(if slider.gap.is_empty() { "md" } else { &slider.gap });
        if slider_gap == "0" {
            slider_gap = "0px".to_string();
        }
        let custom_animation = if slider.animate {
            scope_scroll_animation_css(&slider.custom_animation_css, ".slider")
        } else {
            None
        };
        let has_custom_animation = custom_animation.is_some();
        let animation_style = match slider.animation_style.as_str() {
            "fade-in" | "scale" | "slide-left" | "slide-right" => slider.animation_style.as_str(),
            _ => "fade-up",
        };

        let classes = ClassBuilder::new("slider")
            .add(&format!("slider--{}", preset))
            .add_if(slider.seamless, "slider--seamless")
            .add_if(allowed(&slider.arrow_style, &["bordered", "plain"], "bordered") == "plain", "slider--arrow-plain")
            .add_if(allowed(&slider.arrow_position, &["over", "beside"], "over") == "beside", "slider--arrows-beside")
            .add_if(slider.animate, "slider--animate")
            .add_if(has_custom_animation, "slider--anim-custom")
            .add_if(slider.animate && !has_custom_animation && animation_style == "fade-up", "slider--anim-fade-up")
            .add_if(slider.animate && !has_custom_animation && animation_style == "fade-in", "slider--anim-fade-in")
            .add_if(slider.animate && !has_custom_animation && animation_style == "scale", "slider--anim-scale")
            .add_if(slider.animate && !has_custom_animation && animation_style == "slide-left", "slider--anim-slide-left")
            .add_if(slider.animate && !has_custom_animation && animation_style == "slide-right", "slider--anim-slide-right")
            .add_if(!slider.custom_class.trim().is_empty(), slider.custom_class.trim())
            .build();
        let style = StyleBuilder::new()
            .var("--slider-gap", &slider_gap)
            .var("--slider-height", &format!("{}px", height))
            .var("--slider-padding-x", &padding_horizontal)
            .var("--slider-padding-top", &padding_top)
            .var("--slider-padding-bottom", &padding_bottom)
            .var("--slider-slide-width", &slide_width)
            .var("--slider-radius", &format!("{}px", radius))
            .var("--slider-arrow-icon-size", &format!("{}px", slider.arrow_icon_size.clamp(12, 36)))
            .var("--slider-arrow-thickness", &format!("{}px", slider.arrow_thickness.clamp(1.0, 4.0)))
            .build_attr();
        let slide_animation_style = sanitize_slide_animation_css(&slider.animation_css);
        // Keep the structural width on each slide as well as in theme CSS. Preview
        // pages can outlive a theme-CSS cache entry, but slide sizing must never
        // fall back to the intrinsic width of the nested image/card.
        let mut slide_style = format!(
            "flex: 0 0 {0}; width: {0}; min-width: {0}; max-width: {0}",
            slide_width
        );
        if !slide_animation_style.is_empty() {
            slide_style.push_str("; ");
            slide_style.push_str(&slide_animation_style);
        }
        let slide_style_attr = format!(r#" style="{}""#, escape_attr(&slide_style));
        let rendered = slider.cell_html.iter().enumerate().map(|(index, html)| format!(r#"<article class="slider__slide slider__slide--element" data-slider-slide role="group" aria-roledescription="slide" aria-label="{} of {}" tabindex="-1"{}><div class="slider__surface">{}</div></article>"#, index + 1, total, slide_style_attr, html)).collect::<String>();
        let controls = render_controls(
            total,
            slides_visible as usize,
            slider.show_arrows,
            allowed(&slider.arrow_icon, &["arrow", "chevron"], "arrow"),
            slider.show_dots,
        );
        let scroll_animation_attrs = if slider.animate {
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
        let scroll_script = if slider.animate {
            scroll_animation_script()
        } else {
            ""
        };

        format!(
            r#"<section class="{}"{}{} data-slider data-visible-slides="{}" data-autoplay="{}" data-interval="{}" data-loop="{}" data-pause-hover="{}" aria-roledescription="carousel" aria-label="Content slider"><div class="slider__viewport"><div class="slider__track">{}</div></div>{}</section>{}{}{}"#,
            escape_attr(&classes),
            style,
            scroll_animation_attrs,
            slides_visible,
            slider.autoplay,
            interval,
            slider.loop_slides,
            slider.pause_on_hover,
            rendered,
            controls,
            viewport_controller_script(),
            custom_animation_style,
            scroll_script,
        )
}

fn slider_height_px(value: &serde_json::Value) -> u32 {
    if let Some(height) = value.as_u64() {
        return (height as u32).clamp(160, 800);
    }

    match value.as_str().unwrap_or("medium") {
        "compact" => 288,
        "large" => 608,
        "viewport" => 720,
        _ => 450,
    }
}

fn slider_radius_px(value: &serde_json::Value) -> u32 {
    if let Some(radius) = value.as_u64() {
        return (radius as u32).min(64);
    }

    match value.as_str().unwrap_or("lg") {
        "none" => 0,
        "sm" => 6,
        "md" => 10,
        "xl" => 24,
        _ => 16,
    }
}

fn allowed<'a>(value: &'a str, options: &[&str], fallback: &'a str) -> &'a str {
    if options.contains(&value) { value } else { fallback }
}

fn sanitize_slide_animation_css(css: &str) -> String {
    const ALLOWED: &[&str] = &[
        "animation", "animation-name", "animation-duration", "animation-delay",
        "animation-timing-function", "animation-iteration-count", "animation-direction",
        "animation-fill-mode", "animation-play-state", "transition", "transition-property",
        "transition-duration", "transition-delay", "transition-timing-function", "transform",
        "transform-origin", "opacity", "filter", "will-change",
    ];
    css.split(';').filter_map(|declaration| {
        let (property, value) = declaration.split_once(':')?;
        let property = property.trim().to_ascii_lowercase();
        let value = value.trim();
        let unsafe_value = value.to_ascii_lowercase();
        if !ALLOWED.contains(&property.as_str()) || value.is_empty()
            || unsafe_value.contains("url(") || unsafe_value.contains("expression(")
            || unsafe_value.contains("javascript:") || value.contains(['{', '}']) {
            return None;
        }
        Some(format!("{}: {}", property, value))
    }).collect::<Vec<_>>().join("; ")
}

fn render_controls(total: usize, visible: usize, arrows: bool, icon: &str, dots: bool) -> String {
    if total <= visible { return String::new(); }
    let arrow_html = if arrows {
        format!("{}{}", render_arrow("prev", icon), render_arrow("next", icon))
    } else { String::new() };
    let dot_html = if dots {
        let buttons = (0..=(total - visible)).map(|index| format!(r#"<button class="slider__dot" type="button" data-slider-dot="{}" aria-label="Go to slide {}" aria-current="{}"></button>"#, index, index + 1, index == 0)).collect::<String>();
        format!(r#"<div class="slider__dots" aria-label="Choose slide">{}</div>"#, buttons)
    } else { String::new() };
    format!(r#"<div class="slider__controls">{}{}</div>"#, arrow_html, dot_html)
}

fn render_arrow(direction: &str, icon: &str) -> String {
    let path = match (direction, icon) {
        ("prev", "chevron") => "M15 18 9 12l6-6",
        ("next", "chevron") => "m9 18 6-6-6-6",
        ("prev", _) => "M19 12H5m7 7-7-7 7-7",
        _ => "M5 12h14m-7-7 7 7-7 7",
    };
    let label = if direction == "prev" { "Previous" } else { "Next" };
    format!(r#"<button class="slider__arrow slider__arrow--{}" type="button" data-slider-{} aria-label="{} slide"><svg class="slider__arrow-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="{}"/></svg></button>"#, direction, direction, label, path)
}

fn viewport_controller_script() -> &'static str {
    r#"<script>(function(){
const s=document.currentScript.previousElementSibling;
if(!s||s.dataset.ready)return;
s.dataset.ready='true';
const v=s.querySelector('.slider__viewport'),a=[...s.querySelectorAll('[data-slider-slide]')],d=[...s.querySelectorAll('[data-slider-dot]')],p=s.querySelector('[data-slider-prev]'),n=s.querySelector('[data-slider-next]'),visible=Math.max(1,Number(s.dataset.visibleSlides)||1);
if(!v||a.length<=visible)return;
const last=a.length-visible;
let i=0,t=0,paused=false;
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const state=()=>{d.forEach((e,j)=>e.setAttribute('aria-current',String(j===i)));a.forEach((e,j)=>e.toggleAttribute('data-active',j===i));if(p)p.disabled=s.dataset.loop!=='true'&&i===0;if(n)n.disabled=s.dataset.loop!=='true'&&i===last};
const go=(x,user)=>{i=s.dataset.loop==='true'?(x+last+1)%(last+1):Math.max(0,Math.min(x,last));v.scrollTo({left:a[i].offsetLeft-a[0].offsetLeft,behavior:user&&!reduced()?'smooth':'auto'});state()};
const stop=()=>{if(t)clearInterval(t);t=0};
const play=()=>{stop();if(s.dataset.autoplay==='true'&&!paused&&!reduced())t=setInterval(()=>go(i+1,true),Number(s.dataset.interval)||5000)};
p&&p.addEventListener('click',()=>{go(i-1,true);play()});n&&n.addEventListener('click',()=>{go(i+1,true);play()});d.forEach((e,j)=>e.addEventListener('click',()=>{go(j,true);play()}));
s.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'){e.preventDefault();go(i-1,true);play()}if(e.key==='ArrowRight'){e.preventDefault();go(i+1,true);play()}});
if(s.dataset.pauseHover==='true'){s.addEventListener('mouseenter',()=>{paused=true;stop()});s.addEventListener('mouseleave',()=>{paused=false;play()});s.addEventListener('focusin',()=>{paused=true;stop()});s.addEventListener('focusout',e=>{if(s.contains(e.relatedTarget))return;paused=false;play()})}
let q=0;v.addEventListener('scroll',()=>{cancelAnimationFrame(q);q=requestAnimationFrame(()=>{let best=0,dist=Infinity;for(let j=0;j<=last;j++){const x=Math.abs(a[j].offsetLeft-a[0].offsetLeft-v.scrollLeft);if(x<dist){dist=x;best=j}}i=best;state()})},{passive:true});
go(0,false);play()
})()</script>"#
}

bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_only_nested_page_elements() {
        let html = Component::render(
            r#"{"slides":[{"title":"Legacy"}],"_cell_html":["<div class=\"card\">Card one</div>","<div class=\"image-block\">Image two</div>"]}"#.into(),
            "{}".into(),
        );
        assert_eq!(html.matches("slider__slide--element").count(), 2);
        assert!(html.contains("Card one"));
        assert!(html.contains("Image two"));
        assert!(!html.contains("Legacy"));
    }

    #[test]
    fn clamps_interval_visible_count_radius_and_maps_showcase_to_classic() {
        let html = Component::render(r#"{"preset":"showcase","autoplay":true,"autoplay_interval":99,"slides_visible":9,"border_radius":39,"_cell_html":["One","Two"]}"#.into(), "{}".into());
        assert!(html.contains("data-interval=\"15000\""));
        assert!(html.contains("slider--classic"));
        assert!(!html.contains("slider--showcase"));
        assert!(html.contains("--slider-radius: 39px"));
        assert!(html.contains("--slider-slide-width: 100%"));
    }

    #[test]
    fn renders_independent_spacing_and_controls_with_one_dot_per_position() {
        let html = Component::render(r#"{"padding_horizontal":"lg","padding_top":"sm","padding_bottom":"2xl","show_arrows":true,"show_dots":true,"_cell_html":["One","Two","Three"]}"#.into(), "{}".into());
        assert!(html.contains("--slider-padding-x: var(--theme-spacing-lg, 1.5rem)"));
        assert!(html.contains("--slider-padding-top: var(--theme-spacing-sm, 0.5rem)"));
        assert!(html.contains("--slider-padding-bottom: var(--theme-spacing-2xl, 4rem)"));
        assert!(html.contains("slider__arrow--prev"));
        assert!(html.contains("slider__arrow--next"));
        assert_eq!(html.matches("data-slider-dot=").count(), 3);
    }

    #[test]
    fn multi_visible_slides_only_render_filled_navigation_positions() {
        let html = Component::render(
            r#"{"preset":"custom","slides_visible":3,"_cell_html":["One","Two","Three","Four"]}"#.into(),
            "{}".into(),
        );
        assert_eq!(html.matches("data-slider-dot=").count(), 2);
        assert!(html.contains("data-slider-dot=\"1\""));
        assert!(!html.contains("data-slider-dot=\"2\""));
    }

    #[test]
    fn arrows_and_dots_can_be_hidden_independently() {
        let arrows_only = Component::render(r#"{"show_arrows":true,"show_dots":false,"_cell_html":["One","Two"]}"#.into(), "{}".into());
        assert!(arrows_only.contains("slider__arrow--prev"));
        assert!(!arrows_only.contains("data-slider-dot="));

        let dots_only = Component::render(r#"{"show_arrows":false,"show_dots":true,"_cell_html":["One","Two"]}"#.into(), "{}".into());
        assert!(!dots_only.contains("slider__arrow--prev"));
        assert_eq!(dots_only.matches("data-slider-dot=").count(), 2);
    }

    #[test]
    fn arrow_options_render_matching_shape_style_thickness_and_position() {
        let html = Component::render(
            r#"{"arrow_style":"plain","arrow_icon":"chevron","arrow_icon_size":32,"arrow_thickness":3.5,"arrow_position":"beside","_cell_html":["One","Two"]}"#.into(),
            "{}".into(),
        );
        assert!(html.contains("slider--arrow-plain"));
        assert!(html.contains("slider--arrows-beside"));
        assert!(html.contains("--slider-arrow-thickness: 3.5px"));
        assert!(html.contains("--slider-arrow-icon-size: 32px"));
        assert_eq!(html.matches("class=\"slider__arrow-icon\"").count(), 2);
        assert!(html.contains("d=\"M15 18 9 12l6-6\""));
        assert!(html.contains("d=\"m9 18 6-6-6-6\""));
    }

    #[test]
    fn no_top_spacing_keeps_arrow_offset_valid() {
        let html = Component::render(
            r#"{"padding_top":"none","_cell_html":["One","Two"]}"#.into(),
            "{}".into(),
        );
        assert!(html.contains("--slider-padding-top: 0px"));
    }

    #[test]
    fn no_side_spacing_keeps_overlay_arrow_offset_valid() {
        let html = Component::render(
            r#"{"padding_horizontal":"none","_cell_html":["One","Two"]}"#.into(),
            "{}".into(),
        );
        assert!(html.contains("--slider-padding-x: 0px"));
    }

    #[test]
    fn calculates_width_for_one_two_and_six_visible_slides() {
        let one = Component::render(r#"{"preset":"classic","slides_visible":6,"_cell_html":["One"]}"#.into(), "{}".into());
        assert!(one.contains("--slider-slide-width: 100%"));

        let two = Component::render(r#"{"preset":"filmstrip","slides_visible":6,"_cell_html":["One","Two"]}"#.into(), "{}".into());
        assert!(two.contains("calc((100% - var(--slider-gap)) / 2)"));
        assert_eq!(two.matches("flex: 0 0 calc((100% - var(--slider-gap)) / 2)").count(), 2);

        let six = Component::render(r#"{"preset":"custom","slides_visible":6,"_cell_html":["1","2","3","4","5","6"]}"#.into(), "{}".into());
        assert!(six.contains("calc((100% - var(--slider-gap) - var(--slider-gap) - var(--slider-gap) - var(--slider-gap) - var(--slider-gap)) / 6)"));
        assert!(six.contains("data-visible-slides=\"6\""));
        assert!(!six.contains(" * var(--slider-gap)"));
        assert_eq!(six.matches("flex: 0 0 calc((100% - var(--slider-gap) - var(--slider-gap) - var(--slider-gap) - var(--slider-gap) - var(--slider-gap)) / 6)").count(), 6);
    }

    #[test]
    fn a_single_slide_fills_the_viewport_and_cannot_render_navigation() {
        let html = Component::render(
            r#"{"preset":"cards","show_arrows":true,"show_dots":true,"autoplay":true,"loop":true,"_cell_html":["Only slide"]}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("data-visible-slides=\"1\""));
        assert!(html.contains("--slider-slide-width: 100%"));
        assert!(!html.contains("slider__arrow--prev"));
        assert!(!html.contains("data-slider-dot="));
    }

    #[test]
    fn slides_that_all_fit_on_one_page_cannot_navigate_into_empty_space() {
        let html = Component::render(
            r#"{"preset":"cards","show_arrows":true,"show_dots":true,"autoplay":true,"loop":true,"_cell_html":["First card","Second card"]}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("data-visible-slides=\"2\""));
        assert!(!html.contains("slider__arrow--prev"));
        assert!(!html.contains("data-slider-dot="));
        assert!(html.contains("a.length<=visible"));
    }

    #[test]
    fn gives_zero_gap_a_length_unit_for_slide_width_calculations() {
        let html = Component::render(r#"{"preset":"custom","slides_visible":3,"gap":"none","_cell_html":["1","2","3"]}"#.into(), "{}".into());
        assert!(html.contains("--slider-gap: 0px"));
        assert!(!html.contains("--slider-gap: 0;"));
    }

    #[test]
    fn renders_seamless_surface_and_sanitized_slide_animation_declarations() {
        let html = Component::render(r#"{"preset":"custom","seamless":true,"animation_css":"transition: transform 300ms ease; transform: translateX(2px); background: red; animation: bad 1s url(javascript:x)","_cell_html":["One"]}"#.into(), "{}".into());
        assert!(html.contains("slider--custom slider--seamless"));
        assert!(html.contains("transition: transform 300ms ease; transform: translateX(2px)"));
        assert!(!html.contains("background: red"));
        assert!(!html.contains("javascript:"));
    }

    #[test]
    fn maps_legacy_heights_and_clamps_numeric_height() {
        assert_eq!(slider_height_px(&serde_json::json!("compact")), 288);
        assert_eq!(slider_height_px(&serde_json::json!("medium")), 450);
        assert_eq!(slider_height_px(&serde_json::json!("large")), 608);
        assert_eq!(slider_height_px(&serde_json::json!("viewport")), 720);
        assert_eq!(slider_height_px(&serde_json::json!(20)), 160);
        assert_eq!(slider_height_px(&serde_json::json!(999)), 800);
    }

    #[test]
    fn uses_schema_defaults_when_optional_settings_are_missing() {
        let html = Component::render(
            r#"{"_cell_html":["One","Two"]}"#.into(),
            "{}".into(),
        );
        assert!(html.contains("slider--classic"));
        assert!(html.contains("--slider-height: 450px"));
        assert!(html.contains("--slider-padding-x: var(--theme-spacing-sm, 0.5rem)"));
        assert!(html.contains("data-interval=\"5000\""));
        assert!(html.contains("data-loop=\"true\""));
        assert!(html.contains("data-pause-hover=\"true\""));
        assert!(html.contains("slider__arrow--prev"));
        assert_eq!(html.matches("data-slider-dot=").count(), 2);
    }

    #[test]
    fn custom_scroll_animation_is_scoped_and_keeps_slide_animation_separate() {
        let html = Component::render(
            r#"{"animate":true,"animation_style":"slide-right","custom_animation_css":"& .slider__viewport { opacity: 0; } &.is-scroll-visible .slider__viewport { opacity: 1; }","animation_css":"transition: transform 300ms ease","_cell_html":["One"]}"#.into(),
            "{}".into(),
        );

        assert!(html.contains("slider--anim-custom"));
        assert!(!html.contains("slider--anim-slide-right"));
        assert!(html.contains("data-scroll-animate"));
        assert!(html.contains(".slider[data-scroll-animation=\""));
        assert!(html.contains(".is-scroll-visible .slider__viewport"));
        assert!(html.contains("transition: transform 300ms ease"));
    }
}
