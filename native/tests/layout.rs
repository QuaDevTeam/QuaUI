//! The same trees as test/fixtures/layout.tsx. Both authors follow CSS and
//! must resolve identical surfaces, so a view looks the same in either language.
use quaui::prelude::*;
use std::collections::BTreeMap;

fn t(value: &str) -> Element {
    text(value).text_size(20)
}

fn dialog_parts() -> Element {
    dialog("details", (300, 200), (200, 120), "close")
        .layer(|layer| {
            layer
                .on_mount("setup")
                .on_update("refresh")
                .on_unmount("cleanup")
                .on_pointer_enter("entered")
        })
        .panel(|p| {
            p.p(8)
                .bg("#f1f3f4")
                .label("Details")
                .on_pointer_down("inside")
        })
        .backdrop(|b| b.bg("#15233166").on_click("outside"))
        .children([
            button("Back").id("back").size(80, 24).on_click("back"),
            button("Next").id("next").size(80, 24).on_click("next"),
        ])
        .close_button(button("Close").id("exit").size(80, 24))
        .into_element()
}

fn overlay_trees() -> Vec<(&'static str, Element)> {
    let stage = (300, 200);
    vec![
        (
            "dialog",
            stack().id("root").size(300, 200).child(
                dialog("settings", stage, (200, 120), "cancel")
                    .label("Settings")
                    .panel(|p| p.p(10))
                    .child(
                        button("Close")
                            .id("close")
                            .auto_focus(true)
                            .on_click("cancel")
                            .size(80, 32),
                    ),
            ),
        ),
        (
            "dialogSlots",
            dialog("edit", stage, (220, 140), "cancel")
                .panel(|p| p.p(10).bg("#f1f3f4"))
                .backdrop(|b| b.bg("#15233166"))
                .footer(button("Save").id("save").size(80, 24).on_click("apply"))
                .child(
                    button("Rename")
                        .id("body")
                        .size(100, 24)
                        .on_click("rename")
                        .auto_focus(true),
                )
                .close_button(
                    button("×")
                        .id("dismiss")
                        .label("Close")
                        .size(24, 24)
                        .absolute()
                        .top(0)
                        .right(0),
                )
                .header(text("Settings").id("title").size(100, 24))
                .container(column().id("form").size_full().gap(2))
                .into_element(),
        ),
        ("dialogParts", dialog_parts()),
        (
            "drawer",
            drawer("tools", stage, DrawerSide::Right, 80, "hide")
                .backdrop(|b| b.bg("#123456"))
                .close_button(
                    div()
                        .id("cross")
                        .label("Close")
                        .size(24, 24)
                        .on_click("confirm")
                        .child(text("×").size(24, 24)),
                )
                .layer(|layer| layer.z_index(3))
                .into_element(),
        ),
        (
            "popup",
            popup(
                "menu",
                stage,
                quaui::UiSurfaceNodeRect {
                    x: 265.,
                    y: 164.,
                    width: 24.,
                    height: 28.,
                },
                (120, 100),
                "hide",
            )
            .layer(|layer| layer.role("menu").on_key_down("navigate"))
            .into_element(),
        ),
    ]
}

fn list_trees() -> Vec<(&'static str, Element)> {
    vec![
        (
            "list",
            list()
                .size(200, 60)
                .label("Files")
                .child(list_item("First").h(22).pl(6))
                .child(list_item(
                    button("Choose").id("choose").size(110, 32).on_click("open"),
                ))
                .child(list_item("More").h(26).on_click("more")),
        ),
        (
            "listContent",
            list()
                .w(140)
                .child(list_item("").span(span("Hi").text_color(rgb(0x225588))))
                .child(list_item("")),
        ),
        (
            "hiddenFiles",
            div()
                .w(200)
                .child(
                    file_picker("Files")
                        .id("hidden")
                        .size(90, 32)
                        .hidden()
                        .on_change("pick"),
                )
                .child(button("Browse").id("trigger").h(40).on_click("browse"))
                .child(
                    file_picker("More")
                        .id("reserved")
                        .h(32)
                        .invisible()
                        .on_change("pick"),
                ),
        ),
        (
            "virtualList",
            virtual_list(
                "feed",
                ListWindow::new(10_000, 20, 45, 205).overscan(1),
                |i| {
                    list_item(format!("Row {i}"))
                        .pl(4)
                        .on_click(format!("open-{i}"))
                },
            )
            .w(200)
            .on_scroll("scroll"),
        ),
        (
            "virtualEnd",
            virtual_list("files", ListWindow::new(5, 20, 30, 240).overscan(0), |i| {
                button(format!("File {i}"))
                    .id(format!("file-{i}"))
                    .size(120, 20)
                    .on_click("open")
            })
            .w(160)
            .on_scroll("scroll"),
        ),
    ]
}

fn trees() -> Vec<(&'static str, Element)> {
    vec![
        (
            "blockFlow",
            div()
                .w(200)
                .p(4)
                .child(t("a"))
                .child(div().h(20))
                .child(div().size(50, 10).mx(auto())),
        ),
        (
            "blockSiblingMargins",
            div()
                .w(100)
                .child(div().h(10).mb(8))
                .child(div().h(10).mt(12)),
        ),
        (
            "blockParentMargin",
            div().w(100).child(div().w(100).child(div().h(10).mt(6))),
        ),
        (
            "relativeOffset",
            row()
                .size(200, 20)
                .child(div().size(30, 10).left(5).top(3))
                .child(div().size(30, 10)),
        ),
        (
            "autoMarginRow",
            row()
                .size(200, 20)
                .child(div().size(30, 10).ml(auto()))
                .child(div().size(30, 10)),
        ),
        (
            "growStopsAtMax",
            row()
                .size(300, 40)
                .child(div().grow(1).max_w(80).h(40))
                .child(div().grow(1).h(40)),
        ),
        (
            "shrinkStopsAtMin",
            row()
                .size(100, 20)
                .child(div().size(80, 20).min_w(70))
                .child(div().size(80, 20)),
        ),
        (
            "ownLimits",
            column()
                .w(100)
                .child(div().min_h(30))
                .child(div().max_w(40).h(5)),
        ),
        (
            "wrapLines",
            row()
                .w(100)
                .flex_wrap()
                .gap(4)
                .child(div().size(40, 10))
                .child(div().size(40, 12))
                .child(div().size(40, 10)),
        ),
        (
            "wrapStretchesLines",
            row()
                .size(100, 100)
                .flex_wrap()
                .child(div().w(60))
                .child(div().size(60, 10)),
        ),
        (
            "wrapCentersInLines",
            row()
                .size(100, 100)
                .flex_wrap()
                .items_center()
                .child(div().size(60, 20))
                .child(div().size(60, 10)),
        ),
        (
            "gridColumns",
            grid().w(200).grid_cols(3).gap(10).children([
                div().h(20),
                div().h(30),
                div().h(10),
                div().h(5),
            ]),
        ),
        (
            "gridSizesToContent",
            grid().grid_cols(2).children([
                div().size(30, 10),
                div().size(50, 20),
                div().size(10, 10),
            ]),
        ),
        (
            "gridOneColumn",
            grid().w(100).child(div().h(10)).child(div().h(20)),
        ),
        (
            "gridRows",
            grid()
                .size(100, 100)
                .grid_cols(2)
                .grid_rows(2)
                .children([div(), div().h(10), div()]),
        ),
        (
            "gridAlignSelf",
            grid()
                .size(100, 40)
                .grid_cols(2)
                .child(div().size(10, 10).self_center())
                .child(div()),
        ),
        (
            "percentSizes",
            row()
                .size(200, 50)
                .child(div().w(relative(0.25)).h(relative(0.5)))
                .child(div().size(10, 10)),
        ),
        (
            "percentAbsolute",
            div().size(200, 100).child(
                div()
                    .absolute()
                    .left(relative(0.1))
                    .top(relative(0.5))
                    .w(relative(0.25))
                    .h(10),
            ),
        ),
        (
            "stackOverlays",
            stack().w(100).child(div().h(10)).child(div().size(30, 20)),
        ),
        (
            "stagePosition",
            div().size(300, 200).child(
                panel()
                    .at(50, 40)
                    .size(100, 60)
                    .child(div().at(60, 50).size(10, 10))
                    .child(div().h(5)),
            ),
        ),
        (
            "fixedPosition",
            div().size(300, 200).child(
                panel()
                    .fixed()
                    .left(50)
                    .top(40)
                    .size(100, 60)
                    .child(div().fixed().left(60).top(50).size(10, 10))
                    .child(div().h(5)),
            ),
        ),
        (
            "transforms",
            row()
                .size(100, 20)
                .child(
                    div()
                        .size(10, 10)
                        .scale(2)
                        .origin(0, 0)
                        .hover(|s| s.translate(3, 4)),
                )
                .child(
                    div()
                        .size(40, 20)
                        .p(4)
                        .scale(0.5)
                        .child(div().w(relative(0.5)).h(6)),
                )
                .child(div().size(10, 10)),
        ),
        (
            "transformOrigins",
            row()
                .size(200, 40)
                .child(
                    div()
                        .size(40, 20)
                        .rotate(90)
                        .origin(0, 0)
                        .hover(|s| s.rotate(180))
                        .active(|s| s.origin(0.5, 0.5))
                        .child(div().size(10, 6)),
                )
                .child(
                    div()
                        .size(40, 20)
                        .transform(|t| t.translate(relative(0.5), 5).scale_xy(2, 0.5).rotate(-90))
                        .origin(1, 0.25),
                )
                .child(div().size(40, 20).rotate(450).scale(0.5).origin(1, 0.5)),
        ),
        (
            "transformOrder",
            row()
                .size(200, 40)
                .child(div().size(40, 20).transform(|t| {
                    t.rotate(90)
                        .translate(10, relative(0.25))
                        .translate(relative(-0.5), 0)
                }))
                .child(
                    div()
                        .size(40, 20)
                        .transform(|t| {
                            t.scale_xy(2, 0.5)
                                .translate(10, 4)
                                .rotate(90)
                                .scale_xy(3, 1)
                                .translate(0, relative(0.5))
                        })
                        .origin(0, 0),
                )
                .child(
                    div()
                        .size(40, 20)
                        .translate(5, 0)
                        .rotate(-90)
                        .scale_xy(2, 3)
                        .transform(|t| t.translate(4, 1).rotate(30).scale(0.5)),
                )
                .child(
                    div()
                        .size(40, 20)
                        .transform(|t| t.rotate(30).translate(8, 6))
                        .hover(|s| s.transform(|t| t))
                        .active(|s| s.translate(1, 2)),
                ),
        ),
        (
            "rotateKeepsStackingContext",
            div().size(10, 10).rotate(45).z_index(2),
        ),
        ("emptyBoxTakesPadding", column().w(100).child(div().p(4))),
        (
            "scrollStacksBlocks",
            scroll()
                .size(100, 30)
                .child(div().h(20))
                .child(div().h(20).mt(4)),
        ),
        (
            "compositeFallbackId",
            row()
                .size(100, 20)
                .child(slider(0, [("Low", "low"), ("High", "high")])),
        ),
        (
            "flexDirectionReverse",
            div()
                .size(120, 20)
                .flex_row_reverse()
                .gap(10)
                .child(div().size(30, 20))
                .child(div().size(20, 20)),
        ),
        (
            "flexColumnOnBox",
            div()
                .w(100)
                .flex_col()
                .gap(6)
                .child(div().h(12))
                .child(div().h(18)),
        ),
        (
            "wrapReverseAlignContent",
            row()
                .size(100, 100)
                .flex_wrap_reverse()
                .content_between()
                .child(div().size(60, 20))
                .child(div().size(60, 10)),
        ),
        (
            "flexShorthand",
            row()
                .size(200, 20)
                .child(div().flex_1().h(20))
                .child(div().size(40, 20).flex_none())
                .child(div().size(20, 20).flex_auto()),
        ),
        (
            "aspectRatioBox",
            column()
                .w(160)
                .gap(4)
                .child(div().aspect_ratio(16.0 / 9.0))
                .child(div().w(80).p(10).border_box().aspect_ratio(2.0)),
        ),
        (
            "negativeMargins",
            row()
                .size(100, 20)
                .child(div().size(40, 20))
                .child(div().size(40, 20).ml(-10)),
        ),
        (
            "percentPaddingAndMargin",
            div().w(200).child(
                div()
                    .h(20)
                    .px(relative(0.1))
                    .py(relative(0.05))
                    .mx(relative(0.1))
                    .my(relative(0.05)),
            ),
        ),
        (
            "translatePercentCenter",
            div().size(200, 100).child(
                div()
                    .absolute()
                    .left(relative(0.5))
                    .top(relative(0.5))
                    .size(60, 30)
                    .translate(relative(-0.5), relative(-0.5)),
            ),
        ),
        (
            "gridMixedTracksAndSpan",
            grid()
                .w(200)
                .col_track(50)
                .col_track(fr(1))
                .col_track(fr(2))
                .grid_auto_rows(20)
                .gap_x(10)
                .gap_y(6)
                .child(div().h(20))
                .child(div().col_span(2))
                .child(div().grid_col(1, -1).w(80).justify_self_center()),
        ),
        (
            "gridMinmaxAndDense",
            grid()
                .w(180)
                .col_track(minmax(80, fr(1)))
                .col_track(fr(1))
                .grid_flow_row_dense()
                .gap(10)
                .child(div().col_start(2).h(16))
                .child(div().h(16)),
        ),
    ]
}

fn viewport_trees() -> Vec<(&'static str, Element)> {
    vec![
        ("viewportFillsWidth", column().child(t("a"))),
        ("viewportPercent", div().w(relative(0.5)).h(relative(0.25))),
    ]
}

#[test]
fn rust_and_tsx_resolve_identical_layouts() {
    let expected: BTreeMap<String, Surface> =
        serde_json::from_str(include_str!("../../test/fixtures/layout.json")).unwrap();
    let mut seen = 0;
    let cases = trees()
        .into_iter()
        .chain(overlay_trees())
        .chain(list_trees())
        .map(|(name, tree)| (name, tree.compile().unwrap()))
        .chain(
            viewport_trees()
                .into_iter()
                .map(|(name, tree)| (name, tree.compile_in(300, 200).unwrap())),
        );
    for (name, rust) in cases {
        seen += 1;
        assert_eq!(
            serde_json::to_value(&rust).unwrap(),
            serde_json::to_value(&expected[name]).unwrap(),
            "{name} differs between Rust and TSX"
        );
    }
    assert_eq!(seen, expected.len(), "every TSX case has a Rust twin");
}

#[test]
fn overlay_edges_and_hits_stay_inside_the_stage() {
    let stage = (320, 180);
    let bounds = |overlay: Overlay| {
        let view = overlay.into_element().compile().unwrap();
        let rect = view.client_rect("layer-panel").unwrap();
        for id in ["layer-panel", "layer-backdrop"] {
            assert!(view.node(id).unwrap().style.background_color.is_none());
        }
        assert!(view.node("layer-panel").unwrap().clip_children);
        assert_eq!(
            view.pointer_target(rect.x + 1., rect.y + 1., |_| false)
                .unwrap()
                .id,
            "layer-panel"
        );
        (rect.x, rect.y, rect.width, rect.height)
    };
    for (edge, size, expected) in [
        (DrawerSide::Left, 60, (0., 0., 60., 180.)),
        (DrawerSide::Right, 60, (260., 0., 60., 180.)),
        (DrawerSide::Top, 40, (0., 0., 320., 40.)),
        (DrawerSide::Bottom, 40, (0., 140., 320., 40.)),
        (DrawerSide::Bottom, 400, (0., 0., 320., 180.)),
    ] {
        assert_eq!(
            bounds(drawer("layer", stage, edge, size, "close")),
            expected
        );
    }
    assert_eq!(
        bounds(dialog("layer", stage, (400, 100), "close")),
        (0., 40., 320., 100.)
    );
    for (x, y, height, expected) in [
        (25., 10., 20., (25., 30., 90., 60.)),
        (310., 150., 0., (230., 90., 90., 60.)),
        (-100., -15., 0., (0., 0., 90., 60.)),
        (400., 290., 0., (230., 120., 90., 60.)),
    ] {
        let anchor = quaui::UiSurfaceNodeRect {
            x,
            y,
            height,
            width: 0.,
        };
        assert_eq!(
            bounds(popup("layer", stage, anchor, (90, 60), "close")),
            expected
        );
    }
}

#[test]
fn overlay_slots_keep_pointer_and_focus_order() {
    use quaui::focus::{Focus, Step};

    let surface = |name| {
        overlay_trees()
            .into_iter()
            .find(|(id, _)| *id == name)
            .unwrap()
            .1
            .compile()
            .unwrap()
    };
    let dialog = surface("dialogSlots");
    let mut focus = Focus::new();
    focus.commit(&dialog);
    assert_eq!(focus.current(), Some("body"));
    assert_eq!(focus.order(|_| true), ["dismiss", "body", "save"]);
    focus.step(Step::Previous);
    assert_eq!(focus.current(), Some("dismiss"));
    let hit = |x, y| dialog.pointer_target(x, y, |_| false).unwrap();
    assert_eq!(
        hit(230., 48.).intent.as_ref(),
        Some(focus.dismiss().unwrap().1)
    );
    assert_eq!(hit(255., 160.).id, "edit-panel");
    assert_eq!(hit(265., 160.).id, "edit-backdrop");

    let drawer = surface("drawer");
    focus.commit(&drawer);
    let icon = drawer.pointer_target(230., 12., |_| false).unwrap();
    assert_eq!(
        icon.intent.as_ref().unwrap().action.as_deref(),
        Some("confirm")
    );
    assert_eq!(focus.dismiss().unwrap().1.action.as_deref(), Some("hide"));

    let parts = surface("dialogParts");
    focus.commit(&parts);
    assert_eq!(focus.order(|_| true), ["exit", "back", "next"]);
    let hit = |x, y| parts.pointer_target(x, y, |_| false).unwrap();
    assert_eq!(
        hit(60., 50.).intent.as_ref().unwrap().action.as_deref(),
        Some("close")
    );
    assert_eq!(
        focus.dismiss().unwrap().1.action.as_deref(),
        Some("outside")
    );
    assert_eq!(
        hit(2., 2.).intent.as_ref(),
        Some(focus.dismiss().unwrap().1)
    );
}

#[test]
fn lists_keep_scroll_extent_and_global_hit_targets() {
    let surface = |name| {
        list_trees()
            .into_iter()
            .find(|(id, _)| *id == name)
            .unwrap()
            .1
            .compile()
            .unwrap()
    };
    assert_eq!(
        surface("list")
            .scroll_metrics("List:4")
            .unwrap()
            .max_scroll_y,
        20.
    );
    let list = surface("virtualList");
    let metrics = list.scroll_metrics("feed").unwrap();
    assert_eq!(
        (
            metrics.scroll_y,
            metrics.content_height,
            metrics.max_scroll_y
        ),
        (205., 200_000., 199_955.)
    );
    let hit = |y| list.pointer_target(8., y, |_| false);
    assert_eq!(hit(2.).unwrap().id, "feed:item:10");
    assert_eq!(hit(44.).unwrap().id, "feed:item:12");
    assert!(hit(45.).is_none());
    let a = hit(2.).unwrap().accessibility.as_ref().unwrap();
    assert_eq!((a.pos_in_set, a.set_size), (Some(11), Some(10_000)));
    assert_eq!(
        surface("virtualEnd")
            .pointer_target(12., 29., |_| false)
            .unwrap()
            .id,
        "file-4"
    );
}

#[test]
fn list_window_limits_work_after_scrolling_and_resizing() {
    assert_eq!(ListWindow::new(100_000, 20, 40, 200.5).range(), 8..15);
    assert_eq!(ListWindow::new(100_000, 20, 40, -5).range(), 0..4);
    assert_eq!(ListWindow::new(6, 20, 40, 1_000).range(), 2..6);
    assert!(ListWindow::new(0, 20, 40, 20).range().is_empty());
    assert!(ListWindow::new(100, 0, 40, 20).range().is_empty());
    assert!(ListWindow::new(100, f64::NAN, 40, 20).range().is_empty());
    assert!(ListWindow::new(100, 20, 0, 20).range().is_empty());
}
