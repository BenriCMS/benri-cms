#![allow(dead_code)]

#[path = "../src/html_tags.rs"]
mod html_tags;
#[path = "../src/iframe_accessibility.rs"]
mod iframe_accessibility;
#[path = "../src/iframe_loading.rs"]
mod iframe_loading;

fn main() {
    let path = std::env::args().nth(1).expect("HTML fixture path required");
    let html = std::fs::read_to_string(path).expect("read HTML fixture");
    print!("{}", iframe_loading::enhance_html(html));
}
