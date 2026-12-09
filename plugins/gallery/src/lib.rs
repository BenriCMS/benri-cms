#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{ClassBuilder, StyleBuilder, escape_attr, escape_html};
use serde::Deserialize;

struct Component;

#[derive(Deserialize)]
#[serde(default)]
struct GalleryData {
    images: Vec<GalleryImage>,
    layout: String,
    columns_desktop: u32,
    columns_tablet: u32,
    columns_mobile: u32,
    gap: f64,
    aspect_ratio: String,
    object_fit: String,
    border_radius: f64,
    show_captions: bool,
    lightbox: bool,
    lightbox_captions: bool,
    custom_class: String,
}

impl Default for GalleryData {
    fn default() -> Self {
        Self {
            images: Vec::new(),
            layout: "grid".into(),
            columns_desktop: 3,
            columns_tablet: 2,
            columns_mobile: 1,
            gap: 16.0,
            aspect_ratio: "landscape".into(),
            object_fit: "cover".into(),
            border_radius: 8.0,
            show_captions: true,
            lightbox: true,
            lightbox_captions: true,
            custom_class: String::new(),
        }
    }
}

#[derive(Deserialize)]
#[serde(default)]
struct GalleryImage {
    url: String,
    alt: String,
    caption: String,
    image_scale: u32,
    image_focus_x: f64,
    image_focus_y: f64,
}

impl Default for GalleryImage {
    fn default() -> Self {
        Self {
            url: String::new(),
            alt: String::new(),
            caption: String::new(),
            image_scale: 100,
            image_focus_x: 50.0,
            image_focus_y: 50.0,
        }
    }
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        render_gallery(&data)
    }
}

/// Native entry point used by tests to exercise the exported renderer.
pub fn render_gallery(data: &str) -> String {
    let gallery: GalleryData = serde_json::from_str(data).unwrap_or_default();
    let renderable_images = gallery
        .images
        .iter()
        .enumerate()
        .filter(|(_index, image)| !image.url.trim().is_empty())
        .collect::<Vec<_>>();
    if renderable_images.is_empty() {
        return String::new();
    }
    let layout = allowed(&gallery.layout, &["grid", "masonry"], "grid");
    let ratio = allowed(
        &gallery.aspect_ratio,
        &["natural", "square", "landscape", "portrait"],
        "landscape",
    );
    let fit = allowed(&gallery.object_fit, &["cover", "contain"], "cover");
    let classes = ClassBuilder::new("gallery")
        .add(&format!("gallery--{}", layout))
        .add(&format!("gallery--ratio-{}", ratio))
        .add(&format!("gallery--fit-{}", fit))
        .add_if(gallery.lightbox, "gallery--lightbox")
        .add_if(
            !gallery.custom_class.trim().is_empty(),
            gallery.custom_class.trim(),
        )
        .build();
    let style = StyleBuilder::new()
        .var(
            "--gallery-columns-desktop",
            &gallery.columns_desktop.clamp(1, 6).to_string(),
        )
        .var(
            "--gallery-columns-tablet",
            &gallery.columns_tablet.clamp(1, 4).to_string(),
        )
        .var(
            "--gallery-columns-mobile",
            &gallery.columns_mobile.clamp(1, 2).to_string(),
        )
        .var(
            "--gallery-gap",
            &format!("{}px", gallery.gap.clamp(0.0, 64.0)),
        )
        .var(
            "--gallery-radius",
            &format!("{}px", gallery.border_radius.clamp(0.0, 64.0)),
        )
        .build_attr();

    let lightbox_total = renderable_images.len();
    let items = renderable_images
        .into_iter()
        .enumerate()
        .map(|(lightbox_index, (index, image))| {
            render_image(image, index, Some(lightbox_index), lightbox_total, &gallery)
        })
        .collect::<String>();
    let lightbox = if gallery.lightbox && lightbox_total > 0 {
        render_lightbox(lightbox_total)
    } else {
        String::new()
    };
    let script = if gallery.lightbox && lightbox_total > 0 {
        lightbox_script()
    } else {
        ""
    };

    format!(
        r#"<section class="{}"{} data-gallery data-lightbox-captions="{}" aria-label="Image gallery"><ul class="gallery__items" role="list">{}</ul>{}</section>{}"#,
        escape_attr(&classes),
        style,
        gallery.lightbox_captions,
        items,
        lightbox,
        script,
    )
}

fn render_image(
    image: &GalleryImage,
    index: usize,
    lightbox_index: Option<usize>,
    lightbox_total: usize,
    gallery: &GalleryData,
) -> String {
    let position = StyleBuilder::new()
        .var(
            "--gallery-image-scale",
            &format!("{}", image.image_scale.clamp(100, 400) as f64 / 100.0),
        )
        .var(
            "--gallery-image-position-x",
            &format!("{}%", image.image_focus_x.clamp(0.0, 100.0)),
        )
        .var(
            "--gallery-image-position-y",
            &format!("{}%", image.image_focus_y.clamp(0.0, 100.0)),
        )
        .build_attr();
    let image_html = if image.url.trim().is_empty() {
        r#"<span class="gallery__placeholder" role="img" aria-label="Image placeholder"><svg viewBox="0 0 48 38" aria-hidden="true"><rect x="2" y="2" width="44" height="34" rx="4"></rect><circle cx="34" cy="12" r="4"></circle><path d="M5 31l12-12 8 8 5-5 13 13"></path></svg></span>"#.to_string()
    } else {
        format!(
            r#"<img class="gallery__image" src="{}" alt="{}" loading="lazy" decoding="async" />"#,
            escape_attr(&image.url),
            escape_attr(&image.alt),
        )
    };
    let media = if gallery.lightbox && lightbox_index.is_some() {
        let lightbox_index = lightbox_index.unwrap_or_default();
        let label = if image.alt.trim().is_empty() {
            format!("Open image {} of {}", lightbox_index + 1, lightbox_total)
        } else {
            format!(
                "Open image {} of {}: {}",
                lightbox_index + 1,
                lightbox_total,
                image.alt
            )
        };
        format!(
            r#"<button class="gallery__trigger" type="button" data-gallery-open data-gallery-index="{}" data-gallery-caption="{}" aria-label="{}"><span class="gallery__image-frame"{}>{}</span></button>"#,
            lightbox_index,
            escape_attr(&image.caption),
            escape_attr(&label),
            position,
            image_html,
        )
    } else {
        format!(
            r#"<div class="gallery__image-frame"{}>{}</div>"#,
            position, image_html
        )
    };
    let caption = if gallery.show_captions && !image.caption.trim().is_empty() {
        format!(
            r#"<figcaption class="gallery__caption">{}</figcaption>"#,
            escape_html(&image.caption)
        )
    } else {
        String::new()
    };

    format!(
        r#"<li class="gallery__item" data-gallery-image-index="{}"><figure class="gallery__figure">{}{}</figure></li>"#,
        index, media, caption,
    )
}

fn render_lightbox(total: usize) -> String {
    let navigation_hidden = if total < 2 { " hidden" } else { "" };
    format!(
        r#"<div class="gallery__lightbox" data-gallery-dialog role="dialog" aria-modal="true" aria-label="Image viewer" hidden><div class="gallery__backdrop" data-gallery-close></div><div class="gallery__lightbox-panel"><button class="gallery__lightbox-close" type="button" data-gallery-close aria-label="Close image viewer">×</button><button class="gallery__lightbox-prev" type="button" data-gallery-prev aria-label="Previous image"{}>‹</button><figure class="gallery__lightbox-figure"><img class="gallery__lightbox-image" data-gallery-lightbox-image src="" alt="" /><figcaption class="gallery__lightbox-caption" data-gallery-lightbox-caption></figcaption></figure><button class="gallery__lightbox-next" type="button" data-gallery-next aria-label="Next image"{}>›</button><p class="gallery__lightbox-status" data-gallery-status aria-live="polite"></p></div></div>"#,
        navigation_hidden, navigation_hidden,
    )
}

fn allowed<'a>(value: &'a str, options: &[&str], fallback: &'a str) -> &'a str {
    if options.contains(&value) {
        value
    } else {
        fallback
    }
}

fn lightbox_script() -> &'static str {
    r#"<script data-consent-category="necessary">(function(){document.querySelectorAll('[data-gallery]:not([data-gallery-ready])').forEach(function(root){root.setAttribute('data-gallery-ready','');var triggers=Array.from(root.querySelectorAll('[data-gallery-open]')),dialog=root.querySelector('[data-gallery-dialog]');if(!dialog||!triggers.length)return;var image=dialog.querySelector('[data-gallery-lightbox-image]'),caption=dialog.querySelector('[data-gallery-lightbox-caption]'),status=dialog.querySelector('[data-gallery-status]'),previous=dialog.querySelector('[data-gallery-prev]'),next=dialog.querySelector('[data-gallery-next]'),close=dialog.querySelector('.gallery__lightbox-close'),index=0,lastFocus=null;function show(nextIndex){index=(nextIndex+triggers.length)%triggers.length;var trigger=triggers[index],source=trigger.querySelector('img');image.src=source.currentSrc||source.src;image.alt=source.alt;caption.textContent=root.dataset.lightboxCaptions==='true'?trigger.dataset.galleryCaption||'':'';caption.hidden=!caption.textContent;status.textContent='Image '+(index+1)+' of '+triggers.length;}function open(nextIndex,trigger){lastFocus=trigger;show(nextIndex);dialog.hidden=false;document.documentElement.classList.add('gallery-lightbox-open');close.focus();}function shut(){dialog.hidden=true;image.removeAttribute('src');document.documentElement.classList.remove('gallery-lightbox-open');if(lastFocus)lastFocus.focus();}triggers.forEach(function(trigger,i){trigger.addEventListener('click',function(){open(i,trigger);});});dialog.querySelectorAll('[data-gallery-close]').forEach(function(button){button.addEventListener('click',shut);});if(previous)previous.addEventListener('click',function(){show(index-1);});if(next)next.addEventListener('click',function(){show(index+1);});dialog.addEventListener('keydown',function(event){if(event.key==='Escape'){event.preventDefault();shut();return;}if(event.key==='ArrowLeft'&&triggers.length>1){event.preventDefault();show(index-1);return;}if(event.key==='ArrowRight'&&triggers.length>1){event.preventDefault();show(index+1);return;}if(event.key==='Tab'){var focusable=Array.from(dialog.querySelectorAll('button:not([hidden])'));if(!focusable.length)return;var first=focusable[0],last=focusable[focusable.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});});}());</script>"#
}

bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_images_in_source_order_with_escaped_content() {
        let html = render_gallery(
            r#"{
            "images": [
                {"url":"/first.jpg","alt":"First & foremost","caption":"One < two"},
                {"url":"/second.jpg","alt":"Second","caption":"Last"}
            ],
            "show_captions": true,
            "lightbox": false
        }"#,
        );

        let first = html.find("/first.jpg").unwrap();
        let second = html.find("/second.jpg").unwrap();
        assert!(first < second);
        assert!(html.contains(r#"alt="First & foremost""#));
        assert!(!html.contains(r#"alt="First & foremost"><script"#));
        assert!(html.contains("One &lt; two"));
        assert!(!html.contains("data-gallery-dialog"));
    }

    #[test]
    fn clamps_layout_values_and_image_focus() {
        let html = render_gallery(
            r#"{
            "images":[{"url":"/photo.jpg","image_scale":175,"image_focus_x":-10,"image_focus_y":140}],
            "layout":"unknown",
            "columns_desktop":99,
            "columns_tablet":0,
            "columns_mobile":8,
            "gap":100,
            "border_radius":-5,
            "aspect_ratio":"invalid",
            "object_fit":"invalid"
        }"#,
        );

        assert!(html.contains("gallery--grid"));
        assert!(html.contains("gallery--ratio-landscape"));
        assert!(html.contains("gallery--fit-cover"));
        assert!(html.contains("--gallery-columns-desktop: 6"));
        assert!(html.contains("--gallery-columns-tablet: 1"));
        assert!(html.contains("--gallery-columns-mobile: 2"));
        assert!(html.contains("--gallery-gap: 64px"));
        assert!(html.contains("--gallery-radius: 0px"));
        assert!(html.contains("--gallery-image-scale: 1.75"));
        assert!(html.contains("--gallery-image-position-x: 0%"));
        assert!(html.contains("--gallery-image-position-y: 100%"));
        assert!(html.contains(r#"data-gallery-image-index="0""#));
        assert!(html.contains("gallery__image-frame"));
    }

    #[test]
    fn lightbox_has_dialog_controls_and_accessible_labels() {
        let html = render_gallery(
            r#"{
            "images":[
                {"url":"/one.jpg","alt":"One","caption":"Caption one"},
                {"url":"/two.jpg","alt":"","caption":"Caption two"}
            ],
            "lightbox":true,
            "lightbox_captions":false
        }"#,
        );

        assert!(html.contains(r#"role="dialog" aria-modal="true""#));
        assert!(html.contains(r#"aria-label="Open image 1 of 2: One""#));
        assert!(html.contains(r#"aria-label="Open image 2 of 2""#));
        assert!(html.contains("data-gallery-prev"));
        assert!(html.contains("data-gallery-next"));
        assert!(html.contains("data-lightbox-captions=\"false\""));
        assert!(html.contains("event.key==='Escape'"));
        assert!(html.contains("event.key==='Tab'"));
    }

    #[test]
    fn empty_gallery_renders_nothing_for_published_pages() {
        let html = render_gallery("{}");
        assert!(html.is_empty());

        let blank_html = render_gallery(r#"{"images":[{"url":"   "}]}"#);
        assert!(blank_html.is_empty());
    }

    #[test]
    fn blank_urls_do_not_distort_lightbox_position_or_controls() {
        let html = render_gallery(
            r#"{"images":[{"url":""},{"url":"/only.jpg","alt":"Only"}],"lightbox":true}"#,
        );

        assert!(html.contains(r#"aria-label="Open image 1 of 1: Only""#));
        assert!(html.contains(r#"data-gallery-prev aria-label="Previous image" hidden"#));
        assert!(html.contains(r#"<script data-consent-category="necessary">"#));
    }

    #[test]
    fn lightbox_caption_is_available_when_grid_captions_are_hidden() {
        let html = render_gallery(
            r#"{"images":[{"url":"/one.jpg","caption":"Lightbox only"}],"show_captions":false,"lightbox":true,"lightbox_captions":true}"#,
        );

        assert!(html.contains(r#"data-gallery-caption="Lightbox only""#));
        assert!(!html.contains(r#"class="gallery__caption""#));
        assert!(html.contains("trigger.dataset.galleryCaption"));
    }
}
