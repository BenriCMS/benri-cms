#[allow(warnings)]
mod bindings;

use bindings::Guest;
use bindings::root::component::db;

struct Component;

/// Blog posts table schema
const BLOG_POSTS_SCHEMA: &str = r#"{
    "name": "blog_posts",
    "display_name": "Blog Posts",
    "editor": {
        "singular_label": "Post",
        "plural_label": "Blog posts",
        "description": "Create and manage articles published on your website.",
        "create_label": "New post",
        "primary_field": "title",
        "summary_field": "excerpt",
        "image_field": "featured_image",
        "status_field": "status",
        "author_field": "author",
        "updated_field": "updated_at",
        "additional_fields": ["slug", "excerpt", "author", "tags", "reading_time", "seo_title", "seo_description", "canonical_url", "social_title", "social_description", "social_image", "seo_index", "seo_follow", "include_in_sitemap", "sitemap_priority", "change_frequency"],
        "additional_fields_label": "Additional details"
    },
    "columns": [
        {
            "name": "title",
            "type": "text",
            "required": true
        },
        {
            "name": "slug",
            "type": "text",
            "unique": true,
            "title": "Slug",
            "description": "Optional web address for this post. Leave it blank to create one automatically from the title."
        },
        {
            "name": "excerpt",
            "type": "text",
            "description": "Optional short summary shown in blog lists."
        },
        {
            "name": "author",
            "type": "text",
            "description": "Optional fallback author name for older posts."
        },
        {
            "name": "author_id",
            "type": "text",
            "title": "Author",
            "description": "Optional author profile used for the post byline and author section."
        },
        {
            "name": "tags",
            "type": "text",
            "description": "Optional tags separated by commas."
        },
        {
            "name": "reading_time",
            "type": "integer",
            "title": "Reading time",
            "description": "Optional reading time in minutes. Leave blank to estimate it from the post content.",
            "minimum": 1
        },
        {
            "name": "featured_image",
            "type": "text"
        },
        {
            "name": "seo_title",
            "type": "text",
            "title": "SEO title",
            "description": "Optional search title. Defaults to the post title."
        },
        {
            "name": "seo_description",
            "type": "text",
            "title": "SEO description",
            "description": "Optional search description. Defaults to the excerpt."
        },
        {
            "name": "canonical_url",
            "type": "text",
            "title": "Canonical URL",
            "description": "Optional canonical URL for this post."
        },
        {
            "name": "social_title",
            "type": "text",
            "title": "Social title",
            "description": "Optional social sharing title."
        },
        {
            "name": "social_description",
            "type": "text",
            "title": "Social description",
            "description": "Optional social sharing description."
        },
        {
            "name": "social_image",
            "type": "text",
            "title": "Social image",
            "description": "Optional social sharing image. Defaults to the featured image."
        },
        {
            "name": "seo_index",
            "type": "boolean",
            "title": "Allow indexing",
            "default": true
        },
        {
            "name": "seo_follow",
            "type": "boolean",
            "title": "Allow link following",
            "default": true
        },
        {
            "name": "include_in_sitemap",
            "type": "boolean",
            "title": "Include in sitemap",
            "default": true
        },
        {
            "name": "sitemap_priority",
            "type": "real",
            "title": "Sitemap priority",
            "minimum": 0,
            "maximum": 1
        },
        {
            "name": "change_frequency",
            "type": "text",
            "title": "Change frequency",
            "enum": ["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"]
        },
        {
            "name": "content_blocks",
            "type": "array",
            "title": "Content blocks",
            "description": "Structured post content used by the visual blog editor."
        },
        {
            "name": "content",
            "type": "text",
            "required": true
        }
    ],
    "features": ["timestamps", "drafts"]
}"#;

const BLOG_AUTHORS_SCHEMA: &str = r#"{
    "name": "blog_authors",
    "display_name": "Authors",
    "editor": {
        "singular_label": "Author",
        "plural_label": "Authors",
        "description": "Reusable author profiles for blog posts.",
        "create_label": "New author",
        "primary_field": "name",
        "summary_field": "bio",
        "image_field": "photo",
        "additional_fields": ["website", "twitter", "linkedin", "instagram", "facebook"],
        "additional_fields_label": "Links"
    },
    "columns": [
        { "name": "name", "type": "text", "required": true },
        { "name": "bio", "type": "text", "title": "Short bio", "description": "A short biography shown below authored posts." },
        { "name": "photo", "type": "text", "title": "Photo", "description": "Author portrait or avatar." },
        { "name": "website", "type": "text", "title": "Website" },
        { "name": "twitter", "type": "text", "title": "X / Twitter" },
        { "name": "linkedin", "type": "text", "title": "LinkedIn" },
        { "name": "instagram", "type": "text", "title": "Instagram" },
        { "name": "facebook", "type": "text", "title": "Facebook" }
    ],
    "features": ["timestamps"]
}"#;

const SHOWCASE_POST_CONTENT: &str = r##"
<p class="ql-align-center"><span style="font-size: 20px; color: rgb(71, 85, 105);">A friendly tour of the writing tools available in your blog editor.</span></p>
<p>Welcome to your new blog. This sample post is both a quick guide and a playground: open it in <strong>Data tables → Blog Posts</strong>, change anything you like, and see how each element behaves.</p>
<h2 id="shape-your-story">Shape your story with rich text</h2>
<p>Make text <strong>bold</strong>, <em>italic</em>, <u>underlined</u>, or <s>struck through</s>. You can also combine styles, add <a href="https://example.com" target="_blank" rel="noopener noreferrer">helpful links</a>, highlight <span style="background-color: rgb(255, 235, 59);">important ideas</span>, and use color to create <span style="color: rgb(37, 99, 235);">visual emphasis</span>.</p>
<p>For details, the editor supports subscript such as H<sub>2</sub>O, superscript such as 10<sup>2</sup>, different typefaces, and precise text sizes.</p>
<h3 id="headings-create-structure">Headings create structure</h3>
<p>Use headings to break a long article into useful sections. Heading 2 and Heading 3 entries can also become a table of contents when that option is enabled on the Post View block.</p>
<blockquote>Good formatting should help the reader understand the story, not compete with it.</blockquote>
<h2 id="organize-information">Organize information clearly</h2>
<p>Bullet lists work well for ideas that do not need a particular order:</p>
<ul>
  <li>Introduce the topic</li>
  <li>Explain why it matters</li>
  <li>Give the reader a useful takeaway</li>
</ul>
<p>Numbered lists are ideal for a process:</p>
<ol>
  <li>Write a clear first draft</li>
  <li>Add images, links, and supporting details</li>
  <li>Preview the post and publish it</li>
</ol>
<p>Checklists make progress visible:</p>
<ul>
  <li data-list="checked">Add a descriptive title</li>
  <li data-list="checked">Write a short excerpt</li>
  <li data-list="unchecked">Replace this sample with your own story</li>
</ul>
<p class="ql-indent-1">Indented text can add a supporting thought beneath the main point.</p>
<h2 id="add-media">Bring the post to life with media</h2>
<p>Insert an image directly into the article, or choose a featured image that appears above the post and in blog listings.</p>
<p class="ql-align-center"><img src="/themes/default/assets/images/blog-editor-showcase.svg" alt="A colorful editorial workspace with text, image, quote, and code cards"></p>
<p class="ql-align-center"><em>Images can be placed wherever they best support the story.</em></p>
<p>You can also embed a video:</p>
<iframe class="ql-video" frameborder="0" allowfullscreen="true" src="https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ" title="Example embedded video"></iframe>
<h2 id="share-technical-details">Share technical details</h2>
<p>Use inline code for short references such as <code>your-site.com/blog</code>, or a code block for a longer example:</p>
<div class="ql-code-block-container" spellcheck="false">
  <div class="ql-code-block">const post = {</div>
  <div class="ql-code-block">  title: "A story worth sharing",</div>
  <div class="ql-code-block">  status: "published"</div>
  <div class="ql-code-block">};</div>
</div>
<h2 id="control-the-presentation">Control the presentation</h2>
<p class="ql-align-left">Align text to the left for familiar long-form reading.</p>
<p class="ql-align-center">Center a short statement when it deserves a little breathing room.</p>
<p class="ql-align-right">Or align a caption or sign-off to the right.</p>
<p class="ql-direction-rtl ql-align-right">يدعم المحرر أيضًا اتجاه الكتابة من اليمين إلى اليسار.</p>
<h2 id="finish-the-post">Finish with the publishing details</h2>
<p>Add an excerpt for listing cards, an author name, searchable tags, and a memorable URL slug. Keep the post as a draft while you work, then switch its status to <strong>published</strong> when it is ready for readers.</p>
<p><strong>Your turn:</strong> duplicate this post for a reusable starting point, or simply edit it into your first real article.</p>
"##;

const SHOWCASE_POST_BLOCKS: &str = r##"[
  {
    "id": "showcase-intro",
    "type": "paragraph",
    "text": "A friendly tour of the blocks, templates, media tools, and post settings available in your new blog editor.",
    "align": "center",
    "style": { "fontSize": 20, "color": "#475569" }
  },
  {
    "id": "showcase-welcome",
    "type": "paragraph",
    "text": "This sample post is built from content blocks. Click any section in the canvas to edit it, then use the settings sidebar to adjust the selected block."
  },
  {
    "id": "showcase-heading-tools",
    "type": "heading",
    "level": 2,
    "text": "Shape your story with blocks",
    "style": { "bold": true }
  },
  {
    "id": "showcase-text-options",
    "type": "paragraph",
    "text": "Text blocks support alignment, size, color, highlight, bold, italic, and underline controls from the block settings panel.",
    "style": { "fontSize": 18, "backgroundColor": "#fef3c7" }
  },
  {
    "id": "showcase-quote",
    "type": "quote",
    "variant": "pull",
    "text": "Good formatting should help the reader understand the story, not compete with it.",
    "citation": "Your Editorial Team",
    "style": { "fontSize": 24, "italic": true }
  },
  {
    "id": "showcase-organize",
    "type": "heading",
    "level": 2,
    "text": "Organize information clearly"
  },
  {
    "id": "showcase-list",
    "type": "list",
    "style": "check",
    "items": [
      "Introduce the topic",
      "Explain why it matters",
      "Give the reader a useful takeaway"
    ]
  },
  {
    "id": "showcase-image",
    "type": "image",
    "url": "/themes/default/assets/images/blog-editor-showcase.svg",
    "alt": "A colorful editorial workspace with text, image, quote, and code cards",
    "caption": "Images can be placed wherever they best support the story."
  },
  {
    "id": "showcase-media-text",
    "type": "media_text",
    "imageUrl": "/themes/default/assets/images/blog-editor-showcase.svg",
    "heading": "Mix words and visuals",
    "text": "Use a media and text block when an image needs a little explanation beside it.",
    "imageSide": "left"
  },
  {
    "id": "showcase-embed-heading",
    "type": "heading",
    "level": 2,
    "text": "Use one flexible embed block"
  },
  {
    "id": "showcase-embed",
    "type": "embed",
    "provider": "youtube",
    "url": "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
    "caption": "The same Embed block can handle YouTube, Vimeo, Spotify, X, and generic URLs."
  },
  {
    "id": "showcase-code",
    "type": "code",
    "code": "const post = {\n  title: \"A story worth sharing\",\n  status: \"published\"\n};"
  },
  {
    "id": "showcase-columns",
    "type": "columns",
    "columns": [
      { "heading": "Blocks", "text": "Use blocks for individual pieces of content." },
      { "heading": "Templates", "text": "Use templates for ready-made article sections." }
    ]
  },
  {
    "id": "showcase-cta",
    "type": "cta",
    "heading": "Your turn",
    "text": "Duplicate this sample or edit it into your first real post.",
    "buttonText": "Start writing",
    "buttonUrl": "#"
  }
]"##;

impl Guest for Component {
    /// Initialize the blog_posts table
    fn on_init() -> Result<(), String> {
        db::ensure_table(BLOG_AUTHORS_SCHEMA)
            .map_err(|e| format!("Failed to ensure blog_authors table: {}", e))?;
        // Ensure blog_posts table exists with the correct schema
        match db::ensure_table(BLOG_POSTS_SCHEMA) {
            Ok(_) => {
                let showcase_blocks: serde_json::Value =
                    serde_json::from_str(SHOWCASE_POST_BLOCKS).unwrap_or_else(|_| serde_json::json!([]));
                let showcase_post = serde_json::json!({
                    "title": "Everything You Can Create with the Blog Editor",
                    "slug": "blog-editor-showcase",
                    "content_blocks": showcase_blocks,
                    "content": SHOWCASE_POST_CONTENT,
                    "excerpt": "Explore blocks, templates, media, embeds, text styling, and publishing controls in one editable sample post.",
                    "author": "Your Editorial Team",
                    "tags": "Getting Started, Editor Guide, Inspiration",
                    "reading_time": 6,
                    "featured_image": "/themes/default/assets/images/blog-editor-showcase.svg",
                    "status": "published"
                });

                let existing_showcase = db::find(
                    "blog_posts",
                    r#"{"where":{"slug":"blog-editor-showcase"},"limit":1}"#,
                )
                .ok()
                .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
                .and_then(|value| value.as_array().and_then(|items| items.first()).cloned());

                if let Some(existing) = existing_showcase {
                    if let Some(id) = existing.get("id").and_then(|value| value.as_str()) {
                        db::update("blog_posts", id, &showcase_post.to_string())
                            .map_err(|e| format!("Failed to update showcase blog post: {}", e))?;
                    }
                } else {
                    match db::insert("blog_posts", &showcase_post.to_string()) {
                        Ok(_) => {}
                        Err(e) if e.contains("UNIQUE constraint failed") && e.contains("slug") => {
                            // The sample post is already present but the lookup above did not
                            // resolve it, usually after older local DB/schema states. Treat the
                            // duplicate slug as a successful seed so blog-core can still
                            // initialize and dependent blog blocks can read the table.
                        }
                        Err(e) => return Err(format!("Failed to create showcase blog post: {}", e)),
                    }
                }
                Ok(())
            }
            Err(e) => Err(format!("Failed to ensure blog_posts table: {}", e))
        }
    }
    
    /// Return the list of tables owned by this plugin
    fn get_owned_tables() -> String {
        r#"["blog_posts","blog_authors"]"#.to_string()
    }
}

bindings::export!(Component with_types_in bindings);
