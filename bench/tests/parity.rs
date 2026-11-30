//! The benchmark scenes are authored in TSX (`bench/web/scenes.tsx`) and Rust
//! (`src/scenes.rs`). Both must compile to the same surface. Regenerate the TSX
//! side with `UPDATE_BENCH_FIXTURES=1 pnpm exec vitest run --config bench/vitest.config.ts`.
use quaui::Surface;
use quaui_bench::scenes::*;
use serde_json::Value;

/// Every path where the serialized surfaces differ, for a readable failure.
fn differences(path: String, rust: &Value, tsx: &Value, out: &mut Vec<String>) {
    match (rust, tsx) {
        (Value::Object(a), Value::Object(b)) => {
            let mut keys: Vec<_> = a.keys().chain(b.keys()).collect();
            keys.sort();
            keys.dedup();
            for key in keys {
                let child = format!("{path}.{key}");
                match (a.get(key), b.get(key)) {
                    (Some(x), Some(y)) => differences(child, x, y, out),
                    (x, y) => out.push(format!("{child}: rust {x:?}, tsx {y:?}")),
                }
            }
        }
        (Value::Array(a), Value::Array(b)) if a.len() == b.len() => {
            for (i, (x, y)) in a.iter().zip(b).enumerate() {
                differences(format!("{path}[{i}]"), x, y, out);
            }
        }
        _ if rust != tsx => out.push(format!("{path}: rust {rust}, tsx {tsx}")),
        _ => {}
    }
}

fn check(name: &str, fixture: &str, rust: Surface) {
    // Both sides pass through the typed contract, so omitted defaults compare equal.
    let tsx: Surface = serde_json::from_str(fixture).unwrap();
    if rust != tsx {
        let mut out = Vec::new();
        let [r, t] = [&rust, &tsx].map(|s| serde_json::to_value(s).unwrap());
        differences(name.into(), &r, &t, &mut out);
        panic!(
            "{name}: {} differences\n{}",
            out.len(),
            out.iter().take(40).cloned().collect::<Vec<_>>().join("\n")
        );
    }
}

#[test]
fn list_scene_matches_tsx() {
    check(
        "list-6",
        include_str!("../fixtures/list-6.json"),
        list_surface(6),
    );
}

#[test]
fn dashboard_scene_matches_tsx() {
    check(
        "dashboard-2",
        include_str!("../fixtures/dashboard-2.json"),
        dashboard_surface(2),
    );
}
