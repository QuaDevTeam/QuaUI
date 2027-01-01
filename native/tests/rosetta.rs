//! The Rust spelling of each case in test/fixtures/rosetta.tsx. Both authors
//! must resolve identical surfaces, so the two case lists read as a TSX ↔ Rust
//! mapping table. Every case has a fixed size, so layout is not involved.
use quaui::prelude::*;
use quaui::{
    FontWeightProjection as FontWeight, UiSurfaceBorderImageProjection as BorderImage,
    UiSurfaceEdgeInsetsProjection as Insets, UiSurfaceGradientKindProjection as GradientKind,
    UiSurfaceGradientProjection as Gradient, UiSurfaceGradientStopProjection as Stop,
    UiSurfaceImageProjection as ImageAsset,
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

fn spin() -> Keyframes {
    keyframes("spin").to(|k| k.rotate(360))
}

fn component_trees() -> Vec<(&'static str, Element)> {
    vec![
        (
            "clickableRow",
            sized(row()).on_click("open").child(sized(panel())),
        ),
        (
            "disabledColumn",
            sized(column()).on_click("ignored").disabled(true),
        ),
        ("clickableGrid", sized(grid()).on_click("grid")),
        ("clickableStack", sized(stack()).on_click("stack")),
        ("clickableLayer", sized(layer()).on_click("layer")),
        ("clickableArea", sized(safe_area()).on_click("area")),
        ("clickableScroll", sized(scroll()).on_click("scroll")),
        ("clickableText", sized(text("Title")).on_click("text")),
        ("clickableRich", sized(rich_text("Title")).on_click("rich")),
        ("clickableImage", sized(image("icon.png")).on_click("image")),
        ("clickableDivider", sized(divider()).on_click("split")),
        (
            "spanButton",
            sized(button(span("OK").italic())).on_click("save"),
        ),
        ("numericButton", sized(button(12))),
        (
            "customButton",
            sized(button(sized(row()).child(sized(panel())))).on_click("save"),
        ),
        ("customLabel", sized(label(sized(panel()))).for_id("flag")),
        (
            "nestedTarget",
            sized(row())
                .on_click("outer")
                .child(sized(panel()).on_click("inner")),
        ),
        (
            "sharedSelect",
            sized(select(1, ["A", "B"])).on_change(action("pick").param("field", "size")),
        ),
        (
            "sharedSwitch",
            sized(switch(0, ["Off", "On"]))
                .on_change("toggle")
                .child(sized(panel())),
        ),
        (
            "sharedSlider",
            sized(slider(0, ["A", "B"]))
                .on_change("step")
                .child(sized(panel())),
        ),
        (
            "customRange",
            sized(range(3, 0..=100))
                .on_change("slide")
                .child(sized(panel())),
        ),
        (
            "virtualLabels",
            virtual_list("labels", ListWindow::new(2, 20, 20, 0), |i| {
                format!("item{i}")
            })
            .w(40)
            .on_scroll("move"),
        ),
    ]
}

#[test]
fn composite_hit_targets_and_choices() {
    for (name, tree) in component_trees() {
        let surface = tree.compile().unwrap();
        let root = surface.root.as_ref().unwrap();
        if name == "disabledColumn" {
            assert!(surface.pointer_target(10., 10., |_| false).is_none());
        } else if name == "nestedTarget" {
            let target = surface.pointer_target(10., 10., |_| false).unwrap();
            assert_eq!(
                target.intent.as_ref().unwrap().action.as_deref(),
                Some("inner")
            );
        } else if name != "virtualLabels" {
            assert_eq!(
                surface.pointer_target(10., 10., |_| false).unwrap().id,
                root.id,
                "{name}"
            );
        }
        if name.starts_with("shared") {
            let options = root.control.as_ref().unwrap().options();
            assert_eq!(options.len(), 2);
            for (index, option) in options.iter().enumerate() {
                assert_eq!(option.intent.selected_index(), Some(index));
            }
        }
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
        (
            "filterRepeats",
            boxed().grayscale(1).brightness(2).grayscale(0.5),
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
        ("scale", boxed().scale(1.5).p(2)),
        ("scaleAxes", boxed().scale_xy(2, 0.5).origin(0, 0)),
        ("scaleToNothing", boxed().scale(0)),
        (
            "hoverUndoesTransforms",
            boxed()
                .transform(|t| t.scale(2).rotate(20))
                .hover(|s| s.transform(|t| t))
                .active(|s| s.scale(3)),
        ),
        (
            "rotateAboutCorner",
            boxed()
                .rotate(30)
                .origin(1, 1)
                .hover(|s| s.origin(0.5, 0.5)),
        ),
        ("standaloneRotate", boxed().rotate(30).hover(|s| s.rotate(0))),
        ("hoverRotate", boxed().hover(|s| s.rotate(10))),
        (
            "activeKeepsHover",
            boxed()
                .opacity(0.9)
                .hover(|s| s.opacity(0.5).translate(2, 0))
                .active(|s| s.bg("#112233")),
        ),
        (
            "focusVisibleKeepsFocus",
            boxed()
                .focus(|s| s.rounded(3))
                .focus_visible(|s| s.bg("#112233")),
        ),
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
        (
            "transitionSteps",
            boxed()
                .transition_delayed(
                    TransitionProperty::LetterSpacing,
                    200,
                    Easing::Steps(4, StepPosition::Start),
                    -50,
                )
                .transition(
                    TransitionProperty::BackdropFilter,
                    10_000,
                    Easing::Steps(1, StepPosition::End),
                )
                .transition(
                    TransitionProperty::BackgroundPosition,
                    1000,
                    Easing::Steps(3, StepPosition::Both),
                )
                .transition(TransitionProperty::BorderRadius, 1000, Easing::Ease)
                .transition(TransitionProperty::ObjectPosition, 1000, Easing::Ease)
                .transition(TransitionProperty::TextShadow, 1000, Easing::Ease)
                .transition(TransitionProperty::TransformOrigin, 1000, Easing::Ease),
        ),
        (
            "transitionAllButOne",
            boxed()
                .transition(TransitionProperty::All, 500, Easing::Linear)
                .transition(TransitionProperty::Opacity, 0, Easing::Ease),
        ),
        // Animations
        (
            "animation",
            boxed().animate(
                Animation::new(
                    &keyframes("fade").from(|k| k.opacity(0.0)).to(|k| k.opacity(1.0)),
                    200,
                )
                .easing(Easing::EaseOut),
            ),
        ),
        (
            "animationTiming",
            boxed().animate(
                Animation::new(&spin(), 1500)
                    .easing(Easing::Steps(8, StepPosition::None))
                    .delay(-250)
                    .repeat()
                    .alternate_reverse()
                    .fill(AnimationFill::Both)
                    .paused(true),
            ),
        ),
        ("animationList", {
            let pulse = keyframes("pulse")
                .at(50, |k| k.scale(1.5).bg("#ff0000").easing(Easing::EaseIn));
            let slide = keyframes("slide")
                .to(|k| k.translate(0, 0))
                .from(|k| k.translate(-20, relative(0.5)));
            boxed()
                .animate(Animation::new(&pulse, 1000).times(2.5).reverse())
                .animate(
                    Animation::new(&slide, 300)
                        .easing(Easing::Linear)
                        .delay(100)
                        .fill(AnimationFill::Backwards),
                )
                .animate(
                    Animation::new(&pulse, 1000)
                        .delay(3000)
                        .alternate()
                        .fill(AnimationFill::Forwards),
                )
        }),
        ("keyframePaint", {
            let paint = keyframes("paint")
                .from(|k| {
                    k.text_color("#112233")
                        .border_color("#445566")
                        .border_l_color("#778899")
                        .rounded(8)
                        .rounded_tl(2)
                        .shadow(1, 2, 3, "#000000")
                        .shadow_spread(4)
                        .text_shadow(1, 2, 3, "#ffffff")
                        .blur(4)
                        .sepia(1)
                        .backdrop_blur(8)
                        .letter_spacing(2)
                        .bg_position(0.25, 0.75)
                        .object_position(1, 0)
                })
                .to(|k| {
                    // The layout does not animate.
                    k.filter_none().backdrop_blur(0).letter_spacing(0).text_size(40)
                });
            txt().rounded(4).animate(Animation::new(&paint, 1000))
        }),
        ("keyframeTransforms", {
            let moving = keyframes("move")
                .from(|k| k.transform(|t| t).origin(0.5, 0.5))
                .at(25, |k| k.rotate(90))
                .at(50, |k| k.scale(3))
                .at(75, |k| k.translate(8, 0))
                .to(|k| k.transform(|t| t.rotate(90).translate(relative(1.0), 4).scale_xy(1, 2)));
            boxed()
                .transform(|t| t.translate(10, relative(0.5)).rotate(90).scale(2))
                .origin(0, 0)
                .animate(Animation::new(&moving, 1000))
        }),
        (
            "hoverPausesAnimation",
            boxed()
                .animate(Animation::new(&spin(), 1000).easing(Easing::Linear).repeat())
                .hover(|s| s.animation_paused(true))
                .focus(|s| s.opacity(0.5)),
        ),
        ("stateAnimations", {
            let lift = keyframes("lift").to(|k| k.translate(0, -4));
            let glow = keyframes("glow").to(|k| k.bg("#ffffff"));
            boxed()
                .translate(4, 0)
                .animate(Animation::new(&glow, 1000))
                .hover(|s| {
                    s.translate(8, relative(0.25))
                        .animate(Animation::new(&lift, 1000))
                        .animate(Animation::new(&glow, 1000))
                })
                .active(|s| s.opacity(0.5))
                .focus(|s| s.animate_none())
                .focus_visible(|s| s.animate(Animation::new(&lift, 2000)))
        }),
        // Kinds
        ("stack", sized(stack())),
        ("layer", sized(layer())),
        ("safeArea", sized(safe_area())),
        ("spacer", sized(spacer())),
        ("divider", sized(divider()).bg("#cccccc")),
        ("backdrop", sized(backdrop()).on_click("close")),
        (
            "disabledBackdrop",
            sized(backdrop()).disabled(true).on_click("close"),
        ),
        ("richText", sized(rich_text("Rich"))),
        (
            "passwordVisible",
            sized(text_field("é🔐字"))
                .password()
                .password_visible(true)
                .placeholder("PIN")
                .on_change("edit")
                .on_submit("confirm"),
        ),
        (
            "passwordHidden",
            sized(text_field("é🔐字"))
                .password()
                .password_visible(true)
                .password_visible(false),
        ),
        (
            "passwordIgnored",
            sized(text_field("1")).number().password_visible(true).step(2),
        ),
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
        (
            "styledSelect",
            select(1, [("Any", "any"), ("Work in progress", "open")])
                .id("status")
                .part("value", "status-text")
                .size(120, 32)
                .border_box()
                .p(4)
                .text_sm()
                .font_semibold()
                .text_color("#345678"),
        ),
        (
            "customSelect",
            sized(select(0, [("Only", "only")]))
                .id("custom")
                .child(sized(text("Custom")).id("select-value")),
        ),
        // Mixed text
        (
            "spans",
            sized(text("Saved "))
                .text_color("#111111")
                .span(
                    span("3 files")
                        .font_weight(700)
                        .text_color("#ff0000")
                        .bg("#eeeeee"),
                )
                .span(" to ")
                .span(
                    span("Desktop")
                        .on_click("open")
                        .underline()
                        .text_color("#0000ff")
                        .hover(|s| s.text_color("#00ff00"))
                        .active(|s| s.bg("#dddddd")),
                )
                .span(span(".")),
        ),
        (
            "spanIdentity",
            sized(text(""))
                .span(
                    span("A")
                        .key("a")
                        .on_click(action("open").param("tab", 1))
                        .role("button")
                        .label("First"),
                )
                .span(span("B").id("named"))
                .span(
                    span("C")
                        .on_click("off")
                        .disabled(true)
                        .hover(|s| s.text_color("#00ff00")),
                )
                .span(span("D").on_click("through").pointer_events_none())
                .span(span("E").on_click("unnamed")),
        ),
        (
            "spansOfDisabledText",
            sized(rich_text("Ask "))
                .disabled(true)
                .span(span("for help").on_click("help")),
        ),
        (
            "buttonSpan",
            sized(button("Buy ")).span(span("now").italic()),
        ),
        (
            "plainSpans",
            sized(text("Hello ")).span(span("Ada")).span(", 3 new"),
        ),
        // Canvas & LayerShader data
        (
            "canvasChart",
            canvas()
                .id("chart")
                .size(200, 100)
                .p(4)
                .view_box(0.0, 0.0, 100.0, 50.0)
                .canvas_revision(2)
                .draw(|c| {
                    c.rect(
                        4.0,
                        10.0,
                        20.0,
                        30.0,
                        3.0,
                        Some(CanvasPaint::linear_gradient(
                            4.0,
                            10.0,
                            4.0,
                            40.0,
                            vec![stop("#38bdf8", 0.0), stop("#0284c7", 1.0)],
                        )),
                        Some(CanvasStroke::new("#0f172a", 1.5).join(LineJoin::Round)),
                    )
                    .hit("bar-0")
                    .circle(
                        40.0,
                        20.0,
                        6.0,
                        Some(CanvasPaint::radial_gradient(
                            40.0,
                            20.0,
                            1.0,
                            40.0,
                            20.0,
                            6.0,
                            vec![stop("#ffffff", 0.0), stop("#f43f5e", 1.0)],
                        )),
                        None,
                    )
                    .hit("dot-0")
                    .ellipse(
                        55.0,
                        20.0,
                        8.0,
                        4.0,
                        15.0,
                        None,
                        Some(CanvasStroke::new("#10b981", 1.0)),
                    )
                    .line(
                        0.0,
                        45.0,
                        100.0,
                        45.0,
                        CanvasStroke::new("#94a3b8", 1.0)
                            .dash([4.0, 2.0])
                            .dash_offset(1.0)
                            .cap(LineCap::Round),
                    )
                    .polyline(
                        vec![[10.0, 35.0], [30.0, 18.0], [60.0, 25.0]],
                        CanvasStroke::new("#f59e0b", 2.0)
                            .cap(LineCap::Round)
                            .join(LineJoin::Round),
                    )
                    .hit("trend")
                    .polygon(
                        vec![[65.0, 40.0], [75.0, 15.0], [85.0, 40.0]],
                        Some("#a855f7".into()),
                        None,
                    )
                    .arc(
                        82.0,
                        22.0,
                        12.0,
                        5.0,
                        -90.0,
                        90.0,
                        false,
                        Some(CanvasPaint::conic_gradient(
                            82.0,
                            22.0,
                            -90.0,
                            vec![stop("#22c55e", 0.0), stop("#16a34a", 1.0)],
                        )),
                        None,
                    )
                    .hit("slice-a")
                    .save()
                    .opacity(0.75)
                    .translate(2.0, 1.0)
                    .clip_rounded_rect(0.0, 0.0, 96.0, 48.0, 2.0)
                    .path_with_rule(
                        |p| {
                            p.move_to(5.0, 40.0)
                                .quad_to(20.0, 5.0, 35.0, 35.0)
                                .cubic_to(45.0, 45.0, 55.0, 10.0, 70.0, 20.0)
                                .arc(70.0, 20.0, 4.0, 0.0, 180.0, false)
                                .close();
                        },
                        Some("#0ea5e9".into()),
                        None,
                        FillRule::EvenOdd,
                    )
                    .hit("area")
                    .text(
                        50.0,
                        48.0,
                        "Q1",
                        CanvasText::new("#e2e8f0", 10.0)
                            .family(["Inter", "sans-serif"])
                            .weight(FontWeight::number(600))
                            .align(CanvasTextAlign::Center)
                            .baseline(CanvasTextBaseline::Bottom),
                    )
                    .restore();
                }),
        ),
        (
            "shaderData",
            boxed().id("scope").shader(
                LayerShader::new("fn effect(uv: vec2<f32>) -> vec4<f32> { let v = sampleData(uv.x); return vec4(v, v, v, 1.0); }")
                    .with_progress(0.25)
                    .with_params([1.0, 2.0, 3.0, 4.0])
                    .with_data(vec![0.25, 0.5, 0.75, 1.0]),
            ),
        ),
    ]
}

#[test]
fn every_tsx_feature_has_an_identical_rust_spelling() {
    let expected: BTreeMap<String, Surface> =
        serde_json::from_str(include_str!("../../test/fixtures/rosetta.json")).unwrap();
    let mut cases = trees();
    cases.extend(component_trees());
    let names: Vec<_> = cases.iter().map(|(name, _)| *name).collect();
    assert_eq!(
        names.len(),
        expected.len(),
        "every TSX case has a Rust twin"
    );
    for (name, tree) in cases {
        let rust = tree.compile().unwrap();
        if name == "disabledBackdrop" {
            let target = rust.pointer_target(10., 10., |_| false).unwrap();
            assert!(target.intent.is_none());
        }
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
