//! The same content-sized trees as test/fixtures/intrinsic.tsx. Both authors
//! measure with the shared text estimate and must resolve identical surfaces.
use quaui::prelude::*;
use std::collections::BTreeMap;

fn t(value: &str) -> Element {
    text(value).text_size(20)
}

fn trees() -> Vec<(&'static str, Element)> {
    vec![
        (
            "columnStretchesAndWraps",
            column().w(100).child(t("Save game now")),
        ),
        (
            "rowShrinksText",
            row().w(100).child(t("Save game now please")),
        ),
        (
            "rowSharesShrink",
            row().w(100).child(t("Save game")).child(t("Load slot")),
        ),
        (
            "columnFitsContent",
            column()
                .p(4)
                .gap(2)
                .child(t("Paused"))
                .child(button("Continue").px(8).py(4)),
        ),
        (
            "rowFitsContent",
            row().gap(6).child(t("A")).child(button("Go").px(8)),
        ),
        (
            "rowCentersItems",
            row()
                .size(200, 40)
                .items_center()
                .child(t("Hi"))
                .child(div().flex_1().h(4))
                .child(button("OK")),
        ),
        (
            "rowShrinksNestedColumn",
            row()
                .w(150)
                .child(column().child(t("one two three four")))
                .child(t("x")),
        ),
        ("rowKeepsMinContent", row().w(30).child(t("abcdefgh ij"))),
        (
            "scrollStacksChildren",
            scroll()
                .size(100, 50)
                .child(t("aa"))
                .child(t("bb"))
                .child(t("cc")),
        ),
        ("wideCharactersWrap", column().w(45).child(t("继续游戏"))),
        (
            "alignSelfAndSpaceEvenly",
            row()
                .size(220, 40)
                .justify_evenly()
                .child(div().size(20, 10).self_center())
                .child(t("Hi")),
        ),
        (
            "flexBasisGrows",
            row()
                .w(200)
                .child(div().flex_basis(50).flex_grow().h(10))
                .child(div().flex_basis(30).flex_grow().h(10)),
        ),
        (
            "hiddenChildCollapses",
            row()
                .size(300, 40)
                .child(div().size(50, 40).hidden())
                .child(div().size(50, 40)),
        ),
        (
            "mixedTextWraps",
            column().w(110).child(
                t("Save ")
                    .span(span("game").text_size(30))
                    .span("s ")
                    .span(span("now").letter_spacing(2))
                    .span(" please"),
            ),
        ),
        (
            "mixedTextFitsContent",
            row()
                .gap(6)
                .child(
                    t("Level ")
                        .line_height(24)
                        .span(span("two").text_size(12).uppercase()),
                )
                .child(button("Buy ").px(8).span(span("now").text_size(24))),
        ),
    ]
}

#[test]
fn rust_and_tsx_size_content_identically() {
    let expected: BTreeMap<String, Surface> =
        serde_json::from_str(include_str!("../../test/fixtures/intrinsic.json")).unwrap();
    let cases = trees();
    assert_eq!(
        cases.len(),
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
fn a_host_measure_replaces_the_estimate() {
    let mut calls = Vec::new();
    let mut fonts = |text: &str, style: &Paint, max_width: Option<f64>| {
        calls.push((text.to_string(), style.white_space, max_width));
        TextSize {
            width: text.chars().count() as f64 * 10.001,
            height: 30.0,
        }
    };
    let root = column()
        .w(300)
        .child(text("Title"))
        .child(row().child(button("Start game")))
        .compile_with(&mut fonts)
        .unwrap()
        .root
        .unwrap();
    let title = root.children[0].bounds;
    assert_eq!((title.width, title.height), (300.0, 30.0));
    assert_eq!(root.children[1].children[0].bounds.width, 100.015625);
    assert!(calls.contains(&(
        "Start game".into(),
        Some(quaui::UiSurfaceWhiteSpaceProjection::Nowrap),
        None
    )));
}
