//! Focus sequences shared with `test/focus.test.tsx`, and the Rust authoring
//! that produces the same surfaces.
use quaui::focus::{Focus, NodeIntent, Step};
use quaui::prelude::*;
use quaui::UiSurfaceNodeProjection as Node;
use serde_json::{json, Value};

fn fixture() -> Value {
    serde_json::from_str(include_str!("../../test/fixtures/focus.json")).unwrap()
}

fn run(focus: &mut Focus, step: &Value, surface: impl Fn(&str) -> Node) -> Vec<NodeIntent> {
    let id = |name: &str| step.get(name).map(|value| value.as_str());
    if let Some(show) = step.get("show") {
        return match show {
            Value::String(name) => focus.commit(&surface(name).into()),
            Value::Object(names) => {
                let roots: Vec<_> = names
                    .iter()
                    .map(|(prefix, name)| (prefix, surface(name.as_str().unwrap())))
                    .collect();
                focus.commit_all(roots.iter().map(|(prefix, root)| (*prefix, root)))
            }
            _ => focus.commit(&Surface::default()),
        };
    }
    if let Some(id) = id("focus") {
        return focus.focus(id);
    }
    if let Some(id) = id("press") {
        return focus.press(id);
    }
    if let Some(step) = id("step") {
        return focus.step(match step {
            Some("next") => Step::Next,
            _ => Step::Previous,
        });
    }
    if step.get("release").is_some() {
        return focus.release();
    }
    focus.set_keyboard(step["keyboard"].as_bool().unwrap());
    Vec::new()
}

#[test]
fn every_sequence_matches_typescript() {
    let fixture = fixture();
    let surface =
        |name: &str| -> Node { serde_json::from_value(fixture["surfaces"][name].clone()).unwrap() };
    let mut checked = 0;
    for (name, steps) in fixture["sequences"].as_object().unwrap() {
        let mut focus = Focus::new();
        for (index, step) in steps.as_array().unwrap().iter().enumerate() {
            let at = format!("{name}, step {}: {step}", index + 1);
            let sent: Vec<String> = run(&mut focus, step, surface)
                .iter()
                .map(|NodeIntent { id, intent }| {
                    let action = intent.action.as_deref().unwrap();
                    assert_eq!(id.rsplit('/').next(), Some(&action[1..]));
                    let ring = if intent.focus_visible() == Some(true) {
                        "!"
                    } else {
                        ""
                    };
                    format!("{action}{ring}")
                })
                .collect();
            assert_eq!(
                json!(sent),
                step.get("sent").cloned().unwrap_or(json!([])),
                "{at}"
            );
            let actual = json!({
                "current": focus.current(),
                "holder": focus.holder(),
                "scope": focus.scope(),
                "visible": focus.focus_visible(),
                "order": focus.order(|_| true),
                "key": focus.key_binding().map(|(id, intent)| (id, &intent.action)),
                "dismiss": focus.dismiss().map(|(id, intent)| (id, &intent.action)),
            });
            for (field, value) in actual.as_object().unwrap() {
                if let Some(expected) = step.get(field) {
                    assert_eq!(value, expected, "{field} after {at}");
                    checked += 1;
                }
            }
        }
    }
    assert!(checked > 100, "checked {checked}");
}

#[test]
fn leaves_out_stops_the_host_cannot_reach() {
    let form: Node = serde_json::from_value(fixture()["surfaces"]["form"].clone()).unwrap();
    let mut focus = Focus::new();
    focus.commit(&form.into());
    let reachable = |id: &str| id != "form" && id != "medium";
    assert_eq!(
        focus.order(reachable),
        ["save", "name", "small", "log", "card"]
    );
    assert_eq!(
        focus.focusable().collect::<Vec<_>>(),
        ["form", "save", "name", "small", "medium", "large", "log", "card"]
    );
    focus.step_through(Step::Previous, reachable);
    assert_eq!(focus.current(), Some("card"));
}

/// The TSX `Item` and `Dialog` of the fixture.
fn item(id: &str) -> Element {
    button(id)
        .id(id)
        .on_click(id)
        .on_focus(format!("+{id}").as_str())
        .on_blur(format!("-{id}").as_str())
}

#[test]
fn rust_and_tsx_author_the_same_dialog() {
    let rust = stack()
        .id("root")
        .size(400, 300)
        .child(column().id("page").child(item("open")).child(item("more")))
        .child(
            stack()
                .id("ask")
                .modal(true)
                .role("dialog")
                .on_key_down("ask-key")
                .child(backdrop().id("ask-backdrop").on_click("dismiss"))
                .child(
                    panel()
                        .id("ask-panel")
                        .size(200, 120)
                        .child(item("no").auto_focus(true))
                        .child(item("yes")),
                ),
        )
        .compile()
        .unwrap();
    let expected: Node = serde_json::from_value(fixture()["surfaces"]["dialog"].clone()).unwrap();
    assert_eq!(
        serde_json::to_value(rust.root.unwrap()).unwrap(),
        serde_json::to_value(expected).unwrap()
    );
}
