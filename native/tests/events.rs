//! Keyboard, pointer and scroll bindings, checked against the TSX fixture.
use quaui::prelude::*;

fn editor() -> Element {
    column()
        .id("editor")
        .size(200, 160)
        .on_key_down("shortcut")
        .child(
            div()
                .id("canvas")
                .h(60)
                .on_pointer_down(action("stroke").param("layer", 2))
                .on_pointer_move("hover-ink")
                .on_pointer_up("lift")
                .on_pointer_enter("show-cursor")
                .on_pointer_leave("hide-cursor"),
        )
        .child(
            scroll()
                .id("log")
                .h(60)
                .on_scroll("log-scrolled")
                .child(text("Saved")),
        )
        .child(
            button("Locked")
                .id("locked")
                .disabled(true)
                .on_pointer_down("ignored"),
        )
}

#[test]
fn rust_and_tsx_bind_the_same_events() {
    let expected: Surface =
        serde_json::from_str(include_str!("../../test/fixtures/events.json")).unwrap();
    let rust = editor().compile().unwrap();
    assert_eq!(
        serde_json::to_value(&rust).unwrap(),
        serde_json::to_value(&expected).unwrap()
    );
    let root = rust.root.unwrap();
    assert!(root.events.key_down.is_some());
    assert!(root.children[0].events.wants_pointer());
    // A disabled control sends no input intents.
    assert!(root.children[2].events.is_empty());
}

#[test]
fn bind_callbacks_and_read_event_data() {
    let mut keys = Vec::new();
    let mut points = Vec::new();
    let mut actions = Actions::new();
    let root = column()
        .id("editor")
        .on_with(&mut actions, Event::KeyDown, |intent| {
            keys.push((intent.key().unwrap().to_string(), intent.modifiers().ctrl))
        })
        .child(
            div()
                .h(10)
                .on_with(&mut actions, Event::PointerDown, |intent| {
                    points.push(intent.pointer().unwrap())
                }),
        )
        .compile()
        .unwrap()
        .root
        .unwrap();
    let key = root.events.key_down.clone().unwrap();
    assert_eq!(key.action.as_deref(), Some("editor:keyDown"));
    let ctrl = KeyModifiers {
        ctrl: true,
        ..KeyModifiers::default()
    };
    // A host reports the event with its data.
    assert!(actions.dispatch(&key.with_key("s", "KeyS", ctrl, false)));
    let press = root.children[0].events.pointer_down.clone().unwrap();
    assert_eq!(press.action.as_deref(), Some("action:1:pointerDown"));
    assert!(actions.dispatch(&press.with_pointer(12.5, 4.0, 0)));
    let scrolled = action("log").with_scroll(0.0, 120.0);
    assert_eq!(scrolled.scroll_offset(), Some((0.0, 120.0)));
    drop(actions);
    assert_eq!(keys, [("s".to_string(), true)]);
    assert_eq!(points, [(12.5, 4.0)]);
}
