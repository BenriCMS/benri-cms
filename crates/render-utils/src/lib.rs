mod projected_color;
pub use projected_color::is_projected_color;
/// Shared utilities for CMS plugins.
///
/// Provides escape functions, value mappings, and a style builder
/// so that plugins don't duplicate boilerplate and produce consistent output.

mod appearance;
pub use appearance::{adaptive_background, adaptive_surface_text};

// ─── HTML / Attribute escaping ───────────────────────────────────────────────

/// Escape HTML special characters. Returns the original string unchanged when
/// no escaping is needed (fast path).
#[inline]
pub fn escape_html(s: &str) -> String {
    if !s.bytes().any(|b| matches!(b, b'&' | b'<' | b'>' | b'"' | b'\'')) {
        return s.to_string();
    }

    let mut result = String::with_capacity(s.len() + s.len() / 8);
    for c in s.chars() {
        match c {
            '&' => result.push_str("&amp;"),
            '<' => result.push_str("&lt;"),
            '>' => result.push_str("&gt;"),
            '"' => result.push_str("&quot;"),
            '\'' => result.push_str("&#x27;"),
            _ => result.push(c),
        }
    }
    result
}

/// Escape a value for use inside an HTML attribute.
pub fn escape_attr(s: &str) -> String {
    s.replace('"', "&quot;")
        .replace('\'', "&#x27;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

// ─── Value mappings ──────────────────────────────────────────────────────────
// These translate user-facing enum values (from plugin.json schemas) into
// concrete CSS values. Plugins set them as CSS custom properties on the element
// so that theme CSS only needs a single `var(--prop, fallback)` rule.

/// Map a named font-size token to a CSS value (body-text scale).
pub fn size_to_css(size: &str) -> &str {
    match size {
        "xs"  => "0.75rem",
        "sm"  => "0.875rem",
        "md"  => "1rem",
        "lg"  => "1.25rem",
        "xl"  => "1.5rem",
        "2xl" => "2rem",
        "3xl" => "2.5rem",
        "4xl" => "3rem",
        "5xl" => "4rem",
        _ => "1rem",
    }
}

/// Map a named font-size token to a CSS value (heading scale).
/// Uses larger values than `size_to_css` because headings are typically
/// 1.5×–4× the size of body text.
pub fn heading_size_to_css(size: &str) -> &str {
    match size {
        "xs"  => "1rem",
        "sm"  => "1.25rem",
        "md"  => "1.5rem",
        "lg"  => "2rem",
        "xl"  => "2.5rem",
        "2xl" => "3rem",
        "3xl" => "3.75rem",
        "4xl" => "4.5rem",
        "5xl" => "6rem",
        _ => size, // allow custom CSS values
    }
}

/// Map a named font-weight token to a CSS numeric value.
pub fn weight_to_css(weight: &str) -> &str {
    match weight {
        "light"     => "300",
        "normal"    => "400",
        "medium"    => "500",
        "semibold"  => "600",
        "bold"      => "700",
        "extrabold" => "800",
        _ => "700",
    }
}

/// Map a named letter-spacing token to a CSS value.
pub fn tracking_to_css(tracking: &str) -> &str {
    match tracking {
        "tighter" => "-0.05em",
        "tight"   => "-0.025em",
        "normal"  => "0",
        "wide"    => "0.025em",
        "wider"   => "0.05em",
        "widest"  => "0.1em",
        _ => "0",
    }
}

/// Map a named line-height token to a CSS value.
pub fn leading_to_css(leading: &str) -> &str {
    match leading {
        "tight"   => "1.1",
        "snug"    => "1.25",
        "normal"  => "1.4",
        "relaxed" => "1.6",
        "loose"   => "2",
        _ => "1.4",
    }
}

/// Map a named spacing token to a CSS value using theme variables.
/// Falls through unknown values as-is (allows custom CSS like "2rem", "20px").
pub fn spacing_to_css(spacing: &str) -> String {
    match spacing {
        "none" => "0".to_string(),
        "xs" => "var(--theme-spacing-xs, 0.25rem)".to_string(),
        "sm" => "var(--theme-spacing-sm, 0.5rem)".to_string(),
        "md" => "var(--theme-spacing-md, 1rem)".to_string(),
        "lg" => "var(--theme-spacing-lg, 1.5rem)".to_string(),
        "xl" => "var(--theme-spacing-xl, 2.5rem)".to_string(),
        "2xl" => "var(--theme-spacing-2xl, 4rem)".to_string(),
        "3xl" => "var(--theme-spacing-3xl, 6rem)".to_string(),
        other => other.to_string(),
    }
}

// ─── Style builder ───────────────────────────────────────────────────────────
// Accumulates CSS custom properties + inline styles into a `style=""` attribute.

/// A lightweight builder for CSS custom properties and inline styles.
///
/// # Example
/// ```
/// use cms_plugin_utils::StyleBuilder;
///
/// let color = "#333";
/// let max_width = "600px";
/// let style = StyleBuilder::new()
///     .var("--h-size", "2rem")
///     .var_if(!color.is_empty(), "--h-color", color)
///     .prop_if(!max_width.is_empty(), "max-width", max_width)
///     .build();
/// // → style="--h-size: 2rem; --h-color: #333; max-width: 600px"
/// ```
pub struct StyleBuilder {
    parts: Vec<String>,
}

impl StyleBuilder {
    pub fn new() -> Self {
        Self { parts: Vec::new() }
    }

    /// Add a CSS custom property unconditionally.
    pub fn var(mut self, name: &str, value: &str) -> Self {
        self.parts.push(format!("{}: {}", name, escape_attr(value)));
        self
    }

    /// Add a CSS custom property only if the condition is true.
    pub fn var_if(mut self, condition: bool, name: &str, value: &str) -> Self {
        if condition {
            self.parts.push(format!("{}: {}", name, escape_attr(value)));
        }
        self
    }

    /// Add a regular CSS property unconditionally.
    pub fn prop(mut self, name: &str, value: &str) -> Self {
        self.parts.push(format!("{}: {}", name, escape_attr(value)));
        self
    }

    /// Add a regular CSS property only if the condition is true.
    pub fn prop_if(mut self, condition: bool, name: &str, value: &str) -> Self {
        if condition {
            self.parts.push(format!("{}: {}", name, escape_attr(value)));
        }
        self
    }

    /// Add a raw style string (already formatted as "property: value").
    pub fn raw(mut self, style: &str) -> Self {
        self.parts.push(style.to_string());
        self
    }

    /// Add a raw style string only if the condition is true.
    pub fn raw_if(mut self, condition: bool, style: &str) -> Self {
        if condition {
            self.parts.push(style.to_string());
        }
        self
    }

    /// Returns true if no styles have been added.
    pub fn is_empty(&self) -> bool {
        self.parts.is_empty()
    }

    /// Build the final `style="..."` attribute string.
    /// Returns an empty string if no styles were added.
    pub fn build_attr(&self) -> String {
        if self.parts.is_empty() {
            String::new()
        } else {
            format!(r#" style="{}""#, self.parts.join("; "))
        }
    }

    /// Build just the CSS value string (without `style=""`).
    pub fn build(&self) -> String {
        self.parts.join("; ")
    }
}

impl Default for StyleBuilder {
    fn default() -> Self {
        Self::new()
    }
}

// ─── Class builder ───────────────────────────────────────────────────────────

/// A lightweight builder for CSS class lists.
///
/// # Example
/// ```
/// use cms_plugin_utils::ClassBuilder;
///
/// let is_italic = true;
/// let custom_class = "campaign-heading";
/// let classes = ClassBuilder::new("heading")
///     .add("heading--h2")
///     .add_if(is_italic, "heading--italic")
///     .add_if(!custom_class.is_empty(), custom_class)
///     .build();
/// // → "heading heading--h2 heading--italic campaign-heading"
/// ```
pub struct ClassBuilder {
    classes: Vec<String>,
}

impl ClassBuilder {
    /// Create a new class builder with a base class.
    pub fn new(base: &str) -> Self {
        Self {
            classes: vec![base.to_string()],
        }
    }

    /// Add a class unconditionally.
    pub fn add(mut self, class: &str) -> Self {
        self.classes.push(class.to_string());
        self
    }

    /// Add a class only if the condition is true.
    pub fn add_if(mut self, condition: bool, class: &str) -> Self {
        if condition {
            self.classes.push(class.to_string());
        }
        self
    }

    /// Build the final class string.
    pub fn build(&self) -> String {
        self.classes.join(" ")
    }
}

// ─── Scroll animation helpers ────────────────────────────────────────────────

pub struct ScopedAnimationCss {
    pub scope: String,
    pub css: String,
}

fn neutralize_style_end_tags(css: &str) -> String {
    let mut output = String::with_capacity(css.len());
    let mut remaining = css;

    loop {
        let lowercase = remaining.to_ascii_lowercase();
        let Some(index) = lowercase.find("</style") else {
            output.push_str(remaining);
            return output;
        };

        output.push_str(&remaining[..index]);
        output.push_str("<\\/style");
        remaining = &remaining[index + "</style".len()..];
    }
}

/// Scope editor-provided animation CSS to one rendered plugin instance.
///
/// Authors use `&` as the plugin root selector. A stable scope derived from
/// the plugin selector and CSS keeps two blocks with different custom
/// animations from overriding each other.
pub fn scope_scroll_animation_css(
    css: &str,
    plugin_root_selector: &str,
) -> Option<ScopedAnimationCss> {
    let css = css.trim();
    if css.is_empty() {
        return None;
    }

    let mut hash = 0xcbf29ce484222325_u64;
    for byte in plugin_root_selector
        .bytes()
        .chain(std::iter::once(0))
        .chain(css.bytes())
    {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }

    let scope = format!("{hash:016x}");
    let scoped_root = format!(
        r#"{}[data-scroll-animation="{}"]"#,
        plugin_root_selector, scope
    );
    let scoped_css = neutralize_style_end_tags(&css.replace('&', &scoped_root));

    Some(ScopedAnimationCss {
        scope,
        css: scoped_css,
    })
}

/// Attach one observer to every newly rendered scroll-animated section.
pub fn scroll_animation_script() -> &'static str {
    r#"<script>(function(){var sections=document.querySelectorAll('[data-scroll-animate]:not(.is-scroll-visible):not([data-scroll-observed])');if(typeof IntersectionObserver==='undefined'){sections.forEach(function(section){section.classList.add('is-scroll-visible');});return;}var observer=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(entry.isIntersecting){entry.target.classList.add('is-scroll-visible');observer.unobserve(entry.target);}});},{threshold:0.2,rootMargin:'0px 0px -50px 0px'});sections.forEach(function(section){section.setAttribute('data-scroll-observed','');observer.observe(section);});}());</script>"#
}

// ─── Tests ───────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_escape_html_no_special() {
        assert_eq!(escape_html("hello world"), "hello world");
    }

    #[test]
    fn test_escape_html_special() {
        assert_eq!(escape_html("<b>\"hi\"</b>"), "&lt;b&gt;&quot;hi&quot;&lt;/b&gt;");
    }

    #[test]
    fn test_size_to_css() {
        assert_eq!(size_to_css("xl"), "1.5rem");
        assert_eq!(size_to_css("unknown"), "1rem");
    }

    #[test]
    fn test_heading_size_to_css() {
        assert_eq!(heading_size_to_css("xl"), "2.5rem");
        assert_eq!(heading_size_to_css("3xl"), "3.75rem");
        assert_eq!(heading_size_to_css("5xl"), "6rem");
        assert_eq!(heading_size_to_css("10px"), "10px"); // custom passthrough
    }

    #[test]
    fn test_weight_to_css() {
        assert_eq!(weight_to_css("bold"), "700");
        assert_eq!(weight_to_css("light"), "300");
    }

    #[test]
    fn test_spacing_to_css() {
        assert_eq!(spacing_to_css("md"), "var(--theme-spacing-md, 1rem)");
        assert_eq!(spacing_to_css("none"), "0");
        assert_eq!(spacing_to_css("20px"), "20px");
    }

    #[test]
    fn test_style_builder_empty() {
        let s = StyleBuilder::new();
        assert_eq!(s.build_attr(), "");
    }

    #[test]
    fn test_style_builder() {
        let s = StyleBuilder::new()
            .var("--h-size", "2rem")
            .var_if(true, "--h-color", "#333")
            .var_if(false, "--h-bg", "red")
            .build_attr();
        assert_eq!(s, r#" style="--h-size: 2rem; --h-color: #333""#);
    }

    #[test]
    fn test_class_builder() {
        let c = ClassBuilder::new("heading")
            .add("heading--h2")
            .add_if(true, "heading--italic")
            .add_if(false, "heading--hidden")
            .build();
        assert_eq!(c, "heading heading--h2 heading--italic");
    }

    #[test]
    fn custom_scroll_animation_css_is_scoped_and_closes_style_safely() {
        let scoped = scope_scroll_animation_css(
            "& .item { opacity: 0; } &.is-scroll-visible { opacity: 1; }</StYlE>",
            ".example",
        )
        .unwrap();

        let selector = format!(r#".example[data-scroll-animation="{}"]"#, scoped.scope);
        assert!(scoped.css.contains(&format!("{selector} .item")));
        assert!(scoped.css.contains(&format!("{selector}.is-scroll-visible")));
        assert!(!scoped.css.to_ascii_lowercase().contains("</style>"));
    }
}
