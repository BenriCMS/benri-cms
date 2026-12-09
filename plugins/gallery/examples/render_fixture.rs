fn main() {
    let data = std::env::args().nth(1).unwrap_or_else(|| "{}".into());
    print!("{}", gallery::render_gallery(&data));
}
