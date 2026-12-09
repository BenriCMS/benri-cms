fn main() {
    let data = std::env::args().nth(1).unwrap_or_else(|| "{}".into());
    let context = std::env::args()
        .nth(2)
        .unwrap_or_else(|| r#"{"block_id":"tabs-fixture"}"#.into());
    print!("{}", tabs::render_tabs(&data, &context));
}
