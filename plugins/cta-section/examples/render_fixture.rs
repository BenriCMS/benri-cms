include!("../src/lib.rs");

fn main() {
    let data = std::env::args().nth(1).unwrap_or_else(|| "{}".into());
    print!("{}", Component::render(data, "{}".into()));
}
