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
    assert_eq!(
        add_block_anchor("<!--<i><b>--><section>T</section>", "saved"),
        "<!--<i><b>--><section id=\"saved\">T</section>"
    );
    assert!(add_block_anchor("<div>Text</div>", "a\"b").contains("id=\"a&quot;b\""));
}
