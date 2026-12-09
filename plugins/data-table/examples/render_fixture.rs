fn main() {
    let data = std::env::args().nth(1).unwrap_or_else(|| "{}".into());
    let context = std::env::args().nth(2).unwrap_or_else(|| "{}".into());
    let html = data_table::render_comparison_with_context(&data, &context);
    print!("{}", html);
}
