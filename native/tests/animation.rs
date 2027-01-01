//! Keyframe authoring, and what animations mean for a host's clock, culling and
//! paint order. `motion.rs` compares the frames with TypeScript, and
//! `rosetta.rs` the surfaces.
use quaui::motion::{Interaction, Motion};
use quaui::prelude::*;
use quaui::renderer::{NativePaintHost, PaintNode, PreparedSurface};
use quaui::{UiSurfaceNodeProjection as Node, UiSurfaceNodeRect as Rect};

fn root(element: Element) -> Node {
    element.compile().unwrap().root.unwrap()
}

fn spin() -> Animation {
    Animation::new(&keyframes("spin").to(|k| k.rotate(360)), 1000).easing(Easing::Linear)
}

fn no_input(_: &Node) -> Interaction {
    Interaction::default()
}

#[derive(Default)]
struct Host {
    motion: Motion,
    now: f64,
    painted: Vec<(usize, String)>,
    images: Vec<String>,
}

impl NativePaintHost for Host {
    type Clip = ();
    type Mark = ();
    fn clip(&self, _: Rect) {}
    fn motion(&self) -> Option<(&Motion, f64)> {
        Some((&self.motion, self.now))
    }
    fn paint(&mut self, entry: &PaintNode<'_, ()>) {
        self.painted.push((entry.span.start, entry.node.id.clone()));
        self.images
            .extend(entry.image.map(|i| i.asset_name.clone()));
    }
}

#[test]
fn keyframes_sort_merge_and_leave_out_what_cannot_animate() {
    let enter = keyframes("enter")
        .to(|k| k.opacity(1.0))
        .at(50, |k| k.bg("#ff0000"))
        .at(120, |k| k.opacity(0.0))
        .at(20, |k| k.text_size(40).bg_image("a.png"))
        .at(50, |k| k.opacity(0.5).easing(Easing::EaseIn));
    let node = root(div().size(10, 10).animate(Animation::new(&enter, 100)));
    let frames = &node.animations[0].keyframes;
    assert_eq!(
        frames.iter().map(|k| k.offset).collect::<Vec<_>>(),
        [0.5, 1.0]
    );
    assert_eq!(frames[0].easing, Some(Easing::EaseIn));
    assert_eq!(frames[0].style.background_color.as_deref(), Some("#ff0000"));
    assert_eq!(frames[0].style.opacity, Some(0.5));

    // Like an unknown name in CSS, keyframes that set nothing do not play.
    let empty = Animation::new(&keyframes("empty").to(|k| k.uppercase()), 100);
    assert!(root(div().animate(empty)).animations.is_empty());
}

#[test]
fn classes_share_animations_and_a_state_pauses_or_replaces_them() {
    let busy = class(|e| {
        e.animate(spin().repeat())
            .hover(|s| s.animation_paused(true))
    });
    let node = root(div().class(&busy).active(|s| s.animate_none()));
    assert_eq!(node.animations[0].iterations, f64::INFINITY);
    assert!(!node.animations[0].paused && node.stacking_context);
    let list = |state| node.state_styles[&state].animations.as_ref().unwrap();
    use quaui::UiSurfacePseudoStateProjection as State;
    assert!(list(State::Hover)[0].paused);
    assert!(list(State::Active).is_empty());
    assert!(root(div().class(&busy).animate_none())
        .animations
        .is_empty());
    assert!(root(div().animation_paused(true).animate(spin())).animations[0].paused);
}

#[test]
fn durations_have_no_upper_limit_and_a_wider_transition_replaces_narrower_ones() {
    let node = root(
        div()
            .transition(TransitionProperty::Scale, 100, Easing::Ease)
            .transition(TransitionProperty::Color, 9000, Easing::Ease)
            .transition_delayed(TransitionProperty::Transform, 200, Easing::Ease, -50)
            .transition(TransitionProperty::Opacity, -5, Easing::Ease)
            .animate(spin().delay(f64::NAN).times(-1)),
    );
    let list: Vec<_> = node
        .transitions
        .iter()
        .map(|t| (t.property, t.duration_ms, t.delay_ms))
        .collect();
    assert_eq!(
        list,
        [
            (TransitionProperty::Color, 9000.0, 0.0),
            (TransitionProperty::Transform, 200.0, -50.0),
            (TransitionProperty::Opacity, 0.0, 0.0),
        ]
    );
    assert_eq!(
        (node.animations[0].delay_ms, node.animations[0].iterations),
        (0.0, 0.0)
    );
}

#[test]
fn a_host_needs_frames_only_while_an_animation_can_change() {
    let surface = |animation| {
        div()
            .id("box")
            .size(10, 10)
            .animate(animation)
            .compile()
            .unwrap()
    };
    let mut motion = Motion::new();
    motion.update(&surface(spin().repeat()), 0.0, no_input);
    assert_eq!(motion.running(1e6).collect::<Vec<_>>(), ["box"]);
    assert!(motion.is_active(1e6) && !motion.at_rest(1e6) && !motion.in_transition(1e6));
    motion.update(&surface(spin().repeat().paused(true)), 1e6, no_input);
    assert!(!motion.is_active(2e6) && !motion.at_rest(2e6));

    motion.reset();
    motion.update(&surface(spin()), 0.0, no_input);
    assert!(motion.is_active(999.0) && !motion.is_active(1000.0) && motion.at_rest(1000.0));
    motion.update(
        &surface(spin().fill(AnimationFill::Forwards)),
        1000.0,
        no_input,
    );
    assert!(!motion.is_active(1000.0) && !motion.at_rest(1000.0));
}

#[test]
fn an_animation_starts_over_after_its_node_was_hidden() {
    let surface = |visible: bool| {
        div()
            .id("box")
            .size(10, 10)
            .animate(spin())
            .when(!visible, Element::hidden)
            .compile()
            .unwrap()
    };
    let (shown, hidden) = (surface(true), surface(false));
    let node = shown.root.as_ref().unwrap();
    let mut motion = Motion::new();
    motion.update(&shown, 0.0, no_input);
    motion.update(&shown, 250.0, no_input);
    assert_eq!(motion.frame(node, 250.0).style.rotate_deg, Some(90.0));
    motion.update(&hidden, 300.0, no_input);
    motion.update(&shown, 400.0, no_input);
    assert_eq!(motion.frame(node, 400.0).style.rotate_deg, Some(0.0));
}

#[test]
fn culling_keeps_what_an_animation_brings_into_view() {
    let slide = keyframes("slide").to(|k| k.translate(300, 0));
    let card = |id: &str| {
        div().id(id).absolute().size(20, 20).child(
            image("lazy.png")
                .id(format!("{id}-image"))
                .loading(ImageLoading::Lazy)
                .size(20, 20),
        )
    };
    let surface = div()
        .id("root")
        .size(2000, 20)
        .child(
            card("moving")
                .left(1000)
                .animate(Animation::new(&slide, 100).repeat()),
        )
        .child(card("still").left(1000).animate(Animation::new(
            &keyframes("fade").to(|k| k.opacity(0.0)),
            100,
        )))
        .compile()
        .unwrap();
    let prepared = PreparedSurface::new(surface);
    let mut host = Host {
        now: 50.0,
        ..Host::default()
    };
    host.motion.update(prepared.surface(), 0.0, no_input);
    let view = Rect {
        x: 0.0,
        y: 0.0,
        width: 100.0,
        height: 20.0,
    };
    prepared.paint_visible(view, &mut host);
    let ids: Vec<_> = host.painted.iter().map(|(_, id)| id.as_str()).collect();
    assert_eq!(ids, ["root", "moving", "moving-image"]);
    assert_eq!(host.images, ["lazy.png"]);
}

#[test]
fn a_typed_tree_restacks_while_an_animation_makes_it_translucent() {
    let fade = keyframes("fade").to(|k| k.opacity(0.0));
    let mut surface = div()
        .id("root")
        .size(200, 100)
        .child(
            div()
                .id("group")
                .size(100, 60)
                .animate(Animation::new(&fade, 100).delay(50))
                .child(div().id("high").size(40, 10).z_index(9)),
        )
        .child(div().id("peer").size(40, 10).z_index(1))
        .compile()
        .unwrap();
    let orders = |surface: &Surface| {
        let prepared = PreparedSurface::new(surface.clone());
        let mut host = Host::default();
        host.motion.update(surface, 0.0, no_input);
        [0.0, 100.0, 200.0].map(|now| {
            host.now = now;
            host.painted.clear();
            prepared.paint(&mut host);
            host.painted.sort();
            let ids: Vec<_> = host.painted.iter().map(|(_, id)| id.as_str()).collect();
            ids.join(" ")
        })
    };
    // Compiled surfaces keep one order, like CSS `will-change`.
    assert_eq!(orders(&surface), ["root group high peer"; 3]);
    surface.root.as_mut().unwrap().children[0].stacking_context = false;
    assert_eq!(
        orders(&surface),
        [
            "root group peer high",
            "root group high peer",
            "root group peer high"
        ]
    );
}
