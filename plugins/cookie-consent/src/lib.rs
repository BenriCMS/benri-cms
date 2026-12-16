#[allow(warnings)]
mod bindings;

use bindings::Guest;
use cms_plugin_utils::{escape_attr, escape_html};
use serde::Deserialize;

struct Component;

#[derive(Deserialize, Clone)]
#[serde(default)]
struct CookieConsentData {
    title: String,
    description: String,
    accept_label: String,
    reject_label: String,
    manage_label: String,
    save_label: String,
    close_label: String,
    reopen_label: String,
    preferences_title: String,
    preferences_intro: String,
    policy_label: String,
    policy_url: String,
    position: String,
    primary_color: String,
    background_color: String,
    text_color: String,
    muted_color: String,
    border_color: String,
    secondary_color: String,
    border_radius: u8,
    consent_version: u32,
    expiry_days: u16,
    analytics_enabled: bool,
    marketing_enabled: bool,
    preferences_enabled: bool,
    respect_gpc: bool,
    respect_dnt: bool,
    necessary_label: String,
    necessary_description: String,
    analytics_label: String,
    analytics_description: String,
    marketing_label: String,
    marketing_description: String,
    preferences_label: String,
    preferences_description: String,
    cookie_name: String,
    same_site: String,
    secure_policy: String,
    cookie_domain: String,
    allow_close: bool,
    inherit_theme: bool,
    overlay_color: String,
    overlay_opacity: u8,
    max_width: u16,
    content_padding: u8,
    font_size: u8,
    title_size: u8,
    shadow_strength: u8,
    button_order: String,
    full_width_mobile: bool,
    z_index: u32,
    custom_class: String,
    preview: bool,
}

impl Default for CookieConsentData {
    fn default() -> Self {
        Self {
            title: "We value your privacy".into(),
            description: "We use cookies to improve your experience. You can accept all cookies, reject non-essential cookies, or choose your preferences.".into(),
            accept_label: "Accept all".into(),
            reject_label: "Reject non-essential".into(),
            manage_label: "Manage preferences".into(),
            save_label: "Save choices".into(),
            close_label: "Close cookie preferences".into(),
            reopen_label: "Cookie settings".into(),
            preferences_title: "Cookie preferences".into(),
            preferences_intro: "Choose which optional cookies you allow. Necessary cookies are always active.".into(),
            policy_label: "Cookie policy".into(),
            policy_url: "/cookie-policy".into(),
            position: "bottom".into(),
            primary_color: "#2563eb".into(),
            background_color: "#ffffff".into(),
            text_color: "#0f172a".into(),
            muted_color: "#475569".into(),
            border_color: "#cbd5e1".into(),
            secondary_color: "#f1f5f9".into(),
            border_radius: 14,
            consent_version: 1,
            expiry_days: 180,
            analytics_enabled: true,
            marketing_enabled: true,
            preferences_enabled: true,
            respect_gpc: true,
            respect_dnt: false,
            necessary_label: "Necessary".into(),
            necessary_description: "Required for the website to function.".into(),
            analytics_label: "Analytics".into(),
            analytics_description: "Helps us understand how the website is used.".into(),
            marketing_label: "Marketing".into(),
            marketing_description: "Used to deliver relevant advertising and measure campaigns.".into(),
            preferences_label: "Preferences".into(),
            preferences_description: "Remembers choices that personalize your experience.".into(),
            cookie_name: "cms_cookie_consent".into(),
            same_site: "Lax".into(),
            secure_policy: "auto".into(),
            cookie_domain: String::new(),
            allow_close: true,
            inherit_theme: true,
            overlay_color: "#0f172a".into(),
            overlay_opacity: 60,
            max_width: 608,
            content_padding: 20,
            font_size: 16,
            title_size: 19,
            shadow_strength: 20,
            button_order: "accept-first".into(),
            full_width_mobile: true,
            z_index: 2_147_483_000,
            custom_class: String::new(),
            preview: false,
        }
    }
}

fn safe_color(value: &str, fallback: &str) -> String {
    let valid = value.len() == 7
        && value.starts_with('#')
        && value[1..].chars().all(|character| character.is_ascii_hexdigit());
    if valid { value.to_string() } else { fallback.to_string() }
}

// These helpers receive opaque #RRGGBB values validated by safe_color.
fn luminance(color: &str) -> f64 {
    let channel = |start| {
        let encoded = u8::from_str_radix(&color[start..start + 2], 16).unwrap() as f64 / 255.0;
        if encoded <= 0.04045 { encoded / 12.92 } else { ((encoded + 0.055) / 1.055).powf(2.4) }
    };
    0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

fn contrast_ratio(first: &str, second: &str) -> f64 {
    let first = luminance(first);
    let second = luminance(second);
    (first.max(second) + 0.05) / (first.min(second) + 0.05)
}

fn contrasting_text_color(background: &str) -> &'static str {
    let luminance = luminance(background);
    if (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) { "#000" } else { "#fff" }
}

fn category(key: &str, label: &str, description: &str, enabled: bool, locked: bool) -> String {
    if !enabled { return String::new(); }
    format!(r#"<label class="cms-consent__category"><span><strong>{}</strong><small>{}</small></span><input type="checkbox" data-consent-toggle="{}" {} {}><i aria-hidden="true"></i></label>"#,
        escape_html(label), escape_html(description), key,
        if locked { "checked disabled" } else { "" },
        if locked { "aria-label=\"Necessary cookies are always active\"" } else { "" })
}

impl Guest for Component {
    fn render(data: String, _context: String) -> String {
        let settings: CookieConsentData = serde_json::from_str(&data).unwrap_or_default();
        let position = match settings.position.as_str() {
            "top" | "bottom-left" | "bottom-right" | "center" => settings.position.as_str(),
            _ => "bottom",
        };
        let primary = if settings.inherit_theme { "var(--theme-primary,#2563eb)".to_string() } else { safe_color(&settings.primary_color, "#2563eb") };
        let primary_text = if settings.inherit_theme { "#fff" } else { contrasting_text_color(&primary) };
        let background = if settings.inherit_theme { "var(--theme-surface-elevated,#ffffff)".to_string() } else { safe_color(&settings.background_color, "#ffffff") };
        let link = if settings.inherit_theme || contrast_ratio(&primary, &background) >= 4.5 {
            primary.as_str()
        } else {
            contrasting_text_color(&background)
        };
        let text = if settings.inherit_theme { "var(--theme-text,#0f172a)".to_string() } else { safe_color(&settings.text_color, "#0f172a") };
        let muted = if settings.inherit_theme { "var(--theme-text-muted,#475569)".to_string() } else { safe_color(&settings.muted_color, "#475569") };
        let border = if settings.inherit_theme { "var(--theme-border,#cbd5e1)".to_string() } else { safe_color(&settings.border_color, "#cbd5e1") };
        // Themes expose `surface`, but `surface-muted` is not part of the theme
        // contract. Falling straight back to a light color made secondary
        // buttons white in otherwise dark inherited themes.
        let secondary = if settings.inherit_theme { "var(--theme-surface-muted,var(--theme-surface,var(--theme-surface-elevated,#f1f5f9)))".to_string() } else { safe_color(&settings.secondary_color, "#f1f5f9") };
        let overlay = safe_color(&settings.overlay_color, "#0f172a");
        let categories = format!("{}{}{}{}",
            category("necessary", &settings.necessary_label, &settings.necessary_description, true, true),
            category("analytics", &settings.analytics_label, &settings.analytics_description, settings.analytics_enabled, false),
            category("marketing", &settings.marketing_label, &settings.marketing_description, settings.marketing_enabled, false),
            category("preferences", &settings.preferences_label, &settings.preferences_description, settings.preferences_enabled, false));
        let cookie_name = if !settings.cookie_name.is_empty() && settings.cookie_name.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-')) { settings.cookie_name.as_str() } else { "cms_cookie_consent" };
        let same_site = match settings.same_site.as_str() { "Strict" | "None" => settings.same_site.as_str(), _ => "Lax" };
        let secure_policy = match settings.secure_policy.as_str() { "always" | "never" => settings.secure_policy.as_str(), _ => "auto" };
        let cookie_domain = if settings.cookie_domain.len() <= 253
            && settings.cookie_domain.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-')) {
            settings.cookie_domain.as_str()
        } else { "" };
        let custom_class = settings.custom_class.split_whitespace()
            .filter(|class| class.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_')))
            .collect::<Vec<_>>().join(" ");
        let close_button = if settings.allow_close { format!(r#"<button type="button" data-consent-action="close" aria-label="{}">×</button>"#, escape_attr(&settings.close_label)) } else { String::new() };
        let overlay_action = if settings.allow_close { " data-consent-action=\"close\"" } else { "" };
        let accept_button = format!(r#"<button type="button" data-consent-action="accept" class="cms-consent__primary">{}</button>"#, escape_html(&settings.accept_label));
        let reject_button = format!(r#"<button type="button" data-consent-action="reject">{}</button>"#, escape_html(&settings.reject_label));
        let ordered_buttons = if settings.button_order == "reject-first" {
            format!("{}{}", reject_button, accept_button)
        } else {
            format!("{}{}", accept_button, reject_button)
        };

        format!(r#"
<div id="cms-cookie-consent" class="cms-consent cms-consent--{} {} {}" style="--consent-primary:{};--consent-primary-text:{};--consent-link:{};--consent-bg:{};--consent-text:{};--consent-muted:{};--consent-border:{};--consent-secondary:{};--consent-overlay:{};--consent-overlay-opacity:{}%;--consent-radius:{}px;--consent-max-width:{}px;--consent-padding:{}px;--consent-font-size:{}px;--consent-title-size:{}px;--consent-shadow-strength:{}%;--consent-z-index:{}" data-inherit-theme="{}" data-version="{}" data-expiry="{}" data-preview="{}" data-respect-gpc="{}" data-respect-dnt="{}" data-allow-close="{}" data-cookie-name="{}" data-same-site="{}" data-secure-policy="{}" data-cookie-domain="{}" hidden>
  <section class="cms-consent__banner" role="region" aria-labelledby="cms-consent-title">
    <div class="cms-consent__copy"><h2 id="cms-consent-title">{}</h2><p>{}</p><a href="{}">{}</a></div>
    <div class="cms-consent__actions">{}<button type="button" data-consent-action="manage">{}</button></div>
  </section>
  <div class="cms-consent__overlay"{} hidden></div>
  <section class="cms-consent__dialog" role="dialog" aria-modal="true" aria-labelledby="cms-consent-dialog-title" aria-describedby="cms-consent-dialog-description" hidden>
    <div class="cms-consent__dialog-head"><h2 id="cms-consent-dialog-title">{}</h2>{}</div>
    <p id="cms-consent-dialog-description">{}</p>
    <div class="cms-consent__categories">{}</div>
    <div class="cms-consent__actions"><button type="button" data-consent-action="save" class="cms-consent__primary">{}</button>{}</div>
    <div class="cms-consent__status" role="status" aria-live="polite"></div>
  </section>
</div>
<noscript><section class="cms-consent-noscript"><strong>{}</strong><p>{}</p><a href="{}">{}</a></section></noscript>
<style>{}</style><script>{}
{}</script>"#,
            position, escape_attr(&custom_class), if settings.full_width_mobile { "cms-consent--mobile-full" } else { "" },
            primary, primary_text, link, background, text, muted, border, secondary, overlay, settings.overlay_opacity.min(90), settings.border_radius.min(32),
            settings.max_width.clamp(280, 1000), settings.content_padding.clamp(8, 48), settings.font_size.clamp(12, 24),
            settings.title_size.clamp(14, 36), settings.shadow_strength.min(100), settings.z_index.clamp(1000, 2_147_483_000),
            settings.inherit_theme, settings.consent_version.max(1), settings.expiry_days.clamp(1, 730), settings.preview, settings.respect_gpc, settings.respect_dnt, settings.allow_close, escape_attr(cookie_name), same_site, secure_policy, escape_attr(cookie_domain),
            escape_html(&settings.title), escape_html(&settings.description), escape_attr(&settings.policy_url), escape_html(&settings.policy_label),
            ordered_buttons, escape_html(&settings.manage_label),
            overlay_action, escape_html(&settings.preferences_title), close_button, escape_html(&settings.preferences_intro), categories, escape_html(&settings.save_label), ordered_buttons,
            escape_html(&settings.reopen_label), escape_html(&settings.description), escape_attr(&settings.policy_url), escape_html(&settings.policy_label),
            CSS, SCRIPT, CONTRAST_SCRIPT)
    }
}

const CSS: &str = r#"
.cms-consent{position:fixed;z-index:var(--consent-z-index);inset:auto 0 0;color:var(--consent-text);font:normal var(--consent-font-size)/1.5 system-ui,sans-serif}.cms-consent[hidden]{display:none!important}.cms-consent--top{inset:0 0 auto}.cms-consent--bottom-left,.cms-consent--bottom-right{inset:auto auto 1rem 1rem;max-width:var(--consent-max-width)}.cms-consent--bottom-right{inset:auto 1rem 1rem auto}.cms-consent--center{inset:0;display:grid;place-items:center;padding:1rem;background:color-mix(in srgb,var(--consent-overlay) var(--consent-overlay-opacity),transparent)}.cms-consent__banner,.cms-consent__dialog{box-sizing:border-box;background:var(--consent-bg);border:1px solid var(--consent-border);box-shadow:0 14px 45px color-mix(in srgb,#000 var(--consent-shadow-strength),transparent);padding:var(--consent-padding)}.cms-consent__banner{display:flex;align-items:center;justify-content:space-between;gap:1.5rem}.cms-consent--bottom-left .cms-consent__banner,.cms-consent--bottom-right .cms-consent__banner,.cms-consent--center .cms-consent__banner{border-radius:var(--consent-radius);display:block}.cms-consent--center .cms-consent__banner{width:min(100%,var(--consent-max-width));box-shadow:0 24px 70px color-mix(in srgb,#000 var(--consent-shadow-strength),transparent)}.cms-consent h2,.cms-consent p{margin:0}.cms-consent h2{font-size:var(--consent-title-size)}.cms-consent p{margin-top:.35rem;color:var(--consent-muted)}.cms-consent a{color:var(--consent-link,var(--consent-primary))}.cms-consent__actions{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:.8rem}.cms-consent button{border:1px solid var(--consent-border);border-radius:calc(var(--consent-radius) * .65);background:var(--consent-secondary);color:inherit;cursor:pointer;font:inherit;font-weight:650;padding:.65rem 1rem}.cms-consent button:focus-visible,.cms-consent a:focus-visible{outline:3px solid color-mix(in srgb,var(--consent-primary) 50%,transparent);outline-offset:2px}.cms-consent button.cms-consent__primary{background:var(--consent-primary);border-color:var(--consent-primary);color:var(--consent-primary-text,#fff)}.cms-consent a,.cms-consent button.cms-consent__primary{transition:none}.cms-consent__overlay{position:fixed;inset:0;background:color-mix(in srgb,var(--consent-overlay) var(--consent-overlay-opacity),transparent)}.cms-consent__dialog{position:fixed;z-index:1;left:50%;top:50%;width:min(92vw,var(--consent-max-width));max-height:90vh;overflow:auto;transform:translate(-50%,-50%);border-radius:var(--consent-radius)}.cms-consent__dialog-head{display:flex;align-items:center;justify-content:space-between;gap:1rem}.cms-consent__dialog-head button{border:0;font-size:1.5rem;padding:.2rem .5rem}.cms-consent__category{display:flex;align-items:center;justify-content:space-between;gap:1rem;border-top:1px solid var(--consent-border);padding:1rem 0}.cms-consent__category span,.cms-consent__category small{display:block}.cms-consent__category small{color:var(--consent-muted);margin-top:.2rem}.cms-consent__category input{position:absolute;opacity:0}.cms-consent__category i{flex:0 0 auto;width:2.7rem;height:1.5rem;border-radius:2rem;background:#94a3b8;position:relative}.cms-consent__category i:after{content:"";position:absolute;width:1.1rem;height:1.1rem;left:.2rem;top:.2rem;border-radius:50%;background:#fff;transition:transform .15s}.cms-consent__category input:checked+i{background:var(--consent-primary)}.cms-consent__category input:checked+i:after{transform:translateX(1.2rem)}.cms-consent__category input:focus-visible+i{outline:3px solid color-mix(in srgb,var(--consent-primary) 50%,transparent);outline-offset:2px}.cms-consent__status{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}.cms-consent-noscript{position:fixed;z-index:2147483000;right:1rem;bottom:1rem;box-sizing:border-box;max-width:38rem;border:1px solid #cbd5e1;border-radius:.75rem;background:#fff;box-shadow:0 14px 45px #0003;color:#0f172a;padding:1rem;font:normal 1rem/1.5 system-ui,sans-serif}.cms-consent-noscript p{margin:.35rem 0}.cms-consent-noscript a{color:#1d4ed8}@media(max-width:720px){.cms-consent:not(.cms-consent--center),.cms-consent--bottom-left,.cms-consent--bottom-right{inset:auto 0 0;max-width:none}.cms-consent__banner{display:block}.cms-consent--mobile-full .cms-consent__actions{display:grid}.cms-consent--mobile-full .cms-consent__actions button{width:100%}.cms-consent-noscript{inset:auto 0 0;max-width:none;border-radius:0}}@media(prefers-reduced-motion:reduce){.cms-consent__category i:after{transition:none}}
"#;

const CONTRAST_SCRIPT: &str = include_str!("contrast.js");

const SCRIPT: &str = r#"
(function(){
var root=document.getElementById('cms-cookie-consent');if(!root||root.dataset.ready)return;root.dataset.ready='1';
var key=root.dataset.cookieName||'cms_cookie_consent',sameSite=root.dataset.sameSite||'Lax',securePolicy=root.dataset.securePolicy||'auto',cookieDomain=root.dataset.cookieDomain||'',version=Number(root.dataset.version)||1,days=Number(root.dataset.expiry)||180,preview=root.dataset.preview==='true',allowClose=root.dataset.allowClose==='true',dialog=root.querySelector('.cms-consent__dialog'),overlay=root.querySelector('.cms-consent__overlay'),status=root.querySelector('.cms-consent__status'),lastFocus=null;
function read(){if(preview)return null;var part=document.cookie.split('; ').find(function(v){return v.indexOf(key+'=')===0});if(!part)return null;try{var value=JSON.parse(decodeURIComponent(part.slice(key.length+1))),categories=value.categories,updated=Date.parse(value.updatedAt),now=Date.now();if((value.schema!==undefined&&value.schema!==1)||value.version!==version||!Number.isFinite(updated)||updated>now+300000||now-updated>days*86400000||!categories||categories.necessary!==true)return null;for(var category of ['analytics','marketing','preferences'])if(categories[category]!==undefined&&typeof categories[category]!=='boolean')return null;return value}catch(e){return null}}
function choices(mode){var value={necessary:true};root.querySelectorAll('[data-consent-toggle]').forEach(function(input){var category=input.dataset.consentToggle;value[category]=category==='necessary'||mode==='all'||(mode==='selected'&&input.checked)});return value}
function resolve(path){return path.split('.').reduce(function(value,key){return value&&value[key]},window)}
function clearAnalyticsCookies(){document.cookie.split(';').forEach(function(part){var name=part.split('=')[0].trim();if(name==='_gid'||name==='_gat'||name.indexOf('_ga')===0){var expired=name+'=; Path=/; Max-Age=0; SameSite=Lax';document.cookie=expired;if(location.hostname.indexOf('.')>0)document.cookie=expired+'; Domain=.'+location.hostname}})}
function signal(value){if(typeof window.gtag==='function')window.gtag('consent','update',{analytics_storage:value.analytics?'granted':'denied',ad_storage:value.marketing?'granted':'denied',ad_user_data:value.marketing?'granted':'denied',ad_personalization:value.marketing?'granted':'denied'})}
function cleanup(previous,next){if(previous.analytics&&!next.analytics)clearAnalyticsCookies();document.querySelectorAll('script[data-consent-managed]').forEach(function(script){var category=script.dataset.consentCategory;if(previous[category]&&!next[category]){var callback=script.dataset.consentCleanup&&resolve(script.dataset.consentCleanup);if(typeof callback==='function')try{callback()}catch(e){}script.remove();document.querySelectorAll('script[type="text/plain"][data-consent-category="'+category+'"]').forEach(function(source){delete source.dataset.activated})}})}
function activate(value){signal(value);document.querySelectorAll('script[type="text/plain"][data-consent-category]').forEach(function(old){if(!value[old.dataset.consentCategory]||old.dataset.activated)return;var script=document.createElement('script');Array.from(old.attributes).forEach(function(a){if(a.name!=='type')script.setAttribute(a.name,a.value)});script.dataset.consentManaged='true';script.text=old.text;old.dataset.activated='true';old.parentNode.insertBefore(script,old.nextSibling)});window.dispatchEvent(new CustomEvent('cms:consent-changed',{detail:value}))}
function persist(value){var previous=window.cmsConsent?window.cmsConsent.get():{necessary:true};if(!preview){var payload={schema:1,version:version,updatedAt:new Date().toISOString(),categories:value},secure=securePolicy==='always'||(securePolicy==='auto'&&location.protocol==='https:');document.cookie=key+'='+encodeURIComponent(JSON.stringify(payload))+'; Path=/; Max-Age='+(days*86400)+'; SameSite='+sameSite+(secure?'; Secure':'')+(cookieDomain?'; Domain='+cookieDomain:'')}if(status)status.textContent='Cookie preferences saved.';cleanup(previous,value);activate(value);root.hidden=true;close()}
function open(){lastFocus=document.activeElement;dialog.hidden=false;overlay.hidden=false;root.hidden=false;var saved=read();root.querySelectorAll('[data-consent-toggle]').forEach(function(input){if(!input.disabled)input.checked=!!(saved&&saved.categories[input.dataset.consentToggle])});dialog.querySelector('button').focus()}
function close(){if(!allowClose&&!root.hidden)return;dialog.hidden=true;overlay.hidden=true;if(lastFocus&&lastFocus.focus)lastFocus.focus()}
root.addEventListener('click',function(event){var button=event.target.closest('[data-consent-action]');if(!button)return;var action=button.dataset.consentAction;if(action==='accept')persist(choices('all'));if(action==='reject')persist(choices('none'));if(action==='save')persist(choices('selected'));if(action==='manage')open();if(action==='close')close()});
document.addEventListener('keydown',function(event){if(dialog.hidden)return;if(event.key==='Escape'&&allowClose){close();return}if(event.key==='Tab'){var focusable=Array.from(dialog.querySelectorAll('button,input:not([disabled]),a[href]'));if(!focusable.length)return;var first=focusable[0],last=focusable[focusable.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}}});
window.cmsConsent={has:function(category){var value=read();return category==='necessary'||!!(value&&value.categories[category])},open:open,get:function(){var value=read();return value?value.categories:(window.__cmsConsentEarly||{necessary:true})}};
document.querySelectorAll('[data-cms-cookie-settings]').forEach(function(link){link.addEventListener('click',function(event){event.preventDefault();open()})});
var saved=read(),gpc=root.dataset.respectGpc==='true'&&navigator.globalPrivacyControl===true,dnt=root.dataset.respectDnt==='true'&&(navigator.doNotTrack==='1'||window.doNotTrack==='1');if(saved){root.hidden=true;activate(saved.categories)}else if(!preview&&(gpc||dnt)){persist(choices('none'))}else{root.hidden=false}window.dispatchEvent(new CustomEvent('cms:consent-ready',{detail:window.cmsConsent.get()}));
})();
"#;

bindings::export!(Component with_types_in bindings);

#[cfg(test)]
#[path = "tests.rs"]
mod tests;
