//! The control rules shared with TypeScript. `test/control-rules.test.ts`
//! replays the same table.
use quaui::controls::{field_number, RangeDrag, SelectKey, SelectPopup};
use quaui::prelude::*;
use quaui::{
    UiSurfaceControlOptionProjection as ControlOption, UiSurfaceControlProjection as Control,
    UiSurfaceNodeRect as Rect,
};
use serde_json::{json, Value};

fn rules() -> Value {
    serde_json::from_str(include_str!("../../test/fixtures/control-rules.json")).unwrap()
}

#[test]
fn file_intents_keep_paths_in_the_host() {
    for case in cases(&rules(), "files") {
        let picker = file_picker("Open")
            .multiple(case[0].as_bool().unwrap())
            .on_change(action("open").param("form", 2))
            .on_cancel("dismiss");
        let paths: Vec<String> = serde_json::from_value(case[1].clone()).unwrap();
        let intent = picker.node.control.unwrap().file_intent(&paths);
        assert_eq!(json!(intent), case[2]);
    }
}

#[test]
fn external_triggers_find_hidden_pickers_only_in_the_active_scope() {
    let view = |open| {
        stack()
            .id("page")
            .size(300, 200)
            .child(file_picker("Open").id("visible"))
            .child(file_picker("").id("hidden").hidden().accept(".txt"))
            .child(file_picker("").id("invisible").invisible())
            .child(file_picker("").id("locked").hidden().disabled(true))
            .child(button("Browse").id("trigger").on_click("browse"))
            .child(text_field("").id("field"))
            .child(
                panel()
                    .id("closed")
                    .modal(true)
                    .invisible()
                    .child(file_picker("Other").id("other")),
            )
            .when(open, |page| {
                page.child(
                    dialog("modal", (300, 200), (200, 100), "close")
                        .child(file_picker("").id("inside").hidden().multiple(true))
                        .child(file_picker("Disabled").id("disabled").disabled(true)),
                )
            })
            .compile()
            .unwrap()
    };
    let mut focus = quaui::focus::Focus::new();
    let page = view(false);
    focus.commit(&page);
    assert_eq!(focus.scope(), None);
    for id in ["visible", "hidden", "invisible"] {
        assert!(page.file_picker(id, focus.scope()).is_some(), "{id}");
    }
    for id in ["locked", "trigger", "field", "missing", "other", "inside"] {
        assert!(page.file_picker(id, focus.scope()).is_none(), "{id}");
    }
    assert!(page.file_picker("hidden", Some("page")).is_none());

    let dialog = view(true);
    focus.commit(&dialog);
    assert_eq!(focus.scope(), Some("modal"));
    assert!(matches!(
        dialog.file_picker("inside", focus.scope()),
        Some(Control::File { multiple: true, .. })
    ));
    for id in ["visible", "hidden", "disabled", "other"] {
        assert!(dialog.file_picker(id, focus.scope()).is_none(), "{id}");
    }
    assert!(dialog.file_picker("inside", None).is_none());
}

fn cases(rules: &Value, name: &str) -> Vec<Value> {
    rules[name].as_array().unwrap().clone()
}

/// A control as TypeScript writes it, so the table also covers deserialization.
fn control(mut value: Value, extra: &Value) -> Control {
    let fields = value.as_object_mut().unwrap();
    for (name, extra) in extra.as_object().into_iter().flatten() {
        fields.insert(name.clone(), extra.clone());
    }
    serde_json::from_value(value).unwrap()
}

fn numeric(scale: &Value) -> Control {
    let intent = |action: &str| json!({ "event": "ui/intent", "action": action });
    control(
        json!({ "kind": "range", "selectedIndex": 0, "options": [], "parts": { "progress": "p", "thumb": "t", "value": "v" } }),
        &json!({ "scale": scale, "change": intent("move"), "commit": intent("rest") }),
    )
}

fn field(extra: &Value) -> Control {
    control(json!({ "kind": "textField", "value": "" }), extra)
}

fn options(count: u64) -> Vec<ControlOption> {
    (0..count)
        .map(|index| (index.to_string(), format!("option-{index}").as_str()).into())
        .collect()
}

fn choices(count: u64, selected: u64) -> Control {
    let element = select(selected as usize, options(count));
    let root = element.id("s").size(10, 10).compile().unwrap().root;
    root.unwrap().control.unwrap()
}

fn rect(value: &Value) -> Rect {
    let at = |index: usize| value[index].as_f64().unwrap();
    Rect {
        x: at(0),
        y: at(1),
        width: at(2),
        height: at(3),
    }
}

fn index(value: &Value) -> usize {
    value.as_u64().unwrap() as usize
}

fn edited(result: Option<(String, usize)>) -> Value {
    result.map_or(Value::Null, |(text, caret)| json!([text, caret]))
}

#[test]
fn ranges_follow_the_shared_table() {
    let rules = rules();
    for case in cases(&rules, "rangeKeys") {
        let moved = numeric(&case[0]).range_key(case[1].as_str().unwrap());
        assert_eq!(moved, case[2].as_f64(), "{case}");
    }
    for case in cases(&rules, "rangeAt") {
        let at = numeric(&case[0]).range_at(case[1].as_f64().unwrap());
        assert_eq!(at, case[2].as_f64(), "{case}");
    }
    for case in cases(&rules, "rangeFraction") {
        let value = case[0]["value"].as_f64().unwrap();
        let fraction = numeric(&case[0]).range_fraction(value);
        assert_eq!(fraction, case[1].as_f64(), "{case}");
    }
}

#[test]
fn ranges_preserve_the_step_and_the_offset_from_min() {
    let rules = rules();
    for case in cases(&rules, "rangePrecision")
        .into_iter()
        .chain(cases(&rules, "rangeExtremes"))
    {
        let control = numeric(&case["scale"]);
        let right = case["right"].as_f64().unwrap();
        assert_eq!(
            control.range_position(),
            case["position"].as_f64(),
            "{case}"
        );
        assert_eq!(control.range_at(1.0), case["end"].as_f64(), "{case}");
        assert_eq!(control.range_key("End"), case["end"].as_f64(), "{case}");
        assert_eq!(
            control.range_key("Home"),
            case["scale"]["min"].as_f64(),
            "{case}"
        );
        assert_eq!(control.range_key("ArrowRight"), Some(right), "{case}");
        assert_eq!(
            control.range_key_intents("ArrowRight").unwrap(),
            ["move", "rest"].map(|name| action(name).param("value", right)),
            "{case}"
        );
    }
}

#[test]
fn both_controls_walk_distinct_values_in_both_directions() {
    for mut limits in cases(&rules(), "walk") {
        let values = limits["values"].take();
        let values = values.as_array().unwrap();
        let mut options = limits.clone();
        options["type"] = "number".into();
        let input = field(&options);
        for (i, value) in values.iter().enumerate() {
            limits["value"] = value.clone();
            let range = numeric(&limits);
            assert_eq!(range.range_position(), value.as_f64(), "{limits}");
            for (up, key, next) in [
                (true, "ArrowUp", values.get(i + 1)),
                (false, "ArrowDown", values[..i].last()),
            ] {
                let expected = next.and_then(Value::as_f64);
                let sent = range.range_key_intents(key).unwrap();
                assert_eq!(
                    sent.len(),
                    if expected.is_some() { 2 } else { 0 },
                    "{limits} {key}"
                );
                assert!(
                    sent.iter().all(|intent| intent.number() == expected),
                    "{limits} {key}"
                );
                let next = input.step_number(&value.to_string(), up);
                assert_eq!(
                    next.as_deref().and_then(field_number),
                    expected,
                    "{limits} {key}"
                );
            }
        }
    }
}

#[test]
fn text_fields_follow_the_shared_table() {
    let rules = rules();
    for case in cases(&rules, "stepNumber") {
        let mut extra = case[0].clone();
        extra["type"] = "number".into();
        let next = field(&extra).step_number(case[1].as_str().unwrap(), case[2] == true);
        assert_eq!(next.as_deref(), case[3].as_str(), "{case}");
    }
    for case in cases(&rules, "fieldNumber") {
        let number = field_number(case[0].as_str().unwrap());
        assert_eq!(number, case[1].as_f64(), "{case}");
    }
    for case in cases(&rules, "insertText") {
        let (text, inserted) = (case[1].as_str().unwrap(), case[4].as_str().unwrap());
        let result = field(&case[0]).insert_text(text, index(&case[2]), index(&case[3]), inserted);
        assert_eq!(edited(result), case[5], "{case}");
    }
    for case in cases(&rules, "deleteText") {
        let text = case[1].as_str().unwrap();
        let result = field(&case[0]).delete_text(text, index(&case[2]), index(&case[3]));
        assert_eq!(edited(result), case[4], "{case}");
    }
    let password = field(&json!({ "type": "password" }));
    for case in cases(&rules, "password") {
        assert_eq!(
            password.field_text(case[0].as_str().unwrap()),
            case[1].as_str().unwrap()
        );
    }
}

#[test]
fn a_password_hides_its_text_but_not_its_placeholder() {
    let painted = |value: &str| {
        let field = text_field(value).password().placeholder("Secret");
        let node = field.size(80, 20).compile().unwrap().root.unwrap();
        node.painted_text()
            .map(|(text, placeholder)| (text.into_owned(), placeholder))
    };
    assert_eq!(painted("ab"), Some(("••".to_owned(), false)));
    assert_eq!(painted(""), Some(("Secret".to_owned(), true)));
}

fn sent(intents: impl IntoIterator<Item = Intent>) -> Value {
    let row = |intent: Intent| {
        let number = intent.number().unwrap();
        json!([intent.action, number as i64])
    };
    intents.into_iter().map(row).collect()
}

#[test]
fn a_drag_reports_moves_and_where_it_rests() {
    let rules = rules();
    let control = numeric(&rules["drag"]["scale"]);
    for (moves, expected) in [("moves", "sent"), ("stay", "staySent")] {
        let mut drag = RangeDrag::new(&control).unwrap();
        let mut intents = Vec::new();
        for at in rules["drag"][moves].as_array().unwrap() {
            intents.extend(drag.move_to(&control, at.as_f64().unwrap()));
        }
        intents.extend(drag.end(&control));
        assert_eq!(sent(intents), rules["drag"][expected]);
    }
    let end = control.range_key_intents("End").unwrap();
    assert_eq!(sent(end), json!([["move", 100], ["rest", 100]]));
    assert_eq!(control.range_key_intents("x"), None);
}

#[test]
fn drag_commits_on_the_current_grid_after_a_scale_change() {
    let rule = &rules()["dragLimits"];
    let from = numeric(&rule["from"]);
    let mut drag = RangeDrag::new(&from).unwrap();
    let moved = drag
        .move_to(&from, rule["fraction"].as_f64().unwrap())
        .unwrap();
    assert_eq!(moved.number(), rule["change"].as_f64());
    let commit = drag.end(&numeric(&rule["to"])).unwrap();
    assert_eq!(commit.number(), rule["commit"].as_f64());
}

#[test]
fn a_stepped_slider_moves_over_its_options() {
    let at = |selected: usize| {
        let element = slider(selected, options(3)).id("s").size(10, 10);
        element.compile().unwrap().root.unwrap().control.unwrap()
    };
    assert_eq!(
        at(1).range_key_intents("End").unwrap(),
        [action("option-2")]
    );
    assert_eq!(at(2).range_key_intents("End").unwrap(), []);
    let mut drag = RangeDrag::new(&at(1)).unwrap();
    assert_eq!(drag.move_to(&at(1), 0.0), Some(action("option-0")));
    assert_eq!(drag.move_to(&at(1), 0.1), None);
    assert_eq!(drag.end(&at(1)), None);
}

#[test]
fn a_select_popup_follows_the_shared_table() {
    let rules = rules();
    for case in cases(&rules, "select") {
        let mut popup = SelectPopup::default();
        let control = choices(
            case["options"].as_u64().unwrap(),
            case["selected"].as_u64().unwrap(),
        );
        popup.toggle("s", Some(&control));
        let place = |popup: &mut SelectPopup| {
            let (anchor, area) = (rect(&case["anchor"]), rect(&case["area"]));
            let row_height = case["rowHeight"].as_f64().unwrap();
            popup.layout(anchor, area, row_height).unwrap()
        };
        place(&mut popup);
        for key in case["keys"].as_array().unwrap() {
            popup.key(key.as_str().unwrap());
        }
        let layout = place(&mut popup);
        assert_eq!(layout.bounds, rect(&case["bounds"]), "{case}");
        let rows: Value = layout.rows.iter().map(|(index, _)| *index).collect();
        assert_eq!(rows, case["rows"], "{case}");
        if case["row0"].is_array() {
            assert_eq!(layout.rows[0].1, rect(&case["row0"]));
        }
        if let Some(highlighted) = case["highlighted"].as_u64() {
            assert_eq!(popup.highlighted(), highlighted as usize);
        }
    }
    for case in cases(&rules, "selectCommit") {
        let mut popup = SelectPopup::default();
        popup.toggle("s", Some(&choices(3, case["selected"].as_u64().unwrap())));
        for key in case["keys"].as_array().unwrap() {
            popup.key(key.as_str().unwrap());
        }
        let next = choices(
            case["options"].as_u64().unwrap(),
            case["next"].as_u64().unwrap(),
        );
        popup.commit(Some(&next));
        assert_eq!(popup.highlighted(), index(&case["highlighted"]));
        assert_eq!(
            popup.choose(popup.highlighted()),
            case["action"].as_str().map(action)
        );
    }
    for case in cases(&rules, "selectKeys") {
        let mut popup = SelectPopup::default();
        popup.toggle("s", Some(&choices(3, 1)));
        let keys = case[0].as_array().unwrap();
        let mut last = None;
        for key in keys {
            last = popup.key(key.as_str().unwrap());
        }
        let expected = if case[2] == true {
            SelectKey::Handled(case[1].as_str().map(action))
        } else {
            SelectKey::Closed
        };
        assert_eq!(last, Some(expected), "{case}");
        assert_eq!(popup.key("Enter"), None);
        assert_eq!(popup.id(), None);
    }
}

#[test]
fn a_select_popup_requires_finite_geometry() {
    let mut popup = SelectPopup::default();
    popup.toggle("s", Some(&choices(3, 1)));
    let area = rect(&json!([0, 0, 100, 100]));
    for bad in [0.0, -1.0, f64::INFINITY, f64::NAN] {
        assert_eq!(popup.layout(area, area, bad), None);
        assert_eq!(popup.layout(area, Rect { width: bad, ..area }, 20.0), None);
    }
}

#[test]
fn a_select_popup_closes_with_its_select_and_a_switch_toggles() {
    let mut popup = SelectPopup::default();
    popup.toggle("s", Some(&choices(3, 2)));
    popup.commit(Some(&choices(2, 0)));
    assert_eq!((popup.id(), popup.highlighted()), (Some("s"), 1));
    popup.commit(None);
    assert_eq!(popup.id(), None);
    popup.toggle("s", Some(&choices(3, 2)));
    popup.toggle("s", Some(&choices(3, 2)));
    assert_eq!(popup.id(), None);
    for (selected, other) in [(1, "option-0"), (0, "option-1")] {
        let element = switch(selected, [("Off", "option-0"), ("On", "option-1")]);
        let control = element
            .size(10, 10)
            .compile()
            .unwrap()
            .root
            .unwrap()
            .control;
        assert_eq!(control.unwrap().toggle_intent(), Some(action(other)));
    }
}
