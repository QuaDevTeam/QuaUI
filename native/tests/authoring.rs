#[path = "../examples/support/parity.rs"]
mod example;

use quaui::{stacking::PaintOrder, Surface};

#[test]
fn both_authors_produce_the_same_native_render_input() {
    let tsx: Surface =
        serde_json::from_str(include_str!("../../test/fixtures/authoring.json")).unwrap();
    let rust = example::surface();
    assert_eq!(rust, tsx);
    let root = rust.root.unwrap();
    let order = PaintOrder::new(&root);
    let mut layers = ["negative", "plain", "raised", "nested", "group", "peer"];
    layers.sort_by_key(|id| order.span(id).start);
    assert_eq!(
        layers,
        ["negative", "plain", "group", "nested", "peer", "raised"]
    );
}
