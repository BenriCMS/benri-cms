//! Published section anchors and responsive visitor navigation controls.
use cms_plugin_utils::escape_html;

/// Put controls before the navigation's mobile toggle. Keep a fallback
/// for third-party navigation markup; links remain functional without JavaScript.
pub(crate) fn insert_controls(navigation: &str, controls: &str) -> String {
    if controls.is_empty() {
        return navigation.into();
    }
    let controls = format!("<div class=\"cms-navigation-controls\">{controls}</div>");
    if let Some(at) = navigation.find("<button type=\"button\" class=\"navbar__mobile-toggle\"") {
        return format!("{}{}{}", &navigation[..at], controls, &navigation[at..]);
    }
    if let Some(at) = navigation.find("</nav>") {
        return format!("{}{}{}", &navigation[..at], controls, &navigation[at..]);
    }
    format!("{navigation}{controls}")
}

/// Anchor the actual block box, without adding a flex/grid child or changing
/// its dimensions. Preserve an authored root ID by placing a second anchor
/// inside that root instead.
pub(crate) fn add_block_anchor(fragment: &str, id: &str) -> String {
    let mut offset = 0;
    while let Some(relative) = fragment[offset..].find('<') {
        let start = offset + relative;
        let tail = &fragment[start + 1..];
        let name_end = tail
            .find(|c: char| !c.is_ascii_alphanumeric() && c != '-')
            .unwrap_or(tail.len());
        let name = &tail[..name_end];
        let mut quote = None;
        let mut end = None;
        for (index, c) in tail.char_indices() {
            if let Some(q) = quote {
                if c == q {
                    quote = None;
                }
            } else if c == '\'' || c == '"' {
                quote = Some(c);
            } else if c == '>' {
                end = Some(start + 1 + index);
                break;
            }
        }
        let Some(end) = end else { break };
        offset = end + 1;
        if name.is_empty() {
            continue;
        }
        if matches!(name.to_ascii_lowercase().as_str(), "style" | "script") {
            if let Some(close) = fragment[offset..]
                .to_ascii_lowercase()
                .find(&format!("</{}>", name.to_ascii_lowercase()))
            {
                offset += close + name.len() + 3;
            }
            continue;
        }
        let opening = &fragment[start + 1 + name_end..end];
        let has_id = opening.split_ascii_whitespace().any(|part| {
            part.eq_ignore_ascii_case("id") || part.to_ascii_lowercase().starts_with("id=")
        });
        if !has_id {
            let at = start + 1 + name_end;
            return format!(
                "{} id=\"{}\"{}",
                &fragment[..at],
                escape_html(id),
                &fragment[at..]
            );
        }
        if opening
            .split_ascii_whitespace()
            .any(|part| part == format!("id=\"{id}\"") || part == format!("id='{id}'"))
        {
            return fragment.into();
        }
        return format!(
            "{}<span id=\"{}\" class=\"cms-section-anchor\" aria-hidden=\"true\"></span>{}",
            &fragment[..end + 1],
            escape_html(id),
            &fragment[end + 1..]
        );
    }
    format!(
        "<span id=\"{}\" class=\"cms-section-anchor\" aria-hidden=\"true\"></span>{fragment}",
        escape_html(id)
    )
}

pub(crate) const CONTROL_STYLES: &str = r#"<style>
.cms-language-switcher{display:flex;align-items:center;gap:.3rem;flex-wrap:wrap}
.cms-language-switcher a{font:inherit;font-size:.8rem;color:inherit;padding:.45rem;border:1px solid currentColor;border-radius:.4rem;text-decoration:none}
.cms-language-switcher a[aria-current]{font-weight:700;text-decoration:underline;text-underline-offset:.2em}
.cms-language-switcher a:focus-visible{outline:2px solid currentColor;outline-offset:3px}
.cms-navigation-controls{display:flex;align-items:center;gap:.6rem;grid-column:4;grid-row:1;justify-self:end;flex-wrap:wrap;color:var(--theme-text,#172b24)}
.navbar.navbar .navbar__container:has(>.cms-navigation-controls){grid-template-columns:auto minmax(0,1fr) auto auto auto}
.navbar.navbar .navbar__container:has(>.cms-navigation-controls)>.navbar__mobile-toggle{grid-column:5}
@media(max-width:1024px){
 .navbar.navbar .navbar__container:has(>.cms-navigation-controls){grid-template-columns:1fr auto}
 .navbar.navbar .navbar__container:has(>.cms-navigation-controls)>.navbar__mobile-toggle{grid-column:2;grid-row:1}
 .navbar.navbar .navbar__container:has(>.cms-navigation-controls)>.cms-navigation-controls{grid-column:2;grid-row:2;justify-self:end}
 .navbar.navbar .navbar__container:has(>.cms-navigation-controls)>.navbar__actions:has(>.navbar__appearance){grid-column:1;grid-row:2;justify-self:start}
}
.cms-section-anchor{display:block;position:absolute;height:0;width:0;pointer-events:none;scroll-margin-top:var(--cms-navigation-offset,110px)}
.page-content [id]{scroll-margin-top:var(--cms-navigation-offset,110px)}
@media(prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto!important}}
</style>"#;

pub(crate) const NAVIGATION_RUNTIME: &str = r#"<script data-consent-category="necessary">(function(){var nav=document.querySelector('.navbar');if(!nav)return;function measure(){document.documentElement.style.setProperty('--cms-navigation-offset',(Math.ceil(nav.getBoundingClientRect().height)+16)+'px')}measure();if(window.ResizeObserver)new ResizeObserver(measure).observe(nav);else window.addEventListener('resize',measure)})();</script>"#;

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn block_anchors_preserve_layout_and_authored_ids() {
        assert_eq!(
            add_block_anchor("<section class=\"hero\">Text</section>", "block-1"),
            "<section id=\"block-1\" class=\"hero\">Text</section>"
        );
        assert_eq!(
            add_block_anchor("<img src=\"a>b.png\">", "photo"),
            "<img id=\"photo\" src=\"a>b.png\">"
        );
        assert!(
            add_block_anchor("<section id=\"authored\">Text</section>", "saved")
                .contains("id=\"authored\"><span id=\"saved\"")
        );
        assert_eq!(
            add_block_anchor("<div id=\"same\">Text</div>", "same"),
            "<div id=\"same\">Text</div>"
        );
        assert!(
            add_block_anchor(
                "<style>.a{color:red}</style><section>Text</section>",
                "saved"
            )
            .contains("</style><section id=\"saved\">")
        );
        assert!(add_block_anchor("<div>Text</div>", "a\"b").contains("id=\"a&quot;b\""));
    }
}
