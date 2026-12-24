//! The layout query API answers the same questions as the TypeScript one
//! (`src/compiler/shared/query.ts`). `test/query.test.tsx` writes the TSX
//! surface and its answers to `test/fixtures/query.json`.
use quaui::stacking::PaintOrder;
use quaui::{ScrollAlign, Surface};
use serde_json::{json, Value};

/// JSON with every number as a float, so `40` from TypeScript equals `40.0`.
/// Parsing the fixture can be off in the last digit.
fn n(value: Value) -> Value {
    match value {
        Value::Number(x) => json!((x.as_f64().unwrap() * 1e9).round() / 1e9),
        Value::Array(items) => Value::Array(items.into_iter().map(n).collect()),
        Value::Object(map) => Value::Object(map.into_iter().map(|(k, v)| (k, n(v))).collect()),
        other => other,
    }
}

fn align(name: &str) -> ScrollAlign {
    serde_json::from_value(json!(name)).unwrap()
}

#[test]
fn layout_queries_match_the_typescript_answers() {
    let fixture: Value =
        serde_json::from_str(include_str!("../../test/fixtures/query.json")).unwrap();
    let surface: Surface = serde_json::from_value(fixture["surface"].clone()).unwrap();
    let next: Surface = serde_json::from_value(fixture["next"].clone()).unwrap();
    let answers = &fixture["answers"];

    for (id, expected) in answers["clientRect"].as_object().unwrap() {
        assert_eq!(
            n(json!(surface.client_rect(id))),
            n(expected.clone()),
            "client_rect({id})"
        );
    }
    for (id, expected) in answers["scrollMetrics"].as_object().unwrap() {
        assert_eq!(
            n(json!(surface.scroll_metrics(id))),
            n(expected.clone()),
            "scroll_metrics({id})"
        );
    }
    for case in answers["scrollIntoView"].as_array().unwrap() {
        let [scroll, target, how] = ["scroll", "target", "how"].map(|k| case[k].as_str().unwrap());
        let offset = surface
            .scroll_into_view(scroll, target, align(how))
            .map(|(x, y)| json!({ "x": x, "y": y }));
        assert_eq!(
            n(json!(offset)),
            n(case["offset"].clone()),
            "scroll_into_view({scroll}, {target}, {how})"
        );
    }
    for case in answers["nodeAt"].as_array().unwrap() {
        let (x, y) = (case["x"].as_f64().unwrap(), case["y"].as_f64().unwrap());
        assert_eq!(
            n(json!(surface.node_at(x, y).map(|n| &n.id))),
            n(case["id"].clone()),
            "node_at({x}, {y})"
        );
    }
    for case in answers["pointerTarget"].as_array().unwrap() {
        let (x, y) = (case["x"].as_f64().unwrap(), case["y"].as_f64().unwrap());
        let target = surface.pointer_target(x, y, |id| Some(id) == case["skip"].as_str());
        assert_eq!(
            n(json!(target.map(|n| &n.id))),
            n(case["id"].clone()),
            "pointer_target({x}, {y})"
        );
    }
    for case in answers["scrollAt"].as_array().unwrap() {
        let (x, y) = (case["x"].as_f64().unwrap(), case["y"].as_f64().unwrap());
        assert_eq!(
            n(json!(surface.scroll_at(x, y).map(|n| &n.id))),
            n(case["id"].clone()),
            "scroll_at({x}, {y})"
        );
    }
    for case in answers["localPoint"].as_array().unwrap() {
        let (x, y) = (case["x"].as_f64().unwrap(), case["y"].as_f64().unwrap());
        let id = case["id"].as_str().unwrap();
        let point = surface.local_point(id, x, y);
        assert_eq!(
            n(json!(point.map(|(x, y)| json!({ "x": x, "y": y })))),
            n(case["point"].clone()),
            "local_point({id}, {x}, {y})"
        );
    }
    let order = PaintOrder::new(surface.root.as_ref().unwrap());
    for (id, expected) in answers["paintRanks"].as_object().unwrap() {
        assert_eq!(
            n(json!(order.span(id).start)),
            n(expected.clone()),
            "paint rank of {id}"
        );
    }
    assert_eq!(
        n(json!(next.layout_changes(&surface))),
        n(answers["layoutChanges"].clone())
    );
}

#[test]
fn recorded_scroll_offsets_move_client_rects() {
    let fixture: Value =
        serde_json::from_str(include_str!("../../test/fixtures/query.json")).unwrap();
    let mut surface: Surface = serde_json::from_value(fixture["surface"].clone()).unwrap();
    let before = surface.client_rect("cell-5").unwrap();
    assert!(surface.set_scroll_offset("list", 0.0, 90.0));
    assert!(
        !surface.set_scroll_offset("rows", 0.0, 1.0),
        "only scroll viewports scroll"
    );
    assert_eq!(surface.client_rect("cell-5").unwrap().y, before.y - 60.0);
    assert_eq!(
        surface.rect("cell-5").unwrap().y,
        before.y + 30.0,
        "layout boxes ignore scrolling"
    );
    assert!(next_is_empty_for_identical(&surface));
}

fn next_is_empty_for_identical(surface: &Surface) -> bool {
    surface.layout_changes(&surface.clone()).is_empty()
}
