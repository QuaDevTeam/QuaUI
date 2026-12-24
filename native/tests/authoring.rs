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
    use quaui::prelude::*;
    let children = row()
        .w(100)
        .gap(3)
        .child(div().w(8).hidden())
        .child(div().w(20).invisible())
        .child(div())
        .compile()
        .unwrap()
        .root
        .unwrap()
        .children;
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
    let menu = column()
        .id("menu")
        .size(140, 100)
        .border_box()
        .items_center()
        .justify_center()
        .gap(6)
        .child(text("Menu").id("title").size(100, 20).text_base())
        .children([button("Save")
            .id("save")
            .size(80, 30)
            .on_click(save.clone())])
        .compile()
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
        e.size(90, 32)
            .border_box()
            .p(4)
            .hover(|s| s.bg(rgb(0x223344)))
            .active(|s| s.opacity(0.5))
            .focus(|s| s.text_color("#888888"))
            .focus_visible(|s| s.bg(rgb(0x663399)).font_bold())
    }

    let root = column()
        .p(8)
        .child(
            button("Save")
                .id("save")
                .class(primary)
                .hover(|s| s.rounded(2))
                .bg(rgb(0x334455))
                .text_color(white())
                .rounded(8)
                .when(false, |e| e.disabled(true))
                .on_click("save"),
        )
        .child(
            button("Later")
                .id("later")
                .class(primary)
                .on_click("later")
                .when(true, |e| e.disabled(true).opacity(0.25)),
        )
        .compile()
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
    let focus_visible = &save.state_styles[&State::FocusVisible].style;
    assert_eq!(focus_visible.border_radius, Some(8.0));
    assert_eq!(
        focus_visible.font_weight,
        Some(quaui::FontWeightProjection::Number(700))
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
    let button = button("Save")
        .on_click(binding.param("slot", 2))
        .compile()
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
    let save = button("Save")
        .id("save")
        .on_click_with(&mut actions, || count += 1)
        .compile()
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

#[test]
fn unnamed_elements_receive_tsx_fallback_ids_after_their_children() {
    use quaui::prelude::*;
    let root = column()
        .child("Paused")
        .child(button("Resume").id("resume"))
        .children(["a", "b"].map(|slot| button(slot).key(slot)))
        .child(row().child(div()))
        .compile()
        .unwrap()
        .root
        .unwrap();
    let ids: Vec<_> = root.children.iter().map(|c| c.id.as_str()).collect();
    assert_eq!(ids, ["Text:1", "resume", "Button:a", "Button:b", "Row:3"]);
    assert_eq!(root.children[0].text.as_deref(), Some("Paused"));
    assert_eq!(root.children[4].children[0].id, "Box:2");
    assert_eq!(root.id, "Column:4");
}

#[test]
fn bind_a_callback_to_an_element_without_an_id() {
    use quaui::prelude::*;
    let mut opened = 0;
    let mut actions = Actions::new();
    let root = row()
        .child(button("Open").on_click_with(&mut actions, || opened += 1))
        .child(button("Close").on_click_with(&mut actions, || {}))
        .compile()
        .unwrap()
        .root
        .unwrap();
    let open = root.children[0].intent.clone().unwrap();
    assert_eq!(root.children[0].id, "action:1");
    assert_eq!(root.children[1].id, "action:2");
    assert!(actions.dispatch(&open));
    drop(actions);
    assert_eq!(opened, 1);
}

#[test]
fn lengths_accept_pixels_fractions_and_auto() {
    use quaui::prelude::*;
    let root = div()
        .size(200, 100)
        .child(div().w(relative(0.5)).h(px(10.0)).mx(auto()))
        .child(
            row()
                .w_full()
                .h(20)
                .child(div().flex_1())
                .child(div().w(30).flex_shrink_0())
                .child(div().flex_1()),
        )
        .child(div().absolute().inset(10))
        .child(grid().w(90).grid_cols(3).children([div().h(5), div().h(5)]))
        .compile()
        .unwrap()
        .root
        .unwrap();
    let [centered, bar, overlay, cells] = &root.children[..] else {
        panic!("four children")
    };
    assert_eq!((centered.bounds.x, centered.bounds.width), (50.0, 100.0));
    let widths: Vec<_> = bar.children.iter().map(|c| c.bounds.width).collect();
    assert_eq!(widths, [85.0, 30.0, 85.0]);
    assert_eq!(overlay.bounds.width, 180.0);
    assert_eq!(overlay.bounds.y, 10.0);
    assert_eq!(cells.children[1].bounds.x, 30.0);
}

#[test]
fn colors_and_text_modifiers_share_element_and_state_paint() {
    use quaui::prelude::*;
    use quaui::{FontFamilyProjection, UiSurfaceTextAlignProjection as Align};
    assert_eq!(String::from(rgb(0xa34161)), "#a34161");
    assert_eq!(String::from(rgba(0x0000_0080)), "#00000080");
    assert_eq!(white().alpha(0.5).to_string(), "#ffffff80");
    assert_eq!(transparent().to_string(), "#00000000");

    let paint = text("Title")
        .font_family("Nunito")
        .text_lg()
        .font_semibold()
        .text_center()
        .truncate()
        .hover(|s| s.underline().font_family(["Nunito", "Arial"]))
        .compile()
        .unwrap()
        .root
        .unwrap();
    assert_eq!(
        paint.style.font_family,
        Some(FontFamilyProjection::new(["Nunito"]))
    );
    assert_eq!(paint.style.font_size, Some(18.0));
    assert_eq!(paint.style.text_align, Some(Align::Center));
    assert!(paint.style.text_overflow.is_some() && paint.style.white_space.is_some());
    let hover = &paint.state_styles.values().next().unwrap().style;
    assert_eq!(hover.font_family.as_ref().unwrap().families.len(), 2);
    assert_eq!(hover.font_size, Some(18.0));
}

#[test]
fn compile_uses_the_root_size_or_fits_content_and_compile_in_uses_a_stage() {
    use quaui::prelude::*;
    let fixed = div().size(144, 44).compile().unwrap().root.unwrap();
    assert_eq!((fixed.bounds.width, fixed.bounds.height), (144.0, 44.0));

    let fitted = row()
        .gap(8)
        .child(div().size(30, 10))
        .child(div().size(20, 12));
    let fitted = fitted.compile().unwrap().root.unwrap();
    assert_eq!((fitted.bounds.width, fitted.bounds.height), (58.0, 12.0));

    let stage = column()
        .size_full()
        .child(div().w(relative(0.5)).h(10))
        .compile_in(300, 200)
        .unwrap()
        .root
        .unwrap();
    assert_eq!((stage.bounds.width, stage.bounds.height), (300.0, 200.0));
    assert_eq!(stage.children[0].bounds.width, 150.0);
}

#[test]
fn classes_group_layout_paint_and_states_and_apply_in_order() {
    use quaui::prelude::*;
    use quaui::UiSurfacePseudoStateProjection as State;

    struct Theme {
        accent: Color,
        button: Class,
    }
    let accent = rgb(0xa34161);
    let theme = Theme {
        accent,
        button: class(move |e| {
            e.size(100, 40)
                .border_box()
                .p(4)
                .rounded(8)
                .bg(accent)
                .hover(|s| s.bg(rgb(0x85344f)))
        }),
    };
    let wide = theme.button.with(|e| e.w(160).text_center());
    let tag = |e: Element| e.uppercase();

    let root = row()
        .child(button("Save").class(&theme.button).class(tag))
        .child(button("Quit").class(&wide).bg(black()))
        .compile()
        .unwrap()
        .root
        .unwrap();
    let [save, quit] = &root.children[..] else {
        panic!("two buttons")
    };
    assert_eq!(save.bounds.width, 100.0);
    assert_eq!(save.style.background_color, Some(theme.accent.to_string()));
    assert!(save.style.text_transform.is_some());
    assert_eq!(
        save.state_styles[&State::Hover]
            .style
            .background_color
            .as_deref(),
        Some("#85344f")
    );
    assert_eq!((quit.bounds.x, quit.bounds.width), (100.0, 160.0));
    assert_eq!(quit.style.background_color.as_deref(), Some("#000000"));
    assert!(quit.style.text_align.is_some() && quit.style.padding.is_some());
    assert_eq!(
        quit.state_styles[&State::Hover].style.border_radius,
        Some(8.0)
    );
}

#[test]
fn text_fields_carry_the_tsx_control_and_report_edited_text() {
    use quaui::prelude::*;
    // Mirrors the TSX projection in `test/renderers.test.tsx`.
    let field = text_field("")
        .id("title")
        .size(200, 32)
        .placeholder("What needs doing?")
        .max_length(80)
        .on_change("draft")
        .on_submit(action("add").param("list", 1))
        .compile()
        .unwrap()
        .root
        .unwrap();
    assert_eq!(field.kind.name(), "TextField");
    assert_eq!(
        serde_json::to_value(field.control.as_ref().unwrap()).unwrap(),
        serde_json::json!({
            "kind": "textField", "value": "", "placeholder": "What needs doing?", "maxLength": 80,
            "change": { "event": "ui/intent", "action": "draft" },
            "submit": { "event": "ui/intent", "action": "add", "metadata": { "list": 1 } },
        })
    );
    assert_eq!(
        field.painted_text(),
        Some(("What needs doing?".into(), true))
    );

    let control = field.control.unwrap();
    let submit = control.text_field_intent(true, "Buy milk").unwrap();
    assert_eq!(
        submit,
        action("add").param("list", 1).param("value", "Buy milk")
    );
    assert_eq!(submit.value(), Some("Buy milk"));
    assert_eq!(control.options().len(), 0);
    assert!(
        button("Go").compile().unwrap().root.unwrap().painted_text() == Some(("Go".into(), false))
    );
}

#[test]
fn text_field_callbacks_receive_the_value_by_element_id() {
    use quaui::prelude::*;
    let (mut drafts, mut submitted) = (Vec::new(), Vec::new());
    let mut actions = Actions::new();
    let field = text_field("Bu")
        .id("draft")
        .on_change_with(&mut actions, |value| drafts.push(value.to_owned()))
        .on_submit_with(&mut actions, |value| submitted.push(value.to_owned()))
        .compile()
        .unwrap()
        .root
        .unwrap();
    assert_eq!(field.painted_text(), Some(("Bu".into(), false)));
    let control = field.control.unwrap();
    let change = control.text_field_intent(false, "Buy").unwrap();
    assert_eq!(change.action.as_deref(), Some("draft:change"));
    assert!(actions.dispatch(&change));
    assert!(actions.dispatch(&control.text_field_intent(true, "Buy tea").unwrap()));
    drop(actions);
    assert_eq!(
        (drafts, submitted),
        (vec!["Buy".into()], vec!["Buy tea".into()])
    );
}

#[test]
fn scroll_viewports_and_toggle_buttons_match_their_tsx_props() {
    use quaui::prelude::*;
    let root = scroll()
        .id("list")
        .size(100, 40)
        .scroll_y(12)
        .child(
            button("Done")
                .id("done")
                .absolute()
                .size(100, 80)
                .pressed(true),
        )
        .compile()
        .unwrap()
        .root
        .unwrap();
    assert_eq!((root.kind.name(), root.scroll_offset_y), ("Scroll", 12.0));
    let done = &root.children[0];
    assert_eq!(done.accessibility.as_ref().unwrap().pressed, Some(true));
    assert_eq!(done.bounds.height, 80.0);
}

#[test]
fn embed_authoring_builds_and_roundtrips_styled_embed_surface_node() {
    use quaui::prelude::*;
    use quaui::{UiSurfaceEmbedProjection, UiSurfaceNodeKind};

    let surface = embed()
        .id("avatar")
        .embed_type("live2d")
        .embed_src("live2d/haru/haru.model3.json")
        .size(240.0, 320.0)
        .p(10.0)
        .border(2.0)
        .rounded(16.0)
        .embed_prop("model", "haru")
        .embed_prop("scale", 1.25)
        .on_click("tap_avatar")
        .compile_in(240.0, 320.0)
        .unwrap();

    let json = serde_json::to_string(&surface).unwrap();
    let roundtrip: Surface = serde_json::from_str(&json).unwrap();
    assert_eq!(roundtrip, surface);

    let root = roundtrip.root.unwrap();
    assert_eq!(root.kind, UiSurfaceNodeKind::Embed);
    assert_eq!(
        root.embed,
        Some(
            UiSurfaceEmbedProjection::typed("live2d")
                .with_src("live2d/haru/haru.model3.json")
                .prop("model", "haru")
                .prop("scale", 1.25)
        )
    );
    assert_eq!(root.content_box().width, 240.0);
    assert_eq!(root.bounds.width, 264.0);
    assert_eq!(root.intent.unwrap().action.as_deref(), Some("tap_avatar"));
}
