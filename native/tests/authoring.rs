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

#[test]
fn hidden_and_display_none_match_flex_occupancy() {
    use quaui::author::{taffy::prelude::*, Element};
    use quaui::UiSurfaceNodeKind as Kind;
    let mut row = Element::new("row", Kind::Row);
    row.layout.size.width = length(100.0_f32);
    row.layout.gap.width = length(3.0_f32);
    let mut hidden = Element::new("hidden", Kind::Box);
    hidden.layout.size.width = length(20.0_f32);
    hidden.node.visible = false;
    let mut absent = Element::new("absent", Kind::Box);
    absent.layout.size.width = length(8.0_f32);
    absent.layout.display = Display::None;
    row.children = vec![absent, hidden, Element::new("shown", Kind::Box)];
    let children = row.compile(100.0, 20.0).unwrap().root.unwrap().children;
    assert!(!children[0].visible);
    assert_eq!(children[0].bounds.width, 0.0);
    assert_eq!(children[1].bounds.width, 20.0);
    assert_eq!(children[2].bounds.x, 23.0);
}
