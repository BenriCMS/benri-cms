// Use the production native renderer in the browser fixture.
#[path = "../src/blocks/image_block.rs"]
mod image_block;

fn main() {
    let data = std::env::args().nth(1).unwrap_or_else(|| "{}".into());
    let data = serde_json::from_str(&data).expect("valid image block JSON");
    print!("{}", image_block::render(data));
}
