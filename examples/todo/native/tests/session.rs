//! Replays the session recorded by the TSX app and checks that the Rust app
//! resolves the same surface for every snapshot. Regenerate the fixture with
//! `pnpm --dir examples/todo/web fixture` after an intentional view change.
use quaui::{action, Surface, UiIntentProjection as Intent};
use quaui_todo::{Todos, HEIGHT, WIDTH};
use serde_json::Value;

/// The first path where two serialized surfaces differ, for a readable failure.
fn first_difference(path: String, rust: &Value, tsx: &Value) -> Option<String> {
    match (rust, tsx) {
        (Value::Object(a), Value::Object(b)) => a.keys().chain(b.keys()).find_map(|key| {
            let (x, y) = (a.get(key), b.get(key));
            let child = format!("{path}.{key}");
            match (x, y) {
                (Some(x), Some(y)) => first_difference(child, x, y),
                _ => Some(format!("{child}: rust {x:?}, tsx {y:?}")),
            }
        }),
        (Value::Array(a), Value::Array(b)) if a.len() == b.len() => a
            .iter()
            .zip(b)
            .enumerate()
            .find_map(|(i, (x, y))| first_difference(format!("{path}[{i}]"), x, y)),
        _ if rust == tsx => None,
        _ => Some(format!("{path}: rust {rust}, tsx {tsx}")),
    }
}

#[test]
fn rust_and_tsx_render_the_same_session() {
    let fixture: Value = serde_json::from_str(include_str!("../../fixtures/session.json")).unwrap();
    let mut todos = Todos::new();
    let (mut width, mut height) = (WIDTH, HEIGHT);
    let mut checked = 0;
    for (index, step) in fixture["steps"].as_array().unwrap().iter().enumerate() {
        if let Some(intent) = step.get("intent") {
            let intent: Intent = serde_json::from_value(intent.clone()).unwrap();
            assert!(todos.update(&intent), "step {index}: unknown action");
        }
        if let Some(stage) = step.get("stage") {
            width = stage["width"].as_f64().unwrap() as f32;
            height = stage["height"].as_f64().unwrap() as f32;
        }
        let Some(expected) = step.get("surface") else {
            continue;
        };
        // Both sides go through the typed contract, so omitted defaults compare equal.
        let tsx: Surface = serde_json::from_value(expected.clone()).unwrap();
        let rust = todos.surface(width, height);
        if rust != tsx {
            let [rust, tsx] = [&rust, &tsx].map(|s| serde_json::to_value(s).unwrap());
            panic!(
                "step {index} differs at {}",
                first_difference("surface".into(), &rust, &tsx).unwrap_or_default()
            );
        }
        checked += 1;
    }
    assert_eq!(checked, 13, "every recorded snapshot is compared");
}

#[test]
fn updates_trim_titles_keep_ids_unique_and_ignore_blank_or_unknown_input() {
    // Mirrors the model test in examples/todo/web/test/todo.test.ts.
    let mut todos = Todos::new();
    for intent in [
        action("draft").param("value", " Tea "),
        action("add"),
        action("add").param("value", "  "),
        action("add").param("value", "Cake"),
        action("remove").param("id", 1),
        action("add").param("value", "Jam"),
        action("filter").param("filter", "later"),
    ] {
        assert!(todos.update(&intent));
    }
    assert!(!todos.update(&action("unknown")));
    let titles: Vec<_> = todos
        .items
        .iter()
        .map(|todo| (todo.id, todo.title.as_str(), todo.done))
        .collect();
    assert_eq!(titles, [(2, "Cake", false), (3, "Jam", false)]);
    assert_eq!(
        (todos.draft.as_str(), todos.filter),
        ("", Default::default())
    );
}
