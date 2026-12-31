//! Keyboard, pointer, scroll and focus bindings and accessibility state, checked against the TSX fixture.
use quaui::prelude::*;

fn editor() -> Element {
    let glass = |element: Element, x: i32| element.at(x, 0).size(24, 20).pointer_events_none();
    column()
        .id("editor")
        .size(200, 320)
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
                .on_mount("setup")
                .on_update("changed")
                .on_unmount("cleanup")
                .on_pointer_down("ignored")
                .on_focus("ignored"),
        )
        .child(
            text_field("Plan")
                .id("title")
                .auto_focus(true)
                .on_focus(action("edit").param("field", "title"))
                .on_blur("check"),
        )
        .child(
            div()
                .id("card")
                .h(20)
                .cursor_grab()
                .active(|s| s.cursor(Cursor::Grabbing))
                .drag(Drag::new().axis_y().data("card-1"))
                .on_wheel("zoom")
                .on_context_menu("open-menu")
                .on_double_click("rename")
                .on_drag_start("lift-card")
                .on_drag("carry")
                .on_drag_end(action("put-down").param("list", 1))
                .on_drag_enter("over")
                .on_drag_leave("out")
                .on_drop("receive"),
        )
        .child(
            div()
                .id("split")
                .h(8)
                .cursor_row_resize()
                .drag(Drag::new().axis_y().size(120).limits(80..))
                .on_drag("resize"),
        )
        .child(
            scroll()
                .id("rows")
                .h(10)
                .scroll_py(4)
                .scroll_px(6)
                .scroll_pt(24)
                .drag(Drag::new().size(10).limits(..=40)),
        )
        .child(
            div()
                .id("stuck")
                .drag(Drag::new().data("x"))
                .on_drag("ignored")
                .disabled(true),
        )
        .child(
            panel()
                .id("menu")
                .modal(true)
                .role("menu")
                .expanded(true)
                .selected(false)
                .child(text("Menu").id("heading").role("heading").level(3)),
        )
        .child(
            file_picker("Attach")
                .id("attach")
                .accept(".txt, image/*")
                .multiple(true)
                .on_change(action("attach").param("form", 2))
                .on_cancel("cancel-files")
                .size(120, 28)
                .focus_visible(|s| s.text_color(rgb(0x225588))),
        )
        .child(
            file_picker(panel().size(16, 16))
                .label("Browse")
                .disabled(true)
                .size(28, 28),
        )
        .child(file_picker("Choose a file").on_change("one"))
        .child(
            embed()
                .id("meter")
                .at(180, 0)
                .size(14, 14)
                .embed_type("meter")
                .embed_prop("onPeak", "red")
                .on_mount("attach-meter")
                .on_update("sample")
                .on_unmount("detach-meter")
                .on_pointer_down("start")
                .on_key_down("adjust")
                .on_focus("focus-meter")
                .on_blur("leave-meter")
                .on_wheel("zoom-meter")
                .drag(Drag::new().axis_x().data("level"))
                .on_drag("move-meter"),
        )
        .child(glass(
            panel()
                .id("glass-panel")
                .child(button("").id("inside").size(10, 10).on_click("inside")),
            0,
        ))
        .child(glass(
            button("")
                .id("glass-button")
                .on_click("ignored")
                .on_pointer_down("ignored")
                .on_mount("mounted"),
            30,
        ))
        .child(glass(scroll().id("glass-scroll").on_scroll("ignored"), 60))
        .child(glass(label("T").id("glass-label").for_id("title"), 90))
        .child(glass(
            text_field("A").id("glass-field").on_change("edit"),
            120,
        ))
}

#[test]
fn pointer_events_none_passes_through_intrinsic_targets_but_keeps_children() {
    let surface = editor().compile().unwrap();
    let target = |x| {
        surface
            .pointer_target(x, 1., |_| false)
            .unwrap()
            .id
            .as_str()
    };
    assert_eq!(target(1.), "inside");
    for x in [15., 31., 61., 91., 121.] {
        let node = surface.node_at(x, 1.).unwrap();
        assert!(
            node.pointer_events_none && !node.takes_pointer(),
            "{}",
            node.id
        );
        assert_eq!(target(x), "canvas");
    }
    assert!(surface.scroll_at(61., 1.).is_none());
    let button = surface.node("glass-button").unwrap();
    assert!(button.intent.is_none() && button.events.is_empty());
    assert!(button.lifecycle.is_some());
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
    let stuck = &root.children[7];
    assert!(stuck.id == "stuck" && stuck.drag.is_none() && stuck.events.is_empty());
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
    let press = press.with_pointer(12.5, 4.0, 0).with_stage_point(30.0, 8.0);
    assert_eq!(
        (press.stage_point(), press.button()),
        (Some((30.0, 8.0)), Some(0))
    );
    assert!(actions.dispatch(&press));
    let scrolled = action("log").with_scroll(0.0, 120.0);
    assert_eq!(scrolled.scroll_offset(), Some((0.0, 120.0)));
    drop(actions);
    assert_eq!(keys, [("s".to_string(), true)]);
    assert_eq!(points, [(12.5, 4.0)]);
}

#[test]
fn lifecycle_follows_committed_trees_and_tears_down_children_first() {
    fn view(child: Element) -> Surface {
        column()
            .id("root")
            .on_mount("root")
            .on_update("root")
            .on_unmount("root")
            .child(child)
            .compile()
            .unwrap()
    }
    fn hooks(node: Element) -> Element {
        node.id("item")
            .on_mount("item")
            .on_update("item")
            .on_unmount(action("item").param("old", true))
    }
    fn phases(next: &Surface, old: &Surface) -> Vec<(String, String)> {
        next.lifecycle_intents(old)
            .into_iter()
            .map(|intent| {
                (
                    intent.metadata["nodeId"].as_str().unwrap().to_owned(),
                    intent.metadata["phase"].as_str().unwrap().to_owned(),
                )
            })
            .collect()
    }
    let empty = Surface::default();
    let first = view(hooks(text("One")));
    let edited = view(hooks(text("Two")));
    let replaced = view(hooks(button("Two")));
    let expected = |pairs: &[(&str, &str)]| {
        pairs
            .iter()
            .map(|(a, b)| (a.to_string(), b.to_string()))
            .collect::<Vec<_>>()
    };
    assert_eq!(
        phases(&first, &empty),
        expected(&[("root", "mount"), ("item", "mount")])
    );
    assert!(phases(&first.clone(), &first).is_empty());
    assert_eq!(
        phases(&edited, &first),
        expected(&[("root", "update"), ("item", "update")])
    );
    assert_eq!(
        phases(&replaced, &edited),
        expected(&[("item", "unmount"), ("root", "update"), ("item", "mount")])
    );
    assert_eq!(
        phases(&empty, &replaced),
        expected(&[("item", "unmount"), ("root", "unmount")])
    );
    assert_eq!(empty.lifecycle_intents(&replaced)[0].metadata["old"], true);
}

#[test]
fn button_decoration_does_not_intercept_the_file_picker() {
    let surface = file_picker("")
        .id("browse")
        .size(120, 40)
        .label("Browse")
        .child(div().child(panel().size(120, 40)))
        .compile()
        .unwrap();
    assert_eq!(
        surface.pointer_target(10., 10., |_| false).unwrap().id,
        "browse"
    );
}
