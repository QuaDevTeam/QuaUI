#[path = "support/parity.rs"]
mod example;
fn main() {
    println!("{}", serde_json::to_string(&example::surface()).unwrap());
}
