#[path = "../examples/support/parity.rs"]
mod example;

use quaui::{stacking::PaintOrder, Surface};

#[test]
fn both_authors_produce_the_same_native_render_input() {
    let tsx: Surface =
        serde_json::from_str(include_str!("../../test/fixtures/authoring.json")).unwrap();
    let rust = example::surface();
    assert_eq!(rust, tsx);
    let root = rust.root.unwrap();
    let order = PaintOrder::new(&root);
    let mut layers = ["negative", "plain", "raised", "nested", "group", "peer"];
    layers.sort_by_key(|id| order.span(id).start);
    assert_eq!(
        layers,
        ["negative", "plain", "group", "nested", "peer", "raised"]
    );
}

#[test]
fn hidden_and_display_none_match_flex_occupancy() {
    use quaui::author::{taffy::prelude::*, Element};
    use quaui::UiSurfaceNodeKind as Kind;
    let mut row = Element::new("row", Kind::Row);
    row.layout.size.width = length(100.0_f32);
    row.layout.gap.width = length(3.0_f32);
    let mut hidden = Element::new("hidden", Kind::Box);
    hidden.layout.size.width = length(20.0_f32);
    hidden.node.visible = false;
    let mut absent = Element::new("absent", Kind::Box);
    absent.layout.size.width = length(8.0_f32);
    absent.layout.display = Display::None;
    row.children = vec![absent, hidden, Element::new("shown", Kind::Box)];
    let children = row.compile(100.0, 20.0).unwrap().root.unwrap().children;
    assert!(!children[0].visible);
    assert_eq!(children[0].bounds.width, 0.0);
    assert_eq!(children[1].bounds.width, 20.0);
    assert_eq!(children[2].bounds.x, 23.0);
}

#[test]
fn compose_a_menu_and_paint_its_typed_intents() {
    use quaui::prelude::*;
    use quaui::renderer::{NativePaintHost, PaintNode};

    #[derive(Default)]
    struct Host(Vec<(String, Option<Intent>)>);
    impl NativePaintHost for Host {
        type Clip = ();
        type Mark = ();

        fn clip(&self, _: quaui::UiSurfaceNodeRect) {}
        fn paint(&mut self, entry: &PaintNode<'_, ()>) {
            self.0
                .push((entry.node.id.clone(), entry.node.intent.clone()));
        }
    }

    let save = Intent::new("save").with_metadata("slot", 2.into());
    let menu = column("menu")
        .size(140.0, 100.0)
        .border_box()
        .center()
        .gap(6.0)
        .child(text("title", "Menu").size(100.0, 20.0).font_size(16.0))
        .children([button("save", "Save")
            .size(80.0, 30.0)
            .on_click(save.clone())])
        .compile(140.0, 100.0)
        .unwrap();
    let root = menu.root.as_ref().unwrap();
    assert_eq!(root.children[0].bounds.x, 20.0);
    assert_eq!(root.children[1].bounds.y, 48.0);
    let mut host = Host::default();
    Surface::default().paint(&mut host);
    menu.paint(&mut host);
    assert_eq!(
        host.0,
        [
            ("menu".into(), None),
            ("title".into(), None),
            ("save".into(), Some(save))
        ]
    );
}

#[test]
fn reusable_style_and_state_overrides_use_final_layout_and_paint() {
    use quaui::prelude::*;
    use quaui::UiSurfacePseudoStateProjection as State;

    fn primary(e: Element) -> Element {
        e.size(90.0, 32.0)
            .border_box()
            .padding(4.0)
            .hover(|s| s.bg("#223344"))
            .active(|s| s.opacity(0.5))
            .focus(|s| s.color("#888888"))
            .focus_visible(|s| s.bg("#663399"))
    }

    let root = column("menu")
        .padding(8.0)
        .child(
            button("save", "Save")
                .style(primary)
                .hover(|s| s.rounded(2.0))
                .bg("#334455")
                .color("#ffffff")
                .rounded(8.0)
                .when(false, |e| e.disabled(true))
                .on_click("save"),
        )
        .child(
            button("later", "Later")
                .style(primary)
                .on_click("later")
                .when(true, |e| e.disabled(true).opacity(0.25)),
        )
        .compile(160.0, 100.0)
        .unwrap()
        .root
        .unwrap();
    let save = &root.children[0];
    let hover = &save.state_styles[&State::Hover];
    assert_eq!(hover.bounds, save.bounds);
    assert_eq!(hover.bounds.x, 8.0);
    assert_eq!(hover.style.background_color.as_deref(), Some("#223344"));
    assert_eq!(hover.style.color, save.style.color);
    assert_eq!(hover.style.padding, save.style.padding);
    assert_eq!(hover.style.border_radius, Some(2.0));
    assert_eq!(
        save.state_styles[&State::FocusVisible].style.border_radius,
        Some(8.0)
    );
    assert_eq!(save.state_styles[&State::Active].style.opacity, Some(0.5));
    assert_eq!(
        save.state_styles[&State::Focus].style.color.as_deref(),
        Some("#888888")
    );
    assert_eq!(
        save.intent.as_ref().unwrap().action.as_deref(),
        Some("save")
    );
    let later = &root.children[1];
    assert!(later.accessibility.as_ref().unwrap().disabled);
    assert!(later.intent.is_none() && later.state_styles.is_empty());
    assert_eq!(later.style.opacity, Some(0.25));
}

#[test]
fn bind_and_dispatch_application_handlers_with_parameters() {
    use quaui::prelude::*;
    let mut saved = Vec::new();
    let mut actions = Actions::new();
    actions.bind("save", |_| panic!("replaced handler was called"));
    let binding = actions.bind("save", |intent| {
        saved.push(intent.metadata["slot"].as_u64().unwrap())
    });
    let button = button("second", "Save")
        .on_click(binding.param("slot", 2))
        .compile(90.0, 32.0)
        .unwrap()
        .root
        .unwrap();
    let delivered = button.intent.unwrap();
    assert!(actions.dispatch(&delivered));
    assert!(actions.dispatch(&action("save").param("slot", 3)));
    assert!(!actions.dispatch(&action("unknown")));
    assert!(!actions.dispatch(&Intent {
        event: "app/saved".into(),
        ..delivered
    }));
    drop(actions);
    assert_eq!(saved, [2, 3]);
}

#[test]
fn bind_local_function_at_the_button_using_its_id() {
    use quaui::prelude::*;
    let mut count = 0;
    let mut actions = Actions::new();
    let save = button("save", "Save")
        .on_click_with(&mut actions, || count += 1)
        .compile(90.0, 32.0)
        .unwrap()
        .root
        .unwrap()
        .intent
        .unwrap();
    assert_eq!(save, action("save"));
    assert!(actions.dispatch(&save));
    assert!(actions.unbind("save"));
    assert!(!actions.dispatch(&save));
    drop(actions);
    assert_eq!(count, 1);
}
