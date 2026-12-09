#[allow(warnings)]
mod bindings;

use bindings::Guest;

struct Component;

impl Guest for Component {
    fn render(_data: String, _context: String) -> String {
        String::new()
    }
}

bindings::export!(Component with_types_in bindings);
