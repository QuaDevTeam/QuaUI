//! Replays the expectations of `test/text-layout.test.ts`.
use quaui::text::{estimate, layout, EstimatedText, TextMeasure};
use quaui::{
    UiSurfaceNodeProjection as Node, UiSurfaceResolvedStyle as Paint, UiSurfaceTextRunProjection as Run,
    UiSurfaceWhiteSpaceProjection as WhiteSpace,
};
use serde_json::{json, Value};

fn style(base: &Value, own: &Value) -> Paint {
    let mut style = base.clone();
    for (key, value) in own.as_object().into_iter().flatten() {
        style[key] = value.clone();
    }
    serde_json::from_value(style).unwrap()
}

#[test]
fn lays_out_the_shared_cases() {
    let fixture: Value =
        serde_json::from_str(include_str!("../../test/fixtures/text-layout.json")).unwrap();
    for case in fixture["cases"].as_array().unwrap() {
        let name = case["name"].as_str().unwrap();
        let runs: Vec<Run> = serde_json::from_value(case["runs"].clone()).unwrap();
        let style = style(&fixture["style"], &case["style"]);
        let text = layout(&runs, &style, case["width"].as_f64(), &mut EstimatedText);
        let mut lines: Vec<Vec<Value>> = Vec::new();
        for f in &text.fragments {
            if lines.last().is_none_or(|line| line[0].as_f64() != Some(f.baseline)) {
                lines.push(vec![json!(f.baseline)]);
            }
            lines.last_mut().unwrap().push(json!([f.run as f64, f.text, f.x, f.width]));
        }
        assert_eq!(floats(json!(lines)), floats(case["lines"].clone()), "{name}");
        assert_eq!(floats(json!([text.size.width, text.size.height])), floats(case["size"].clone()), "{name}");
        assert_eq!(EstimatedText.measure_runs(&runs, &style, case["width"].as_f64()), text.size, "{name}");
    }
}

/// JSON writes `45.0` and `45` for the same number.
fn floats(value: Value) -> Value {
    match value {
        Value::Number(n) => json!(n.as_f64().unwrap()),
        Value::Array(items) => items.into_iter().map(floats).collect(),
        other => other,
    }
}

#[test]
fn takes_the_size_of_the_same_text_without_runs() {
    for text in ["Save game now", "a  b\n c", "继续 game 游戏", "one two three four five"] {
        for width in [None, Some(0.0), Some(55.0), Some(90.0)] {
            for white_space in [WhiteSpace::Normal, WhiteSpace::Pre, WhiteSpace::PreWrap, WhiteSpace::PreLine, WhiteSpace::Nowrap] {
                let style = Paint { font_size: Some(20.0), white_space: Some(white_space), ..Paint::default() };
                let split = text.char_indices().nth(4).unwrap().0;
                let runs = [Run::new(&text[..split]), Run::new(&text[split..])];
                assert_eq!(EstimatedText.measure_runs(&runs, &style, width), estimate(text, &style, width), "{text:?} {width:?} {white_space:?}");
            }
        }
    }
}

#[test]
fn places_the_runs_of_a_node_in_its_content_box() {
    let node = |kind: &str, width: f64, own: Value| -> Node {
        let mut style = json!({ "fontSize": 20, "padding": { "top": 6, "right": 10, "bottom": 6, "left": 10 } });
        for (key, value) in own.as_object().unwrap() {
            style[key] = value.clone();
        }
        serde_json::from_value(json!({
            "id": "a", "kind": kind, "visible": true, "style": style, "text": "go here",
            "bounds": { "x": 100, "y": 50, "width": width, "height": 60 },
            "runs": [{ "text": "go " }, { "text": "here" }],
        }))
        .unwrap()
    };
    let places = |node: Node| -> Vec<(f64, f64)> {
        let text = node.text_layout(&mut EstimatedText).unwrap();
        text.fragments.iter().map(|f| (f.x, f.top)).collect()
    };
    let text = node("Text", 120.0, json!({})).text_layout(&mut EstimatedText).unwrap();
    let boxes: Vec<_> = text.fragments.iter().map(|f| (f.x, f.top, f.baseline, f.height)).collect();
    assert_eq!(boxes, [(110.0, 56.0, 74.0, 24.0), (135.0, 56.0, 74.0, 24.0)]);
    let runs = [(112.0, 60.0), (140.0, 79.0), (180.0, 60.0), (140.0, 90.0)].map(|(x, y)| text.run_at(x, y));
    assert_eq!(runs, [Some(0), Some(1), None, None]);
    // A button keeps its label on one line, halfway down.
    assert_eq!(places(node("Button", 40.0, json!({}))), [(110.0, 68.0), (135.0, 68.0)]);
    assert_eq!(places(node("Button", 120.0, json!({ "textAlign": "center" }))), [(127.5, 68.0), (152.5, 68.0)]);
}
