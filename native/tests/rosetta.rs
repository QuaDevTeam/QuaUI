//! The Rust spelling of each case in test/fixtures/rosetta.tsx. Both authors
//! must resolve identical surfaces, so the two case lists read as a TSX ↔ Rust
//! mapping table. Every case has a fixed size, so layout is not involved.
use quaui::prelude::*;
use quaui::{
    UiSurfaceBorderImageProjection as BorderImage, UiSurfaceEdgeInsetsProjection as Insets,
    UiSurfaceGradientKindProjection as GradientKind, UiSurfaceGradientProjection as Gradient,
    UiSurfaceGradientStopProjection as Stop, UiSurfaceImageProjection as ImageAsset,
};
use std::collections::BTreeMap;

fn sized(element: Element) -> Element {
    element.size(40, 20)
}

fn boxed() -> Element {
    sized(div())
}

fn txt() -> Element {
    sized(text("Hi"))
}

fn stop(color: &str, position: f64) -> Stop {
    Stop {
        color: color.into(),
        position,
    }
}

fn trees() -> Vec<(&'static str, Element)> {
    vec![
        // Borders
        ("borderTopColor", boxed().border_t_color("#ff0000")),
        ("borderRightColor", boxed().border_r_color("#00ff00")),
        ("borderBottomColor", boxed().border_b_color("#0000ff")),
        ("borderLeftColor", boxed().border_l_color("#ffffff")),
        ("borderSolid", boxed().border_solid()),
        (
            "pointerEventsNone",
            boxed()
                .on_click("ignored")
                .on_pointer_down("ignored")
                .pointer_events_none(),
        ),
        (
            "hoverBackgroundImage",
            boxed()
                .bg_image("ui/idle.png")
                .hover(|s| s.bg_image("ui/hover.png")),
        ),
        (
            "cornerRadii",
            boxed()
                .rounded_tl(1)
                .rounded_tr(2)
                .rounded_br(3)
                .rounded_bl(4)
                .hover(|s| s.rounded_tl(5)),
        ),
        ("borderNone", boxed().border(4).border_none()),
        (
            "borderImage",
            boxed().border_image(BorderImage {
                source: "ui/frame.png".into(),
                slice: Insets {
                    top: 4.0,
                    right: 4.0,
                    bottom: 4.0,
                    left: 4.0,
                },
                width: Some(Insets {
                    top: 2.0,
                    right: 2.0,
                    bottom: 2.0,
                    left: 2.0,
                }),
                repeat: Some("repeat".into()),
                fill: true,
            }),
        ),
        // Shadows
        (
            "boxShadowSpread",
            boxed().shadow(1, 2, 3, "#000000").shadow_spread(4),
        ),
        (
            "boxShadowInset",
            boxed()
                .shadow(1, 2, 3, "#000000")
                .shadow_spread(-4)
                .shadow_inset(),
        ),
        ("textShadow", txt().text_shadow(1, 2, 3, "#000000")),
        ("textShadowNoBlur", txt().text_shadow(1, 2, 0, "#000000")),
        // Text
        ("textJustify", txt().text_justify()),
        ("notItalic", txt().not_italic()),
        ("noUnderline", txt().no_underline()),
        ("lowercase", txt().lowercase()),
        ("capitalize", txt().capitalize()),
        ("normalCase", txt().normal_case()),
        ("whitespaceNormal", txt().whitespace_normal()),
        ("whitespacePre", txt().whitespace_pre()),
        ("whitespacePreWrap", txt().whitespace_pre_wrap()),
        ("whitespacePreLine", txt().whitespace_pre_line()),
        ("textEllipsis", txt().text_ellipsis()),
        ("textClip", txt().text_clip()),
        // Filters
        ("blur", boxed().blur(4)),
        ("brightness", boxed().brightness(1.5)),
        ("saturate", boxed().saturate(0.5)),
        ("contrast", boxed().contrast(2)),
        ("grayscale", boxed().grayscale(1)),
        ("sepia", boxed().sepia(0.25)),
        ("hueRotate", boxed().hue_rotate(90)),
        ("invert", boxed().invert(0.5)),
        (
            "filterChain",
            boxed()
                .blur(2)
                .brightness(0.5)
                .saturate(2)
                .contrast(1.25)
                .grayscale(0.5)
                .sepia(1)
                .hue_rotate(450)
                .invert(1),
        ),
        ("filterNone", boxed().filter_none()),
        ("backdropBlur", boxed().backdrop_blur(8)),
        ("backdropNone", boxed().backdrop_blur(0)),
        // Images
        (
            "lazyImage",
            sized(image("media/picture.png")).loading(ImageLoading::Lazy),
        ),
        (
            "eagerImage",
            sized(image("media/picture.png")).loading(ImageLoading::Eager),
        ),
        ("bgImage", boxed().bg_image("ui/panel.png")),
        (
            "bgImageTyped",
            boxed().bg_image(ImageAsset {
                asset_type: "ui".into(),
                asset_name: "ui/panel.png".into(),
            }),
        ),
        (
            "bgGradient",
            boxed().bg_gradient(Gradient {
                kind: GradientKind::Linear,
                angle_degrees: Some(90.0),
                center_x: None,
                center_y: None,
                radius: None,
                shape: None,
                stops: vec![
                    stop("#000000", 0.0),
                    stop("#ffffff", 0.25),
                    stop("#ff0000", 1.0),
                ],
            }),
        ),
        ("bgSize", boxed().bg_size(ObjectFit::Contain)),
        ("bgPosition", boxed().bg_position(0.25, 0.75)),
        ("bgPositionKeywords", boxed().bg_position(1, 1)),
        (
            "objectFit",
            sized(image("media/picture.png")).object_fit(ObjectFit::Cover),
        ),
        (
            "objectPosition",
            sized(image("media/picture.png")).object_position(0, 0),
        ),
        // Transforms
        ("rotate", boxed().rotate(45)),
        ("standaloneRotate", boxed().rotate(30).hover(|s| s.rotate(0))),
        ("hoverRotate", boxed().hover(|s| s.rotate(10))),
        ("bgRepeat", boxed().bg_repeat(BackgroundRepeat::Repeat)),
        (
            "borderShorthand",
            boxed().border_box().border(2).border_color("#334455"),
        ),
        ("negativeLetterSpacing", txt().letter_spacing(-1)),
        (
            "transitionRotate",
            boxed().transition(TransitionProperty::Rotate, 200, Easing::Ease),
        ),
        // Interactive states repaint every paint property
        (
            "hoverPaint",
            txt().hover(|s| {
                s.font_family(["Nunito", "Arial"])
                    .line_height(18)
                    .text_center()
                    .uppercase()
                    .truncate()
            }),
        ),
        (
            "activeImagePaint",
            boxed().active(|s| {
                s.grayscale(1)
                    .blur(1)
                    .backdrop_blur(2)
                    .bg_size(ObjectFit::Cover)
                    .bg_position(0.5, 0.5)
                    .object_fit(ObjectFit::Contain)
                    .object_position(1, 0)
            }),
        ),
        // Element metadata
        ("role", boxed().role("heading")),
        (
            "transition",
            boxed().transition(TransitionProperty::Opacity, 200, Easing::EaseOut),
        ),
        (
            "transitionList",
            boxed()
                .transition(TransitionProperty::BackgroundColor, 160, Easing::Ease)
                .transition_delayed(
                    TransitionProperty::Transform,
                    220,
                    Easing::CubicBezier([0.19, 1.0, 0.22, 1.0]),
                    50,
                ),
        ),
        (
            "transitionAll",
            boxed().transition(TransitionProperty::All, 500, Easing::Linear),
        ),
        // Kinds
        ("stack", sized(stack())),
        ("layer", sized(layer())),
        ("safeArea", sized(safe_area())),
        ("spacer", sized(spacer())),
        ("divider", sized(divider()).bg("#cccccc")),
        ("backdrop", sized(backdrop()).on_click("close")),
        ("richText", sized(rich_text("Rich"))),
        (
            "slider",
            sized(slider(
                1,
                [
                    ("Low", action("volume-low")),
                    ("High", action("volume").param("level", 2)),
                ],
            ))
            .id("volume"),
        ),
        (
            "sliderParts",
            sized(slider(0, [("Dim", "dim")]))
                .id("brightness")
                .part("progress", "fill")
                .part("thumb", "knob")
                .part("thumbHalo", "halo")
                .part("value", "readout"),
        ),
        (
            "switch",
            sized(switch(0, [("Off", "music-off"), ("On", "music-on")]))
                .id("music")
                .part("track", "rail"),
        ),
        (
            "select",
            sized(select(
                2,
                [("Low", "low"), ("Medium", "medium"), ("High", "high")],
            ))
            .id("quality")
            .part("chevron", "arrow"),
        ),
        (
            "disabledSelect",
            sized(select(0, [("Only", "only")]))
                .id("locked")
                .disabled(true)
                .hover(|s| s.bg("#eeeeee")),
        ),
    ]
}

#[test]
fn every_tsx_feature_has_an_identical_rust_spelling() {
    let expected: BTreeMap<String, Surface> =
        serde_json::from_str(include_str!("../../test/fixtures/rosetta.json")).unwrap();
    let cases = trees();
    let names: Vec<_> = cases.iter().map(|(name, _)| *name).collect();
    assert_eq!(
        names.len(),
        expected.len(),
        "every TSX case has a Rust twin"
    );
    for (name, tree) in cases {
        let rust = tree.compile().unwrap();
        assert_eq!(
            serde_json::to_value(&rust).unwrap(),
            serde_json::to_value(&expected[name]).unwrap(),
            "{name} differs between Rust and TSX"
        );
    }
}

#[test]
fn per_corner_radii_and_rotation_set_paint() {
    // The `cornerRadii` case proves the TSX spelling; this checks the cascade.
    let root = boxed()
        .rounded_tl(1)
        .rounded_tr(2)
        .rounded_br(3)
        .rounded_bl(4)
        .hover(|s| s.rounded_tl(5))
        .compile()
        .unwrap()
        .root
        .unwrap();
    let style = &root.style;
    assert_eq!(
        [
            style.border_top_left_radius,
            style.border_top_right_radius,
            style.border_bottom_right_radius,
            style.border_bottom_left_radius,
        ],
        [Some(1.0), Some(2.0), Some(3.0), Some(4.0)]
    );
    let hover = &root.state_styles[&quaui::UiSurfacePseudoStateProjection::Hover].style;
    assert_eq!(hover.border_top_left_radius, Some(5.0));
    assert_eq!(hover.border_top_right_radius, Some(2.0));
}

#[test]
fn a_later_transition_for_a_property_replaces_it() {
    let root = boxed()
        .transition(TransitionProperty::Opacity, 100, Easing::Ease)
        .transition(TransitionProperty::Color, 100, Easing::Ease)
        .transition(TransitionProperty::Opacity, 300, Easing::Linear)
        .compile()
        .unwrap()
        .root
        .unwrap();
    let list: Vec<_> = root
        .transitions
        .iter()
        .map(|t| (t.property, t.duration_ms))
        .collect();
    assert_eq!(
        list,
        [
            (TransitionProperty::Opacity, 300.0),
            (TransitionProperty::Color, 100.0)
        ]
    );
}
