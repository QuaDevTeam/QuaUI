//! The application-written virtual list behaves the same in Rust and TSX
//! (`bench/web/virtual-list.tsx`), and its surface answers layout queries.
use quaui::prelude::*;
use quaui::{ScrollAlign, Surface};
use quaui_bench::scenes::ROW;
use quaui_bench::virtual_list::VirtualList;

#[test]
fn rust_and_tsx_virtual_lists_produce_the_same_surfaces() {
    let tsx: Vec<Surface> =
        serde_json::from_str(include_str!("../fixtures/virtual-list.json")).unwrap();
    let mut list = VirtualList::new(1000);
    let mut rust = vec![list.surface()];
    assert!(list.update(&action("list-scrolled").with_scroll(0.0, 1234.5)));
    rust.push(list.surface());
    list.jump_to(990);
    rust.push(list.surface());
    for (step, (r, t)) in rust.iter().zip(&tsx).enumerate() {
        assert!(r == t, "step {step} differs");
    }
}

#[test]
fn only_rows_near_the_viewport_exist_and_queries_find_them() {
    let mut list = VirtualList::new(100_000);
    let first = list.surface();
    let metrics = first.scroll_metrics("list").unwrap();
    assert_eq!(metrics.viewport.height, list.viewport);
    assert_eq!(
        metrics.content_height,
        100_000.0 * f64::from(ROW),
        "the full range stays scrollable"
    );

    list.update(&action("list-scrolled").with_scroll(0.0, 50_000.0 * f64::from(ROW)));
    let surface = list.surface();
    let rows = &surface.node("rows").unwrap().children;
    assert!(rows.len() < 25, "{} rows authored", rows.len());
    // The host shows the authored offset, so the title under a point near the
    // top of the viewport belongs to row 50,000.
    let viewport = metrics.viewport;
    let hit = surface
        .node_at(viewport.x + 300.0, viewport.y + 10.0)
        .unwrap();
    assert_eq!(hit.text.as_deref(), Some("Message 50000"));
    let row = surface.client_rect("Row:50000").unwrap();
    assert_eq!(row.y, viewport.y);
    // A row that exists can be revealed by id.
    assert_eq!(
        surface.scroll_into_view("list", "Row:50003", ScrollAlign::Start),
        Some((0.0, 50_003.0 * f64::from(ROW)))
    );
}
