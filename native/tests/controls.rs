//! Base form tags authored in Rust must match `test/fixtures/controls.tsx`.
use quaui::paint::{indicator, Indicator};
use quaui::prelude::*;
use quaui::{
    UiSurfaceControlProjection as Control, UiSurfaceNodeProjection as Node,
    UiSurfaceNodeRect as Rect,
};

fn form() -> Surface {
    let fill = rgb(0xa34161);
    let line = rgb(0xcdbcc4);
    // Each tag is a styled box; the mark is painted in `text_color`.
    let boxed = class(move |e| {
        e.size(20, 20)
            .border_box()
            .p(3)
            .border(2)
            .border_color(line)
            .rounded(6)
            .bg(white())
            .text_color(white())
            .checked(|s| s.bg(fill).border_color(fill))
            .hover(|s| s.border_color(rgb(0x85344f)))
            .focus_visible(|s| s.border_color(rgb(0x573361)))
    });
    let dot = class(move |e| {
        e.size(20, 20)
            .border_box()
            .p(4)
            .border(2)
            .border_color(line)
            .rounded(10)
            .text_color(fill)
            .checked(|s| s.border_color(fill))
    });
    let bar = class(|e| {
        e.size(224, 8)
            .rounded(4)
            .bg(rgb(0xefe6ea))
            .text_color(rgb(0xa34161))
    });

    let line = class(|e| e.size(224, 24).text_sm());

    column()
        .id("form")
        .size(240, 420)
        .border_box()
        .p(8)
        .gap(8)
        .child(
            row()
                .id("agree-row")
                .size(224, 24)
                .gap(8)
                .items_center()
                .child(
                    checkbox(true)
                        .id("agree")
                        .on_change(action("agree").param("form", 1))
                        .class(&boxed),
                )
                .child(
                    label("I agree")
                        .id("agree-label")
                        .for_id("agree")
                        .size(120, 24)
                        .text_sm()
                        .line_height(24)
                        .text_color(rgb(0x3b2a33)),
                ),
        )
        .child(
            checkbox(false)
                .id("some")
                .indeterminate(true)
                .on_change("some")
                .class(&boxed),
        )
        .child(
            checkbox(true)
                .id("locked")
                .disabled(true)
                .on_change("locked")
                .class(&boxed),
        )
        .child(
            row()
                .id("sizes")
                .size(224, 20)
                .gap(8)
                .child(
                    radio(false)
                        .id("small")
                        .name("size")
                        .on_change(action("size").param("size", "s"))
                        .class(&dot),
                )
                .child(
                    radio(true)
                        .id("large")
                        .name("size")
                        .on_change(action("size").param("size", "l"))
                        .class(&dot),
                ),
        )
        .child(progress(3, 4).id("upload").class(&bar))
        .child(progress(0, 1).id("pending").indeterminate(true).class(&bar))
        .child(
            text_area("Line one\nLine two")
                .id("notes")
                .placeholder("Notes")
                .max_length(500)
                .on_change("notes")
                .size(224, 48)
                .border_box()
                .p(6)
                .text_sm(),
        )
        .child(
            text_field("hunter2")
                .id("secret")
                .password()
                .placeholder("Password")
                .on_change("secret")
                .on_submit("sign-in")
                .class(&line),
        )
        .child(
            text_field("1.5")
                .id("amount")
                .number()
                .min(0)
                .max(10)
                .step(0.5)
                .on_change("amount")
                .class(&line),
        )
        .child(
            text_field("QUA-1")
                .id("serial")
                .read_only(true)
                .on_change("serial")
                .on_submit("copy")
                .class(&line),
        )
        .child(
            text_field("")
                .id("email")
                .input_type(InputType::Email)
                .max_length(64)
                .class(&line),
        )
        .child(
            range(40, 0..=200)
                .id("volume")
                .step(5)
                .on_change(action("volume").param("bus", "music"))
                .on_commit("volume-save")
                .part("thumb", "volume-thumb")
                .part("progress", "volume-fill")
                .size(200, 20)
                .child(
                    div()
                        .id("volume-fill")
                        .absolute()
                        .left(0)
                        .top(8)
                        .w(relative(0.2))
                        .h(4)
                        .bg(fill),
                )
                .child(
                    div()
                        .id("volume-thumb")
                        .absolute()
                        .left(relative(0.2))
                        .top(2)
                        .size(16, 16)
                        .ml(-8)
                        .bg(rgb(0x3b2a33)),
                ),
        )
        .child(range(-0.25, -1..=1).id("balance").step(0).size(200, 20))
        .compile()
        .unwrap()
}

fn find<'a>(node: &'a Node, id: &str) -> &'a Node {
    fn search<'a>(node: &'a Node, id: &str) -> Option<&'a Node> {
        if node.id == id {
            return Some(node);
        }
        node.children.iter().find_map(|child| search(child, id))
    }
    search(node, id).unwrap_or_else(|| panic!("no node {id}"))
}

#[test]
fn rust_and_tsx_author_the_same_form_tags() {
    let tsx: Surface =
        serde_json::from_str(include_str!("../../test/fixtures/controls.json")).unwrap();
    let rust = form();
    if rust != tsx {
        let [r, t] = [&rust, &tsx].map(|s| serde_json::to_string_pretty(s).unwrap());
        let line = r.lines().zip(t.lines()).position(|(a, b)| a != b);
        panic!("Rust and TSX differ near line {line:?} of:\n{r}");
    }
}

#[test]
fn checked_paint_lies_beneath_interaction_states() {
    let surface = form();
    let root = surface.root.as_ref().unwrap();
    let agree = find(root, "agree");
    assert_eq!(agree.style.background_color.as_deref(), Some("#a34161"));
    let hover = &agree.state_styles[&quaui::UiSurfacePseudoStateProjection::Hover].style;
    assert_eq!(hover.background_color.as_deref(), Some("#a34161"));
    assert_eq!(hover.border_color.as_deref(), Some("#85344f"));
    // Unchecked boxes ignore the checked paint.
    assert_eq!(
        find(root, "some").style.background_color.as_deref(),
        Some("#ffffff")
    );
    let locked = find(root, "locked");
    assert!(locked.state_styles.is_empty());
    assert_eq!(locked.style.background_color.as_deref(), Some("#a34161"));
}

#[test]
fn marks_use_the_shared_geometry() {
    let surface = form();
    let root = surface.root.as_ref().unwrap();
    let mark = |id: &str| {
        let node = find(root, id);
        indicator(node, node.bounds, &node.style)
    };
    let close = |a: f64, b: f64| (a - b).abs() < 1e-9;
    // Mirrors the TSX expectations in `test/controls.test.tsx`.
    let Some(Indicator::Check {
        points,
        stroke_width,
    }) = mark("agree")
    else {
        panic!("agree is checked")
    };
    let expected = [(14.8, 20.2), (17.2, 22.4), (21.2, 17.8)];
    assert!(points
        .iter()
        .zip(expected)
        .all(|(p, e)| close(p.0, e.0) && close(p.1, e.1)));
    assert_eq!(stroke_width, 1.5);
    let Some(Indicator::Dash(dash)) = mark("some") else {
        panic!("some is indeterminate")
    };
    assert!(close(dash.x, 14.8) && close(dash.y, 49.25) && close(dash.width, 6.4));
    assert_eq!(mark("small"), None);
    assert_eq!(
        mark("large"),
        Some(Indicator::Dot(Rect {
            x: 42.0,
            y: 102.0,
            width: 8.0,
            height: 8.0
        }))
    );
    assert_eq!(
        mark("upload"),
        Some(Indicator::Fill {
            rect: Rect {
                x: 8.0,
                y: 124.0,
                width: 168.0,
                height: 8.0
            },
            radius: 4.0
        })
    );
    assert_eq!(mark("pending"), None);
}

#[test]
fn progress_preserves_small_values_and_treats_non_finite_values_as_indeterminate() {
    let max = 2e-10;
    let bar = |value: f64| {
        progress(value, max)
            .size(100, 10)
            .compile()
            .unwrap()
            .root
            .unwrap()
    };
    let mark = |node: &Node| indicator(node, node.bounds, &node.style);
    let Some(Indicator::Fill { rect, .. }) = mark(&bar(1e-10)) else {
        panic!("expected a progress fill")
    };
    assert_eq!(rect.width, 50.0);
    for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        let mut node = bar(value);
        assert_eq!(node.control, Some(Control::Progress { value: None, max }));
        assert_eq!(mark(&node), None);
        node.control = Some(Control::Progress {
            value: Some(value),
            max,
        });
        assert_eq!(mark(&node), None);
    }
}

#[test]
fn activation_requests_the_next_state_like_a_browser() {
    let surface = form();
    let root = surface.root.as_ref().unwrap();
    let toggle = |id: &str| find(root, id).control.as_ref().unwrap().toggle_intent();
    assert_eq!(
        toggle("agree"),
        Some(action("agree").param("form", 1).param("checked", false))
    );
    // An indeterminate checkbox toggles its underlying value, as `<input>` does.
    assert_eq!(toggle("some"), Some(action("some").param("checked", true)));
    assert_eq!(
        toggle("small"),
        Some(action("size").param("size", "s").param("checked", true))
    );
    assert_eq!(toggle("large"), None, "a checked radio stays checked");
}

#[test]
fn toggle_callbacks_receive_the_requested_state() {
    let mut seen = Vec::new();
    let mut actions = Actions::new();
    let control = checkbox(false)
        .id("remember")
        .on_toggle_with(&mut actions, |checked| seen.push(checked))
        .compile()
        .unwrap()
        .root
        .unwrap()
        .control
        .unwrap();
    let intent = control.toggle_intent().unwrap();
    assert_eq!(intent.action.as_deref(), Some("remember:change"));
    assert!(actions.dispatch(&intent));
    drop(actions);
    assert_eq!(seen, [true]);
}
