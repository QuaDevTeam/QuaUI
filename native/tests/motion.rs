//! Transitions and animations must give the frames recorded by `test/motion.test.tsx`.
use quaui::motion::{interaction_state, Interaction, Motion};
use quaui::prelude::*;
use quaui::renderer::{NativePaintHost, PaintNode, PaintedBox, PreparedSurface};
use quaui::{
    UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect,
    UiSurfacePseudoStateProjection as State,
};
use serde_json::{json, Value};

fn find<'a>(node: &'a Node, id: &str) -> Option<&'a Node> {
    if node.id == id {
        return Some(node);
    }
    node.children.iter().find_map(|child| find(child, id))
}

fn close(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(a), Value::Number(b)) => {
            (a.as_f64().unwrap() - b.as_f64().unwrap()).abs() < 1e-5
        }
        (Value::Array(a), Value::Array(b)) => {
            a.len() == b.len() && a.iter().zip(b).all(|(a, b)| close(a, b))
        }
        // An omitted field equals its default.
        (Value::Object(a), Value::Object(b)) => a.keys().chain(b.keys()).all(|key| {
            let zero = json!(0);
            close(a.get(key).unwrap_or(&zero), b.get(key).unwrap_or(&zero))
        }),
        _ => a == b,
    }
}

#[test]
fn every_recorded_frame_matches_typescript() {
    let fixture: Value =
        serde_json::from_str(include_str!("../../test/fixtures/motion.json")).unwrap();
    let mut frames = 0;
    for (name, steps) in fixture["timelines"].as_object().unwrap() {
        let mut motion = Motion::new();
        let mut surface = Surface::default();
        for step in steps.as_array().unwrap() {
            if let Some(update) = step["update"].as_str() {
                surface = Surface {
                    root: serde_json::from_value(fixture["surfaces"][update].clone()).unwrap(),
                };
                motion.update(&surface, step["now"].as_f64().unwrap(), |node| {
                    Interaction {
                        hovered: step["on"][&node.id]["hovered"] == true,
                        ..Default::default()
                    }
                });
                continue;
            }
            let now = step["frame"].as_f64().unwrap();
            let node = find(surface.root.as_ref().unwrap(), "card").unwrap();
            let frame = motion.frame(node, now);
            let shown =
                json!({ "bounds": frame.bounds, "style": *frame.style, "opacity": frame.opacity });
            // Read the recorded style through the contract, which omits defaults.
            let mut expected = step["shows"].clone();
            let style: Paint = serde_json::from_value(expected["style"].take()).unwrap();
            expected["style"] = json!(style);
            assert!(
                close(&shown, &expected),
                "{name} at {now}\n rust {shown}\n   ts {expected}"
            );
            assert_eq!(
                json!(motion.running(now).collect::<Vec<_>>()),
                step["running"],
                "{name} at {now}"
            );
            assert_eq!(motion.is_active(now), step["running"] != json!([]));
            frames += 1;
        }
    }
    assert!(frames > 150, "the fixture lists its frames");
}

fn sliding() -> Surface {
    row()
        .size(400, 100)
        .child(
            panel()
                .id("card")
                .size(100, 60)
                .overflow_hidden()
                .on_click("open")
                .transition(TransitionProperty::Transform, 100, Easing::Linear)
                .hover(|s| s.translate(200, 10).bg(rgb(0x00ff00)))
                .active(|s| s.opacity(0.5))
                .child(panel().id("label").size(40, 20)),
        )
        .compile()
        .unwrap()
}

#[test]
fn state_changes_and_rest_are_reported() {
    let surface = sliding();
    let root = surface.root.as_ref();
    let on = |hovered| {
        move |_: &Node| Interaction {
            hovered,
            ..Default::default()
        }
    };
    let mut motion = Motion::new();
    assert!(!motion.update(&surface, 0.0, on(false)));
    assert!(motion.at_rest(0.0));
    assert!(motion.update_root(root, 0.0, on(true)));
    assert!(!motion.update_root(root, 10.0, on(true)));
    assert!(!motion.is_active(9999.0));
    assert!(!motion.at_rest(9999.0));
    assert!(motion.update(&surface, 9999.0, on(false)));
    assert!(!motion.at_rest(9999.0));
    assert!(motion.at_rest(99999.0));
    motion.update(&surface, 99999.0, on(true));
    assert!(motion.update_root(None, 99999.0, on(true)));
    assert!(motion.at_rest(99999.0));
}

#[test]
fn a_style_insets_the_painted_box_of_a_scaled_node() {
    let style: quaui::UiSurfaceResolvedStyle = serde_json::from_value(json!({
        "borderWidth": 2, "borderLeftWidth": 4,
        "padding": { "top": 1, "right": 2, "bottom": 3, "left": 5 },
        "scale": { "x": 2, "y": 2 },
    }))
    .unwrap();
    let painted = style.magnified(style.painted_scale());
    let rect = |x, y, width, height| Rect {
        x,
        y,
        width,
        height,
    };
    let border_box = rect(10.0, 20.0, 200.0, 100.0);
    assert_eq!(
        painted.padding_box(border_box),
        rect(18.0, 24.0, 188.0, 92.0)
    );
    assert_eq!(
        painted.content_box(border_box),
        rect(28.0, 26.0, 174.0, 84.0)
    );
}

#[test]
fn a_pressed_node_is_also_hovered() {
    let surface = sliding();
    let card = find(surface.root.as_ref().unwrap(), "card").unwrap();
    let on = Interaction {
        hovered: true,
        pressed: true,
        ..Default::default()
    };
    assert_eq!(interaction_state(card, on), Some(State::Active));
    let active = &card.state_styles[&State::Active];
    assert_eq!(active.style.background_color.as_deref(), Some("#00ff00"));
    assert_eq!(active.style.opacity, Some(0.5));
    assert_eq!((active.bounds.x, active.bounds.y), (200.0, 10.0));
}

#[test]
fn descendants_and_clips_follow_the_painted_box() {
    struct Host {
        motion: Motion,
        now: f64,
        label: Option<(f64, f64, Rect)>,
    }
    impl NativePaintHost for Host {
        type Clip = Rect;
        type Mark = ();
        fn clip(&self, bounds: Rect) -> Rect {
            bounds
        }
        fn painted_box(&self, node: &Node) -> PaintedBox {
            self.motion.frame(node, self.now).painted_box()
        }
        fn paint(&mut self, entry: &PaintNode<'_, Rect>) {
            if entry.node.id == "label" {
                let rect = entry.offset.rect(entry.node.bounds);
                self.label = Some((rect.x, rect.y, entry.clips[0]));
            }
        }
    }
    let surface = sliding();
    let mut host = Host {
        motion: Motion::new(),
        now: 0.0,
        label: None,
    };
    host.motion
        .update(&surface, 0.0, |_| Interaction::default());
    host.motion.update(&surface, 0.0, |node| Interaction {
        hovered: node.id == "card",
        ..Default::default()
    });
    host.now = 50.0;
    surface.paint(&mut host);
    let (x, y, clip) = host.label.take().unwrap();
    assert_eq!((x, y), (100.0, 5.0));
    assert_eq!((clip.x, clip.y, clip.width), (100.0, 5.0, 100.0));

    // Culling keeps a card whose hovered box is the only part in view.
    host.now = 100.0;
    let prepared = PreparedSurface::new(surface);
    prepared.paint_visible(
        Rect {
            x: 210.0,
            y: 0.0,
            width: 20.0,
            height: 100.0,
        },
        &mut host,
    );
    assert_eq!(host.label.map(|(x, ..)| x), Some(200.0));
}

#[test]
fn a_hovered_scale_magnifies_descendants_clips_and_culling() {
    #[derive(Default)]
    struct Host {
        hovered: bool,
        painted: Vec<(String, Rect, f64, Option<Rect>)>,
    }
    impl NativePaintHost for Host {
        type Clip = Rect;
        type Mark = ();
        fn clip(&self, bounds: Rect) -> Rect {
            bounds
        }
        fn painted_box(&self, node: &Node) -> PaintedBox {
            match node.state_styles.get(&State::Hover) {
                Some(hover) if self.hovered => PaintedBox::new(hover.bounds, &hover.style),
                _ => PaintedBox::of(node),
            }
        }
        fn paint(&mut self, entry: &PaintNode<'_, Rect>) {
            self.painted.push((
                entry.node.id.clone(),
                entry.bounds(),
                entry.magnification().x,
                entry.clips.last().copied(),
            ));
        }
    }
    let rect = |x, y, width, height| Rect {
        x,
        y,
        width,
        height,
    };
    let surface = panel()
        .id("root")
        .size(400, 300)
        .child(
            panel()
                .id("card")
                .at(100, 100)
                .size(100, 60)
                .overflow_hidden()
                .hover(|s| s.scale(2))
                .child(
                    panel()
                        .id("badge")
                        .at(180, 110)
                        .size(40, 20)
                        .scale(0.5)
                        .origin(0, 0)
                        .child(panel().id("dot").size(8, 8)),
                ),
        )
        .compile()
        .unwrap();
    let prepared = PreparedSurface::new(surface);
    let painted = |hovered, visible: Rect| {
        let mut host = Host {
            hovered,
            ..Default::default()
        };
        prepared.paint_visible(visible, &mut host);
        host.painted
    };
    let find = |painted: &[(String, Rect, f64, Option<Rect>)], id: &str| {
        painted.iter().find(|entry| entry.0 == id).cloned()
    };
    let stage = rect(0.0, 0.0, 400.0, 300.0);

    let resting = painted(false, stage);
    let hovered = painted(true, stage);
    let card = find(&resting, "card").unwrap();
    assert_eq!((card.1, card.2), (rect(100.0, 100.0, 100.0, 60.0), 1.0));
    let card = find(&hovered, "card").unwrap();
    assert_eq!((card.1, card.2), (rect(50.0, 70.0, 200.0, 120.0), 2.0));

    let badge = find(&resting, "badge").unwrap().1;
    let dot = find(&resting, "dot").unwrap();
    assert_eq!((dot.1.width, dot.2), (4.0, 0.5));
    // Twice as far from the card's corner, and twice the size.
    let moved = |r: Rect| {
        rect(
            50.0 + (r.x - 100.0) * 2.0,
            70.0 + (r.y - 100.0) * 2.0,
            r.width * 2.0,
            r.height * 2.0,
        )
    };
    assert_eq!(find(&hovered, "badge").unwrap().1, moved(badge));
    let big = find(&hovered, "dot").unwrap();
    assert_eq!((big.1, big.2), (moved(dot.1), 1.0));
    assert_eq!(big.3, Some(rect(50.0, 70.0, 200.0, 120.0)));

    // Culling keeps the card where only its magnified box reaches.
    assert!(find(&painted(true, rect(50.0, 70.0, 20.0, 20.0)), "card").is_some());
    assert_eq!(
        find(&painted(true, rect(380.0, 0.0, 20.0, 20.0)), "card"),
        None
    );
}

#[test]
fn animated_contexts_keep_paint_and_hit_ranks_together_until_the_fade_ends() {
    #[derive(Default)]
    struct Host {
        motion: Motion,
        now: f64,
        order: Vec<(usize, String)>,
    }
    impl NativePaintHost for Host {
        type Clip = ();
        type Mark = ();
        fn clip(&self, _: Rect) {}
        fn motion(&self) -> Option<(&Motion, f64)> {
            Some((&self.motion, self.now))
        }
        fn paint(&mut self, entry: &PaintNode<'_, ()>) {
            self.order.push((entry.span.start, entry.node.id.clone()));
        }
    }

    let surface = div()
        .id("root")
        .size(200, 100)
        .child(
            div()
                .id("group")
                .size(100, 60)
                .transition(TransitionProperty::Opacity, 100, Easing::Linear)
                .hover(|s| s.opacity(0.5))
                .child(div().id("low").size(40, 10).z_index(-3))
                .child(div().id("high").size(40, 10).z_index(9)),
        )
        .child(div().id("peer").size(40, 10).z_index(1))
        .compile()
        .unwrap();
    let prepared = PreparedSurface::new(surface);
    let mut host = Host::default();
    let neutral = ["root", "low", "group", "peer", "high"];
    let isolated = ["root", "group", "low", "high", "peer"];
    let viewport = Rect {
        x: 0.,
        y: 0.,
        width: 200.,
        height: 100.,
    };
    for (now, hover, expected) in [
        (0., false, neutral),
        (10., true, neutral),
        (60., true, isolated),
        (112., true, isolated),
        (120., false, isolated),
        (170., false, isolated),
        (221., false, neutral),
    ] {
        host.now = now;
        host.motion
            .update(prepared.surface(), now, |node| Interaction {
                hovered: hover && node.id == "group",
                ..Default::default()
            });
        for mode in 0..3 {
            host.order.clear();
            match mode {
                0 => prepared.surface().paint(&mut host),
                1 => prepared.paint(&mut host),
                _ => prepared.paint_visible(viewport, &mut host),
            }
            host.order.sort();
            let ids: Vec<_> = host.order.iter().map(|(_, id)| id.as_str()).collect();
            assert_eq!(ids, expected, "mode={mode} at {now}");
        }
    }
}
