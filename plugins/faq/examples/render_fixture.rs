fn main() {
    let data = std::env::args().nth(1).unwrap_or_else(|| "{}".into());
    let context = std::env::args()
        .nth(2)
        .unwrap_or_else(|| r#"{"block_id":"faq-fixture"}"#.into());
    print!("{}", faq::render_faq(&data, &context));
}
