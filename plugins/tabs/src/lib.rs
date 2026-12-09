#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{escape_attr, escape_html, ClassBuilder, StyleBuilder};
use serde::Deserialize;

struct Component;

#[derive(Deserialize)]
#[serde(default)]
struct TabsData {
    items: Vec<TabItem>,
    default_tab: usize,
    orientation: String,
    style: String,
    tab_width: String,
    tab_alignment: String,
    tab_padding_x: f64,
    tab_padding_y: f64,
    gap: f64,
    content_padding: f64,
    content_border: bool,
    content_background: bool,
    border_radius: f64,
    custom_class: String,
}

impl Default for TabsData {
    fn default() -> Self {
        Self {
            items: vec![
                TabItem {
                    label: "Overview".into(),
                    content: "<p>Introduce this topic with clear, useful information.</p>".into(),
                    ..TabItem::default()
                },
                TabItem {
                    label: "Details".into(),
                    content: "<p>Add supporting details, links, or other rich content here.</p>"
                        .into(),
                    ..TabItem::default()
                },
            ],
            default_tab: 0,
            orientation: "horizontal".into(),
            style: "underline".into(),
            tab_width: "equal".into(),
            tab_alignment: "left".into(),
            tab_padding_x: 16.0,
            tab_padding_y: 12.0,
            gap: 8.0,
            content_padding: 24.0,
            content_border: true,
            content_background: true,
            border_radius: 8.0,
            custom_class: String::new(),
        }
    }
}

#[derive(Deserialize)]
#[serde(default)]
struct TabItem {
    label: String,
    content: String,
    media_type: String,
    image_url: String,
    image_alt: String,
    video_url: String,
    video_title: String,
    media_position: String,
}

impl Default for TabItem {
    fn default() -> Self {
        Self {
            label: "New tab".into(),
            content: "<p>Add tab content here.</p>".into(),
            media_type: "none".into(),
            image_url: String::new(),
            image_alt: String::new(),
            video_url: String::new(),
            video_title: String::new(),
            media_position: "above".into(),
        }
    }
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct RenderContext {
    block_id: String,
}

impl Guest for Component {
    fn render(data: String, context: String) -> String {
        render_tabs(&data, &context)
    }
}

/// Native entry point used by tests and the browser fixture.
pub fn render_tabs(data: &str, context: &str) -> String {
    let tabs: TabsData = serde_json::from_str(data).unwrap_or_default();
    if tabs.items.is_empty() {
        return String::new();
    }

    let context: RenderContext = serde_json::from_str(context).unwrap_or_default();
    let instance_id = normalize_id(if context.block_id.trim().is_empty() {
        "instance"
    } else {
        context.block_id.trim()
    });
    let orientation = allowed(&tabs.orientation, &["horizontal", "vertical"], "horizontal");
    let style = allowed(&tabs.style, &["underline", "pills", "boxed"], "underline");
    let tab_width = allowed(&tabs.tab_width, &["equal", "auto"], "equal");
    let tab_alignment = allowed(&tabs.tab_alignment, &["left", "center", "right"], "left");
    let active_index = if tabs.default_tab < tabs.items.len() {
        tabs.default_tab
    } else {
        0
    };
    let classes = ClassBuilder::new("tabs")
        .add(&format!("tabs--{}", orientation))
        .add(&format!("tabs--style-{}", style))
        .add(&format!("tabs--width-{}", tab_width))
        .add(&format!("tabs--align-{}", tab_alignment))
        .add_if(tabs.content_border, "tabs--content-border")
        .add_if(tabs.content_background, "tabs--content-background")
        .add_if(
            !tabs.custom_class.trim().is_empty(),
            tabs.custom_class.trim(),
        )
        .build();
    let inline_style = StyleBuilder::new()
        .var("--tabs-gap", &format!("{}px", tabs.gap.clamp(0.0, 48.0)))
        .var(
            "--tabs-tab-padding-x",
            &format!("{}px", tabs.tab_padding_x.clamp(0.0, 48.0)),
        )
        .var(
            "--tabs-tab-padding-y",
            &format!("{}px", tabs.tab_padding_y.clamp(4.0, 32.0)),
        )
        .var(
            "--tabs-content-padding",
            &format!("{}px", tabs.content_padding.clamp(8.0, 64.0)),
        )
        .var(
            "--tabs-radius",
            &format!("{}px", tabs.border_radius.clamp(0.0, 32.0)),
        )
        .build_attr();

    let tab_buttons = tabs
        .items
        .iter()
        .enumerate()
        .map(|(index, item)| {
            let selected = index == active_index;
            let label = tab_label(item, index);
            format!(
                r#"<button class="tabs__tab" type="button" role="tab" id="{}-tab-{}" aria-controls="{}-panel-{}" aria-selected="{}" tabindex="{}" data-tab-trigger data-tab-index="{}"><span data-tabs-edit="label">{}</span></button>"#,
                instance_id,
                index + 1,
                instance_id,
                index + 1,
                selected,
                if selected { "0" } else { "-1" },
                index,
                escape_html(&label),
            )
        })
        .collect::<String>();

    let items = tabs
        .items
        .iter()
        .enumerate()
        .map(|(index, item)| render_item(item, index, index == active_index, &instance_id))
        .collect::<String>();

    format!(
        r#"<section class="{}"{} data-tabs data-tabs-orientation="{}" data-tabs-active="{}" aria-label="Tabbed content"><div class="tabs__tablist" role="tablist" aria-label="Content tabs" aria-orientation="{}" data-tabs-list>{}</div><div class="tabs__items">{}</div></section>{}"#,
        escape_attr(&classes),
        inline_style,
        orientation,
        active_index,
        orientation,
        tab_buttons,
        items,
        tabs_script(),
    )
}

fn render_item(item: &TabItem, index: usize, selected: bool, instance_id: &str) -> String {
    let label = tab_label(item, index);
    let safe_content = sanitize_rich_content(&item.content);
    let media = render_media(item, &label);
    let (media_above, media_below) = if item.media_position == "below" {
        ("", media.as_str())
    } else {
        (media.as_str(), "")
    };
    let hidden = if selected { "" } else { " hidden" };

    format!(
        r#"<article class="tabs__item" data-tabs-item data-tab-index="{}"><h3 class="tabs__accordion-heading"><button class="tabs__accordion-trigger" type="button" id="{}-accordion-{}" aria-controls="{}-panel-{}" aria-expanded="{}" data-tabs-accordion-trigger data-tab-index="{}" hidden><span data-tabs-edit="label">{}</span><span class="tabs__accordion-icon" aria-hidden="true"></span></button></h3><div class="tabs__panel" role="tabpanel" id="{}-panel-{}" aria-labelledby="{}-tab-{}" tabindex="0" data-tab-panel data-tab-index="{}"{}><div class="tabs__panel-inner">{}<div class="tabs__content rich-content" data-tabs-edit="content">{}</div>{}</div></div></article>"#,
        index,
        instance_id,
        index + 1,
        instance_id,
        index + 1,
        selected,
        index,
        escape_html(&label),
        instance_id,
        index + 1,
        instance_id,
        index + 1,
        index,
        hidden,
        media_above,
        safe_content,
        media_below,
    )
}

fn render_media(item: &TabItem, label: &str) -> String {
    match item.media_type.as_str() {
        "image" => {
            let Some(url) = safe_media_url(&item.image_url, true) else {
                return String::new();
            };
            format!(
                r#"<figure class="tabs__media tabs__media--image" data-tabs-media><img src="{}" alt="{}" loading="lazy"></figure>"#,
                escape_attr(url),
                escape_attr(item.image_alt.trim()),
            )
        }
        "video" => {
            let fallback_title;
            let title = if item.video_title.trim().is_empty() {
                fallback_title = format!("{label} video");
                fallback_title.as_str()
            } else {
                item.video_title.trim()
            };
            render_video(&item.video_url, title)
        }
        _ => String::new(),
    }
}

fn render_video(url: &str, title: &str) -> String {
    let Some(url) = safe_media_url(url, false) else {
        return String::new();
    };
    if let Some(embed_url) = video_embed_url(url) {
        return format!(
            r#"<figure class="tabs__media tabs__media--video" data-tabs-media><iframe class="tabs__video-frame" src="{}" title="{}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></figure>"#,
            escape_attr(&embed_url),
            escape_attr(title),
        );
    }
    format!(
        r#"<figure class="tabs__media tabs__media--video" data-tabs-media><video class="tabs__video-player" src="{}" title="{}" controls playsinline preload="metadata"></video></figure>"#,
        escape_attr(url),
        escape_attr(title),
    )
}

fn safe_media_url(url: &str, allow_image_data: bool) -> Option<&str> {
    let url = url.trim();
    if url.starts_with("https://")
        || url.starts_with("http://")
        || url.starts_with('/')
        || url.starts_with("./")
        || url.starts_with("../")
        || (allow_image_data && url.starts_with("data:image/"))
    {
        Some(url)
    } else {
        None
    }
}

fn video_embed_url(url: &str) -> Option<String> {
    if let Some(id) = url.split("youtu.be/").nth(1) {
        let id = id.split(['?', '&', '/', '#']).next().unwrap_or("");
        if !id.is_empty() {
            return Some(format!("https://www.youtube-nocookie.com/embed/{id}"));
        }
    }
    for marker in ["youtube.com/watch?v=", "youtube.com/embed/"] {
        if let Some(id) = url.split(marker).nth(1) {
            let id = id.split(['?', '&', '/', '#']).next().unwrap_or("");
            if !id.is_empty() {
                return Some(format!("https://www.youtube-nocookie.com/embed/{id}"));
            }
        }
    }
    if let Some(id) = url.split("vimeo.com/").nth(1) {
        let id = id
            .trim_start_matches("video/")
            .split(['?', '&', '/', '#'])
            .next()
            .unwrap_or("");
        if !id.is_empty() && id.chars().all(|character| character.is_ascii_digit()) {
            return Some(format!("https://player.vimeo.com/video/{id}"));
        }
    }
    None
}

fn sanitize_rich_content(content: &str) -> String {
    const BLOCK_CLASSES: &[&str] = &[
        "ql-align-left",
        "ql-align-center",
        "ql-align-right",
        "ql-align-justify",
        "ql-direction-ltr",
        "ql-direction-rtl",
        "ql-indent-1",
        "ql-indent-2",
        "ql-indent-3",
        "ql-indent-4",
        "ql-indent-5",
        "ql-indent-6",
        "ql-indent-7",
        "ql-indent-8",
    ];
    const FONT_CLASSES: &[&str] = &[
        "ql-font-arial",
        "ql-font-arial-black",
        "ql-font-comic-sans",
        "ql-font-courier",
        "ql-font-georgia",
        "ql-font-helvetica",
        "ql-font-impact",
        "ql-font-lucida-console",
        "ql-font-tahoma",
        "ql-font-times",
        "ql-font-trebuchet",
        "ql-font-verdana",
        "ql-font-roboto",
        "ql-font-open-sans",
        "ql-font-lato",
        "ql-font-montserrat",
        "ql-font-source-code",
        "ql-font-fira-code",
        "ql-font-inter",
        "ql-font-figtree",
        "ql-font-instrument-serif",
        "ql-font-bricolage-grotesque",
        "ql-font-newsreader",
        "ql-font-geist-mono",
        "ql-font-zalando-sans",
        "ql-font-geom",
        "ql-font-marcellus",
        "ql-font-unbounded",
        "ql-font-ibm-plex-sans",
        "ql-font-biorhyme",
        "ql-font-neuton",
        "ql-font-libre-franklin",
        "ql-font-playfair-display",
    ];

    let mut sanitizer = ammonia::Builder::default();
    for tag in ["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote"] {
        sanitizer.add_allowed_classes(tag, BLOCK_CLASSES);
    }
    sanitizer
        .add_allowed_classes("span", FONT_CLASSES)
        .add_allowed_classes("div", &["ql-code-block-container", "ql-code-block"])
        .add_tag_attributes("span", &["style"])
        .add_tag_attributes("li", &["data-list"])
        .filter_style_properties(
            ["color", "background-color", "font-size"]
                .into_iter()
                .collect(),
        );
    sanitizer.clean(content).to_string()
}

fn tab_label(item: &TabItem, index: usize) -> String {
    let label = item.label.trim();
    if label.is_empty() {
        format!("Tab {}", index + 1)
    } else {
        label.to_string()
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
    let normalized = normalized.trim_matches('-');
    if normalized.is_empty() {
        "tabs-instance".into()
    } else {
        format!("tabs-{normalized}")
    }
}

fn allowed<'a>(value: &'a str, options: &[&str], fallback: &'a str) -> &'a str {
    if options.contains(&value) {
        value
    } else {
        fallback
    }
}

fn tabs_script() -> &'static str {
    r#"<script data-consent-category="necessary">(function(){
document.querySelectorAll('[data-tabs]:not([data-tabs-ready])').forEach(function(root){
  root.setAttribute('data-tabs-ready','');
  var tablist=root.querySelector('[data-tabs-list]');
  var tabs=Array.from(root.querySelectorAll('[data-tab-trigger]'));
  var accordions=Array.from(root.querySelectorAll('[data-tabs-accordion-trigger]'));
  var panels=Array.from(root.querySelectorAll('[data-tab-panel]'));
  if(!tablist||!tabs.length||tabs.length!==accordions.length||tabs.length!==panels.length)return;
  var orientation=root.dataset.tabsOrientation==='vertical'?'vertical':'horizontal';
  var parsed=Number.parseInt(root.dataset.tabsActive||'0',10);
  var active=Number.isInteger(parsed)&&parsed>=0&&parsed<tabs.length?parsed:0;
  var mobileOpen=active;
  var mobileQuery=window.matchMedia('(max-width: 720px)');
  var mobile=mobileQuery.matches;

  function render(){
    root.dataset.tabsActive=String(active);
    tabs.forEach(function(tab,index){
      var selected=index===active;
      tab.setAttribute('aria-selected',String(selected));
      tab.tabIndex=selected?0:-1;
    });
    accordions.forEach(function(button,index){
      button.setAttribute('aria-expanded',String(index===mobileOpen));
    });
    panels.forEach(function(panel,index){
      var shown=mobile?index===mobileOpen:index===active;
      panel.hidden=!shown;
    });
  }

  function setMode(nextMobile){
    mobile=nextMobile;
    tablist.hidden=mobile;
    accordions.forEach(function(button){button.hidden=!mobile;});
    panels.forEach(function(panel,index){
      if(mobile){
        panel.removeAttribute('role');
        panel.removeAttribute('tabindex');
        panel.setAttribute('aria-labelledby',accordions[index].id);
      }else{
        panel.setAttribute('role','tabpanel');
        panel.setAttribute('tabindex','0');
        panel.setAttribute('aria-labelledby',tabs[index].id);
      }
    });
    render();
  }

  function activate(index,focus){
    active=index;
    mobileOpen=index;
    render();
    if(focus)tabs[index].focus();
  }

  tabs.forEach(function(tab,index){
    tab.addEventListener('click',function(){activate(index,false);});
    tab.addEventListener('keydown',function(event){
      var next=index;
      if(event.key==='Home')next=0;
      else if(event.key==='End')next=tabs.length-1;
      else if(orientation==='horizontal'&&event.key==='ArrowRight')next=(index+1)%tabs.length;
      else if(orientation==='horizontal'&&event.key==='ArrowLeft')next=(index-1+tabs.length)%tabs.length;
      else if(orientation==='vertical'&&event.key==='ArrowDown')next=(index+1)%tabs.length;
      else if(orientation==='vertical'&&event.key==='ArrowUp')next=(index-1+tabs.length)%tabs.length;
      else return;
      event.preventDefault();
      activate(next,true);
    });
  });

  accordions.forEach(function(button,index){
    button.addEventListener('click',function(){
      if(mobileOpen===index){mobileOpen=-1;}else{active=index;mobileOpen=index;}
      render();
    });
  });

  function modeChanged(event){
    if(event.matches&&!mobile&&mobileOpen<0)mobileOpen=active;
    setMode(event.matches);
  }
  if(mobileQuery.addEventListener)mobileQuery.addEventListener('change',modeChanged);
  else if(mobileQuery.addListener)mobileQuery.addListener(modeChanged);
  setMode(mobile);
});
}());</script>"#
}

bindings::export!(Component with_types_in bindings);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_tabs_render_accessible_selected_state() {
        let html = render_tabs("{}", r#"{"block_id":"block-42"}"#);

        assert!(html
            .contains(r#"role="tablist" aria-label="Content tabs" aria-orientation="horizontal""#));
        assert!(html.contains(r#"id="tabs-block-42-tab-1""#));
        assert!(html.contains(r#"aria-controls="tabs-block-42-panel-1""#));
        assert!(html.contains(r#"aria-selected="true" tabindex="0""#));
        assert!(html.contains(
            r#"role="tabpanel" id="tabs-block-42-panel-1" aria-labelledby="tabs-block-42-tab-1""#
        ));
        assert_eq!(html.matches(r#"aria-selected="true""#).count(), 1);
        assert_eq!(html.matches(r#"data-tabs-edit="content""#).count(), 2);
        assert_eq!(
            html.matches(r#"data-tab-panel data-tab-index="1" hidden"#)
                .count(),
            1
        );
        assert!(html.contains(r#"<script data-consent-category="necessary">"#));
    }

    #[test]
    fn requested_default_and_vertical_orientation_are_rendered() {
        let html = render_tabs(
            r#"{"items":[{"label":"One"},{"label":"Two"},{"label":"Three"}],"default_tab":2,"orientation":"vertical","style":"boxed"}"#,
            r#"{"block_id":"vertical"}"#,
        );

        assert!(html.contains("tabs--vertical"));
        assert!(html.contains("tabs--style-boxed"));
        assert!(html.contains(r#"aria-orientation="vertical""#));
        assert!(html.contains(r#"data-tabs-active="2""#));
        assert!(html.contains(r#"id="tabs-vertical-tab-3" aria-controls="tabs-vertical-panel-3" aria-selected="true" tabindex="0""#));
        assert!(html.contains("orientation==='vertical'&&event.key==='ArrowDown'"));
        assert!(html.contains("orientation==='horizontal'&&event.key==='ArrowRight'"));
    }

    #[test]
    fn rich_content_is_sanitized_while_formatting_is_preserved() {
        let html = render_tabs(
            r#"{"items":[{"label":"Safe <label>","content":"<p class=\"ql-align-center ql-indent-2 not-allowed\" onclick=\"alert(1)\"><span class=\"ql-font-roboto not-allowed\" style=\"color:#ff0000;font-size:32px;position:fixed;background-image:url(javascript:alert(9))\">Text</span><span class=\"ql-font-playfair-display\">Display</span> <strong>bold</strong> <a href=\"javascript:alert(2)\">bad</a></p><ul><li data-list=\"checked\">Done</li></ul><script>alert(3)</script>"}]}"#,
            "{}",
        );

        assert!(html.contains("Safe &lt;label&gt;"));
        assert!(html.contains(r#"class="ql-align-center ql-indent-2""#));
        assert!(html.contains(r#"class="ql-font-roboto""#));
        assert!(html.contains(r#"class="ql-font-playfair-display""#));
        assert!(html.contains("color:#ff0000"));
        assert!(html.contains("font-size:32px"));
        assert!(html.contains(r#"data-list="checked""#));
        assert!(html.contains(r#"class="tabs__content rich-content""#));
        assert!(html.contains("<strong>bold</strong>"));
        assert!(!html.contains("not-allowed"));
        assert!(!html.contains("position:fixed"));
        assert!(!html.contains("background-image"));
        assert!(!html.contains("onclick"));
        assert!(!html.contains("javascript:"));
        assert!(!html.contains("alert(3)"));
        assert_eq!(html.matches("<script").count(), 1);
    }

    #[test]
    fn invalid_options_fall_back_and_blank_labels_get_names() {
        let html = render_tabs(
            r#"{"items":[{"label":"   ","content":"First"},{"label":"Second","content":"Second"}],"default_tab":99,"orientation":"diagonal","style":"bad","gap":99,"content_padding":2,"border_radius":99,"custom_class":"quoted\"class"}"#,
            r#"{"block_id":"unsafe id!?"}"#,
        );

        assert!(html.contains("tabs--horizontal"));
        assert!(html.contains("tabs--style-underline"));
        assert!(html.contains(r#"data-tabs-active="0""#));
        assert!(html.contains("--tabs-gap: 48px"));
        assert!(html.contains("--tabs-content-padding: 8px"));
        assert!(html.contains("--tabs-radius: 32px"));
        assert!(html.contains(r#">Tab 1</span></button>"#));
        assert!(html.contains("tabs-unsafe-id-tab-1"));
        assert!(html.contains("quoted&quot;class"));
    }

    #[test]
    fn mobile_controls_share_panels_and_switch_semantics() {
        let html = render_tabs(
            r#"{"items":[{"label":"One","content":"<p>Shared once</p>"}]}"#,
            r#"{"block_id":"mobile"}"#,
        );

        assert_eq!(html.matches("<p>Shared once</p>").count(), 1);
        assert!(html.contains(r#"id="tabs-mobile-accordion-1" aria-controls="tabs-mobile-panel-1" aria-expanded="true""#));
        assert!(html.contains("panel.removeAttribute('role')"));
        assert!(html.contains("panel.setAttribute('role','tabpanel')"));
        assert!(html.contains("panel.setAttribute('aria-labelledby',accordions[index].id)"));
        assert!(html.contains("mobileOpen===index"));
    }

    #[test]
    fn empty_tab_set_renders_nothing() {
        assert_eq!(render_tabs(r#"{"items":[]}"#, "{}"), "");
    }

    #[test]
    fn appearance_controls_render_compatible_classes_and_variables() {
        let html = render_tabs(
            r#"{"items":[{"label":"One","content":"Text"}],"tab_alignment":"center","tab_padding_x":22,"tab_padding_y":9,"content_border":false,"content_background":false}"#,
            "{}",
        );

        assert!(html.contains("tabs--align-center"));
        assert!(html.contains("--tabs-tab-padding-x: 22px"));
        assert!(html.contains("--tabs-tab-padding-y: 9px"));
        assert!(!html.contains("tabs--content-border"));
        assert!(!html.contains("tabs--content-background"));

        let defaults = render_tabs("{}", "{}");
        assert!(defaults.contains("tabs--content-border"));
        assert!(defaults.contains("tabs--content-background"));
        assert!(defaults.contains("tabs--width-equal"));
    }

    #[test]
    fn tab_items_render_images_and_videos_safely() {
        let html = render_tabs(
            r#"{"items":[{"label":"Image","content":"<p>Caption</p>","media_type":"image","image_url":"/media/photo.jpg","image_alt":"Useful image"},{"label":"Video","content":"<p>Watch</p>","media_type":"video","video_url":"https://youtu.be/abc123?feature=share","video_title":"Demo","media_position":"below"},{"label":"Unsafe","content":"Text","media_type":"video","video_url":"javascript:alert(1)"}]}"#,
            "{}",
        );

        assert!(html.contains(r#"src="/media/photo.jpg" alt="Useful image""#));
        assert!(
            html.contains(r#"src="https://www.youtube-nocookie.com/embed/abc123" title="Demo""#)
        );
        assert!(html.contains(r#"<div class="tabs__content rich-content" data-tabs-edit="content"><p>Watch</p></div><figure class="tabs__media tabs__media--video""#));
        assert!(!html.contains("javascript:"));
        assert_eq!(html.matches("data-tabs-media").count(), 2);
    }
}
