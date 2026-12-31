//! Pointer sequences shared with `test/pointer.test.tsx`.
use quaui::focus::NodeIntent;
use quaui::pointer::{Pointer, PointerHost, PointerInput, WheelInput};
use quaui::{KeyModifiers, Surface, UiSurfaceNodeProjection as Node};
use serde_json::{json, Value};

/// JSON with every number as a rounded float.
fn n(value: &Value) -> Value {
    match value {
        Value::Number(x) => json!((x.as_f64().unwrap() * 1e6).round() / 1e6 + 0.0),
        other => other.clone(),
    }
}

fn point(value: &Value) -> (f64, f64) {
    (value[0].as_f64().unwrap(), value[1].as_f64().unwrap())
}

fn input(step: &Value, at: &Value) -> PointerInput {
    let (x, y) = point(at);
    PointerInput {
        x,
        y,
        time: step["time"].as_f64().unwrap_or(0.0),
        button: step["button"].as_u64().unwrap_or(0) as u8,
        pointer: step["pointer"].as_u64().unwrap_or(0),
        touch: step["touch"] == true,
    }
}

/// Reports a step. Returns what it sent, and what only its answer shows.
fn run(
    pointer: &mut Pointer,
    host: &(impl PointerHost + ?Sized),
    step: &Value,
) -> (Vec<NodeIntent>, Value) {
    let modifiers = KeyModifiers {
        shift: step["shift"] == true,
        ..KeyModifiers::default()
    };
    let sent = if let Some(at) = step.get("press") {
        pointer.press(host, input(step, at))
    } else if let Some(at) = step.get("move") {
        pointer.move_to(host, input(step, at))
    } else if let Some(at) = step.get("release") {
        pointer.release(host, input(step, at))
    } else if let Some(time) = step.get("tick") {
        pointer.tick(host, time.as_f64().unwrap())
    } else if step.get("cancel").is_some() {
        pointer.cancel(host)
    } else if let Some(at) = step.get("wheel") {
        let ((x, y), (delta_x, delta_y)) = (point(at), point(&step["by"]));
        let outcome = pointer.wheel(
            host,
            WheelInput {
                x,
                y,
                delta_x,
                delta_y,
                modifiers,
            },
        );
        return (outcome.intents, json!({ "scroll": outcome.scroll }));
    } else if let Some(key) = step.get("key") {
        let sent = pointer.key(host, step["on"].as_str(), key.as_str().unwrap(), modifiers);
        let used = json!({ "used": sent.is_some() });
        return (sent.unwrap_or_default(), used);
    } else {
        let (x, y) = point(&step["point"]);
        return (Vec::new(), json!({ "cursor": pointer.cursor(host, x, y) }));
    };
    (sent, json!({}))
}

#[test]
fn every_sequence_matches_typescript() {
    let fixture: Value =
        serde_json::from_str(include_str!("../../test/fixtures/pointer.json")).unwrap();
    let surface = |name: &Value| -> Surface {
        let root = fixture["surfaces"][name.as_str().unwrap()].clone();
        serde_json::from_value::<Node>(root).unwrap().into()
    };
    let mut checked = 0;
    for (name, steps) in fixture["sequences"].as_object().unwrap() {
        let mut pointer = Pointer::new();
        let mut shown: Vec<(String, Surface)> = Vec::new();
        for (index, step) in steps.as_array().unwrap().iter().enumerate() {
            let at = format!("{name}, step {}: {step}", index + 1);
            let (sent, mut actual) = if let Some(show) = step.get("show") {
                shown = match show {
                    Value::Null => Vec::new(),
                    Value::Object(names) => names
                        .iter()
                        .map(|(prefix, name)| (prefix.clone(), surface(name)))
                        .collect(),
                    name => vec![(String::new(), surface(name))],
                };
                pointer.commit_all(
                    shown
                        .iter()
                        .map(|(prefix, surface)| (prefix, surface.root.as_ref().unwrap())),
                );
                (Vec::new(), json!({}))
            } else if let [(prefix, surface)] = &shown[..] {
                assert_eq!(prefix, "");
                run(&mut pointer, surface, step)
            } else {
                let roots: Vec<_> = shown.iter().map(|(prefix, root)| (prefix, root)).collect();
                run(&mut pointer, &roots[..], step)
            };
            let empty = Vec::new();
            let expected = step
                .get("sent")
                .map_or(&empty, |sent| sent.as_array().unwrap());
            let names: Vec<_> = sent
                .iter()
                .map(|NodeIntent { id, intent }| json!([id, intent.action]))
                .collect();
            let wanted: Vec<_> = expected
                .iter()
                .map(|sent| json!([sent[0], sent[1]]))
                .collect();
            assert_eq!(names, wanted, "{at}");
            for (sent, expected) in sent.iter().zip(expected) {
                for (key, value) in expected[2].as_object().into_iter().flatten() {
                    let actual = sent.intent.metadata.get(key).unwrap_or(&Value::Null);
                    assert_eq!(n(actual), n(value), "{key} in {at}");
                    checked += 1;
                }
            }
            for (field, value) in [
                ("dragging", json!(pointer.dragging())),
                ("claimed", json!(pointer.claimed(0))),
                ("deadline", json!(pointer.deadline())),
                (
                    "captures",
                    json!([pointer.captures(5.0, 0.0), pointer.captures(0.0, 5.0)]),
                ),
            ] {
                actual[field] = value;
            }
            for (field, value) in actual.as_object().unwrap() {
                if let Some(expected) = step.get(field) {
                    assert_eq!(n(value), n(expected), "{field} after {at}");
                    checked += 1;
                }
            }
        }
    }
    assert!(checked > 200, "checked {checked}");
}
