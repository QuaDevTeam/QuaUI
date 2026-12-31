//! The same sticky boxes and tables as test/fixtures/sticky.tsx. Both authors
//! must resolve identical surfaces, and both query APIs must agree on where
//! everything is at each scroll offset.
use quaui::prelude::*;
use quaui::renderer::{Ink, NativePaintHost, PaintNode, PreparedSurface};
use quaui::{
    UiSurfaceGradientKindProjection as GradientKind, UiSurfaceGradientProjection as Gradient,
    UiSurfaceGradientStopProjection as Stop, UiSurfaceNodeRect as Rect,
    UiSurfaceRadialGradientShapeProjection as Shape,
};
use serde_json::{json, Value};

/// JSON with floats, rounded because Taffy lays out in `f32`.
fn n(value: Value) -> Value {
    match value {
        Value::Number(x) => json!((x.as_f64().unwrap() * 1e3).round() / 1e3),
        Value::Array(items) => Value::Array(items.into_iter().map(n).collect()),
        Value::Object(map) => Value::Object(map.into_iter().map(|(k, v)| (k, n(v))).collect()),
        other => other,
    }
}

fn b(id: &str, height: i32) -> Element {
    div().id(id).h(height)
}

fn sized(id: &str, width: i32, height: i32) -> Element {
    div().id(id).size(width, height)
}

fn cell(id: &str, content: Element) -> Element {
    table_cell(content).id(id)
}

fn red_to_blue() -> Gradient {
    let stop = |color: &str, position| Stop {
        color: color.into(),
        position,
    };
    Gradient {
        kind: GradientKind::Radial,
        angle_degrees: None,
        center_x: Some(0.5),
        center_y: Some(0.5),
        radius: None,
        shape: Some(Shape::Circle),
        stops: vec![stop("#ff0000", 0.0), stop("#0000ff", 1.0)],
    }
}

fn trees() -> Vec<(&'static str, Element)> {
    vec![
        (
            "sections",
            scroll()
                .id("scroll")
                .size(200, 100)
                .p(10)
                .children(["a", "b", "c"].map(|name| {
                    div()
                        .id(name)
                        .p(5)
                        .mb(6)
                        .child(b(&format!("{name}-head"), 20).sticky().top(0).mb(4))
                        .child(b(&format!("{name}-body"), 70))
                })),
        ),
        (
            "edges",
            scroll()
                .id("scroll")
                .size(200, 100)
                .p(8)
                .child(b("before", 60))
                .child(
                    sized("both", 80, 30)
                        .sticky()
                        .top(relative(0.1))
                        .bottom(12)
                        .mt(7)
                        .mb(3),
                )
                .child(b("after", 200))
                .child(b("foot", 24).sticky().bottom(0)),
        ),
        (
            "tall",
            scroll()
                .id("scroll")
                .size(100, 60)
                .child(b("before", 20))
                .child(sized("tall", 40, 80).sticky().top(5).bottom(5))
                .child(b("after", 150)),
        ),
        (
            "corner",
            scroll().id("scroll").size(120, 90).p(6).child(
                sized("wide", 400, 300)
                    .p(10)
                    .child(sized("start", 30, 20).sticky().left(4).top(2))
                    .child(sized("end", 30, 20).sticky().right(6).ml(340))
                    .child(sized("none", 30, 20).sticky()),
            ),
        ),
        (
            "grid",
            scroll().id("scroll").size(160, 80).child(
                grid()
                    .id("grid")
                    .grid_cols(2)
                    .gap(4)
                    .p(3)
                    .items_start()
                    .child(b("side", 20).sticky().top(1))
                    .child(b("one", 90))
                    .child(b("two", 90))
                    .child(b("three", 90)),
            ),
        ),
        (
            "nested",
            scroll()
                .id("scroll")
                .size(160, 120)
                .child(
                    b("outer", 80)
                        .sticky()
                        .top(10)
                        .z_index(0)
                        .child(b("gap", 15))
                        .child(b("inner", 20).sticky().top(30)),
                )
                .child(
                    div().id("panel").sticky().top(0).child(
                        scroll()
                            .id("list")
                            .size(90, 40)
                            .child(b("list-head", 10).sticky().top(0))
                            .child(b("list-body", 100)),
                    ),
                )
                .child(b("after", 300)),
        ),
        (
            "captured",
            scroll().id("scroll").size(100, 60).child(
                div()
                    .id("clip")
                    .overflow_hidden()
                    .child(b("head", 10).sticky().top(0))
                    .child(b("body", 200)),
            ),
        ),
        (
            "moved",
            scroll()
                .id("scroll")
                .size(120, 80)
                .child(sized("head", 60, 20).sticky().top(6).translate(5, 8))
                .child(
                    sized("foot", 60, 20)
                        .sticky()
                        .bottom(4)
                        .scale(1.5)
                        .origin(0, 0),
                )
                .child(b("body", 200)),
        ),
        (
            "stacking",
            sized("page", 160, 100)
                .child(
                    scroll()
                        .id("scroll")
                        .size(160, 100)
                        .child(b("head", 20).sticky().top(0))
                        .child(b("row", 90))
                        .child(b("low", 20).sticky().top(0).z_index(0))
                        .child(b("lifted", 90).relative().z_index(2))
                        .child(b("last", 90)),
                )
                .child(sized("dialog", 60, 60).absolute().left(10).top(10)),
        ),
        (
            "table",
            scroll().id("scroll").size(200, 100).p(4).child(
                table()
                    .id("table")
                    .label("Files")
                    .row_count(40)
                    .grid_template_cols([px(60.0).into(), minmax(80, fr(1)), auto().into()])
                    .gap_x(6)
                    .gap_y(2)
                    .child(
                        table_row()
                            .id("head")
                            .header()
                            .sticky()
                            .top(0)
                            .h(24)
                            .child(
                                cell("h1", sized("h1-box", 20, 10))
                                    .sort(Sort::Ascending)
                                    .on_click("sort")
                                    .sticky()
                                    .left(0),
                            )
                            .child(cell("h2", sized("h2-box", 20, 10)))
                            .child(cell("h3", sized("h3-box", 90, 10))),
                    )
                    .children((1..=5).map(|row| {
                        table_row()
                            .id(format!("r{row}"))
                            .row_index(row as u32 + 1)
                            .on_click(format!("open-{row}"))
                            .child(
                                cell(
                                    &format!("r{row}c1"),
                                    sized(&format!("r{row}-box"), 30, 20 + row * 3),
                                )
                                .sticky()
                                .left(0),
                            )
                            .child(table_cell("").id(format!("r{row}c2")).self_end().h(10))
                            .child(
                                cell(&format!("r{row}c3"), sized(&format!("r{row}-end"), 70, 8))
                                    .p(3),
                            )
                    })),
            ),
        ),
        (
            "spans",
            table()
                .id("table")
                .grid_template_cols([px(40.0).into(), fr(1)])
                .gap(4)
                .w(240)
                .p(6)
                .child(
                    table_row()
                        .id("r1")
                        .child(cell("a", sized("a-box", 10, 12)))
                        .child(cell("b", sized("b-box", 90, 12)).col_span(2)),
                )
                .child(
                    table_row()
                        .id("gone")
                        .hidden()
                        .child(cell("gone-cell", sized("gone-box", 200, 50))),
                )
                .child(
                    table_row()
                        .id("r2")
                        .child(cell("c", sized("c-box", 20, 8)).col_span(3)),
                )
                .child(table_row().id("empty").h(30))
                .child(
                    table_row()
                        .id("r3")
                        .min_h(26)
                        .p(5)
                        .bg_gradient(red_to_blue())
                        .child(cell("d", sized("d-box", 10, 12))),
                ),
        ),
        (
            "resize",
            scroll().id("scroll").size(200, 60).child(
                table()
                    .id("table")
                    .grid_template_cols([
                        px(60.0).into(),
                        fr(1),
                        auto().into(),
                        px(90.0).into(),
                        px(90.0).into(),
                    ])
                    .gap_x(4)
                    .child(
                        table_row()
                            .id("head")
                            .header()
                            .sticky()
                            .top(0)
                            .child(
                                cell("name", sized("name-box", 20, 10))
                                    .label("File name")
                                    .on_resize("resize")
                                    .resize(40..=90)
                                    .sticky()
                                    .left(3)
                                    .h(20),
                            )
                            .child(
                                cell("size", sized("size-box", 70, 26))
                                    .on_resize(action("resize").param("table", "files"))
                                    .z_index(3),
                            )
                            .child(
                                cell("kind", sized("kind-box", 30, 10))
                                    .resize(10..)
                                    .on_resize("resize")
                                    .disabled(true),
                            )
                            .child(cell("date", sized("date-box", 30, 10)).resize(10..))
                            .child(
                                cell("owner", sized("owner-box", 30, 10))
                                    .on_resize("resize")
                                    .invisible()
                                    .scale(2),
                            ),
                    )
                    .child(
                        table_row().id("gone").hidden().child(
                            cell("gone-cell", sized("gone-box", 20, 10)).on_resize("resize"),
                        ),
                    )
                    .child(
                        table_row()
                            .id("row")
                            .child(cell("wide", sized("wide-box", 20, 100)).col_span(2)),
                    ),
            ),
        ),
        (
            "textTable",
            column()
                .w(300)
                .text_size(16)
                .child(
                    table()
                        .gap(2)
                        .child(
                            table_row()
                                .header()
                                .child(table_cell("Name").on_resize("resize"))
                                .child(table_cell("Size")),
                        )
                        .child(
                            table_row()
                                .child(
                                    table_cell("a rather ")
                                        .span(span("long").text_color("#ff0000"))
                                        .span(" file name that wraps"),
                                )
                                .child(table_cell("12").p(4).text_right()),
                        )
                        .child(
                            table_row()
                                .selected(true)
                                .relative()
                                .left(3)
                                .translate(2, 4)
                                .child(table_cell(button("Open")).col_span(2))
                                .child(table_cell("extra").role("gridcell")),
                        ),
                )
                .child(
                    table()
                        .id("equal")
                        .grid_template_cols([fr(1), fr(1)])
                        .child(
                            table_row()
                                .child(table_cell("one"))
                                .child(table_cell("two"))
                                .child(table_cell("three")),
                        )
                        .child(table_row()),
                )
                .child(table()),
        ),
    ]
}

#[test]
fn only_rows_and_cells_belong_in_a_table() {
    let surface = column()
        .child(table_row().id("lost").child(table_cell("a")))
        .child(table_cell("b").id("lost"))
        .child(
            table()
                .child(div().id("lost"))
                .child(table_row().id("row").child(text("c").id("lost"))),
        )
        .compile()
        .unwrap();
    assert!(surface.node("lost").is_none());
    assert!(surface.node("row").is_some());
}

#[test]
fn oversized_tracks_keep_cells_on_the_last_column() {
    use quaui::author::taffy::style_helpers::evenly_sized_tracks;

    let template = grid().grid_cols(100).grid_rows(u16::MAX).row_track(fr(1));
    assert_eq!(
        template.layout.grid_template_columns,
        evenly_sized_tracks::<String>(100)
    );
    assert_eq!(
        template.layout.grid_template_rows,
        evenly_sized_tracks::<String>(32766)
    );

    let surface = table()
        .w(32766)
        .grid_cols(u16::MAX)
        .child(
            table_row()
                .h(20)
                .child(table_cell(""))
                .child(table_cell("").id("wide").col_span(u16::MAX))
                .child(table_cell("").id("last"))
                .child(table_cell("").id("extra")),
        )
        .compile()
        .unwrap();
    let wide = surface.node("wide").unwrap();
    assert_eq!(wide.accessibility.as_ref().unwrap().col_span, Some(32765));
    let last = surface.rect("last").unwrap();
    assert_eq!(last.x, 32765.);
    assert_eq!(surface.rect("extra").unwrap(), last);
}

#[test]
fn a_column_handle_takes_a_style() {
    let cell = table_cell("Name")
        .id("name")
        .on_resize("resize")
        .resize_handle(|handle| handle.w(12).bg("#ff0000").hover(|s| s.cursor_grab()));
    // A cell over several columns has none.
    let wide = table_cell("Size")
        .id("size")
        .on_resize("resize")
        .col_span(2);
    let surface = table()
        .w(100)
        .child(table_row().child(cell).child(wide))
        .compile()
        .unwrap();
    let handle = surface.node("name:resize").unwrap();
    assert_eq!(handle.bounds.width, 12.0);
    assert_eq!(handle.style.background_color.as_deref(), Some("#ff0000"));
    assert!(surface.node("size:resize").is_none());
}

#[test]
fn the_last_position_wins() {
    let sticky = |head: Element| {
        let surface = scroll().size(50, 50).child(head.id("head")).compile();
        surface.unwrap().node("head").unwrap().sticky.is_some()
    };
    assert!(sticky(div().top(0).sticky()));
    assert!(sticky(div().absolute().sticky().top(0)));
    assert!(!sticky(div().sticky().top(0).relative()));
    assert!(!sticky(div().sticky().at(1, 2)));
}

fn fixture() -> Value {
    serde_json::from_str(include_str!("../../test/fixtures/sticky.json")).unwrap()
}

#[test]
fn rust_authors_the_same_sticky_boxes_and_tables() {
    let fixture = fixture();
    let trees = trees();
    assert_eq!(trees.len(), fixture.as_object().unwrap().len());
    for (name, tree) in trees {
        let expected: Surface =
            serde_json::from_value(json!({ "root": fixture[name]["root"] })).unwrap();
        let actual = tree.compile().unwrap();
        assert_eq!(n(json!(actual)), n(json!(expected)), "{name}");
    }
}

#[test]
fn sticky_boxes_are_where_the_typescript_queries_put_them() {
    let fixture = fixture();
    for (name, case) in fixture.as_object().unwrap() {
        for view in case["views"].as_array().unwrap() {
            let mut surface: Surface =
                serde_json::from_value(json!({ "root": case["root"] })).unwrap();
            for (id, offset) in view["scroll"].as_object().unwrap() {
                let at = |i: usize| offset[i].as_f64().unwrap();
                assert!(surface.set_scroll_offset(id, at(0), at(1)));
            }
            for (id, rect) in view["rects"].as_object().unwrap() {
                let r = surface.client_rect(id).unwrap();
                assert_eq!(
                    n(json!([r.x, r.y, r.width, r.height])),
                    n(rect.clone()),
                    "{name} {} {id}",
                    view["scroll"]
                );
            }
            for (index, id) in view["hits"].as_array().unwrap().iter().enumerate() {
                let (x, y) = (5 + index % 13 * 20, 5 + index / 13 * 20);
                let hit = surface.node_at(x as f64, y as f64);
                assert_eq!(
                    hit.map_or("", |node| &node.id),
                    id.as_str().unwrap(),
                    "{name} {} at {x}, {y}",
                    view["scroll"]
                );
            }
        }
    }
}

/// Records where each node is painted, and the part its clips leave.
#[derive(Default)]
struct Painted(Vec<(String, [f64; 4], Ink)>);

impl NativePaintHost for Painted {
    type Clip = Ink;
    type Mark = ();
    fn clip(&self, bounds: Rect) -> Ink {
        Ink::rect(bounds)
    }
    fn paint(&mut self, entry: &PaintNode<'_, Ink>) {
        let r = entry.offset.rect(entry.painted.bounds);
        let shown = entry
            .clips
            .iter()
            .fold(Ink::rect(r), |shown, clip| shown.intersect(*clip));
        self.0
            .push((entry.node.id.clone(), [r.x, r.y, r.width, r.height], shown));
    }
}

/// Paint in full and in small windows, which must not miss anything in them.
fn check_paint(surface: Surface, name: &str) {
    let prepared = PreparedSurface::new(surface);
    let mut full = Painted::default();
    prepared.paint(&mut full);
    for (id, rect, _) in &full.0 {
        let r = prepared.surface().client_rect(id).unwrap();
        assert_eq!(
            n(json!(rect)),
            n(json!([r.x, r.y, r.width, r.height])),
            "{name} {id}"
        );
    }
    for y in (0..140).step_by(10) {
        let window = Rect {
            x: 0.0,
            y: f64::from(y),
            width: 300.0,
            height: 10.0,
        };
        let mut visible = Painted::default();
        prepared.paint_visible(window, &mut visible);
        for (id, rect, shown) in &full.0 {
            let there = visible.0.iter().find(|entry| entry.0 == *id);
            if shown.overlaps(Ink::rect(window)) {
                assert_eq!(
                    there.map(|entry| &entry.1),
                    Some(rect),
                    "{name} {id} at {y}"
                );
            }
        }
    }
}

#[test]
fn paint_moves_sticky_boxes_and_never_skips_them() {
    for (name, case) in fixture().as_object().unwrap() {
        for view in case["views"].as_array().unwrap() {
            let mut surface: Surface =
                serde_json::from_value(json!({ "root": case["root"] })).unwrap();
            for (id, offset) in view["scroll"].as_object().unwrap() {
                let at = |i: usize| offset[i].as_f64().unwrap();
                surface.set_scroll_offset(id, at(0), at(1));
            }
            check_paint(surface, &format!("{name} {}", view["scroll"]));
        }
    }
    // Wide containers also skip whole groups of children.
    let long = scroll().id("scroll").size(200, 100).child(
        table()
            .id("table")
            .grid_cols(2)
            .child(
                table_row()
                    .id("head")
                    .header()
                    .sticky()
                    .top(0)
                    .child(table_cell("Name").id("name")),
            )
            .children((0..300).map(|row| {
                table_row()
                    .id(format!("row-{row}"))
                    .h(20)
                    .child(table_cell("x").id(format!("cell-{row}")).h(20))
            })),
    );
    let mut surface = long.compile().unwrap();
    surface.set_scroll_offset("scroll", 0.0, 4000.0);
    assert_eq!(surface.client_rect("head").unwrap().y, 0.0);
    check_paint(surface.clone(), "long");
    let mut visible = Painted::default();
    let window = Rect {
        width: 200.0,
        height: 100.0,
        ..Rect::default()
    };
    PreparedSurface::new(surface).paint_visible(window, &mut visible);
    assert!(visible.0.len() < 30, "{} nodes painted", visible.0.len());
}

/// A row without paint still needs a box where hosts can press it.
#[test]
fn containers_have_a_box_when_they_are_pressed_or_stick() {
    struct Boxes(Vec<String>);
    impl NativePaintHost for Boxes {
        type Clip = ();
        type Mark = ();
        fn clip(&self, _: Rect) {}
        fn paint(&mut self, entry: &PaintNode<'_, ()>) {
            if entry.paints_box() {
                self.0.push(entry.node.id.clone());
            }
        }
    }
    let view = scroll().id("scroll").size(200, 100).child(
        table()
            .id("table")
            .child(table_row().id("head").sticky().top(0))
            .child(table_row().id("open").on_click("open"))
            .child(table_row().id("plain")),
    );
    let mut boxes = Boxes(Vec::new());
    view.compile().unwrap().paint(&mut boxes);
    boxes.0.sort();
    assert_eq!(boxes.0, ["head", "open", "scroll"]);
}
