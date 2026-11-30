//! Each probe in `bench/web/probes.tsx`, built with the Rust API. The test
//! compares box geometry (bounds, visibility and resolved padding) and fails
//! when a probe outside `KNOWN_GAPS` differs, or when a known gap starts
//! matching so the list can shrink. Run with `--nocapture` for the report.
use quaui::prelude::*;
use quaui::{Surface, UiSurfaceNodeProjection as Node};
use std::collections::BTreeMap;

/// Probes where TSX and Rust resolve different geometry today, each with a
/// note on which side matches Chromium. Empty: every probe agrees.
const KNOWN_GAPS: &[&str] = &[];

fn b() -> Element {
    div()
}

fn probes() -> BTreeMap<&'static str, Element> {
    let mut p = BTreeMap::new();
    p.insert(
        "grow",
        row()
            .id("probe")
            .size(300, 40)
            .child(b().size(50, 40))
            .child(b().flex_grow().h(40))
            .child(b().size(50, 40)),
    );
    p.insert(
        "grow-basis-0",
        row()
            .id("probe")
            .size(300, 40)
            .child(b().flex_grow().flex_basis(0).size(100, 40))
            .child(b().flex_grow().flex_basis(0).h(40)),
    );
    p.insert(
        "grow-max",
        row()
            .id("probe")
            .size(300, 40)
            .child(b().flex_grow().max_w(80).h(40))
            .child(b().flex_grow().h(40)),
    );
    p.insert(
        "shrink",
        row()
            .id("probe")
            .size(100, 20)
            .child(b().size(80, 20))
            .child(b().size(80, 20)),
    );
    p.insert(
        "shrink-min",
        row()
            .id("probe")
            .size(100, 20)
            .child(b().size(80, 20).min_w(70))
            .child(b().size(80, 20)),
    );
    p.insert(
        "shrink-none",
        row()
            .id("probe")
            .size(100, 20)
            .child(b().size(80, 20).flex_shrink_0())
            .child(b().size(80, 20)),
    );
    p.insert(
        "justify-between",
        row()
            .id("probe")
            .size(300, 40)
            .justify_between()
            .children((0..3).map(|_| b().size(50, 40))),
    );
    p.insert(
        "justify-around",
        row()
            .id("probe")
            .size(300, 40)
            .justify_around()
            .children((0..2).map(|_| b().size(50, 40))),
    );
    p.insert(
        "justify-center-gap",
        row()
            .id("probe")
            .size(300, 40)
            .justify_center()
            .gap(10)
            .children((0..2).map(|_| b().size(50, 40))),
    );
    p.insert(
        "align-end",
        row()
            .id("probe")
            .size(300, 100)
            .items_end()
            .child(b().size(50, 20))
            .child(b().size(50, 40)),
    );
    p.insert(
        "stretch-column",
        column().id("probe").size(200, 100).child(b().h(20)),
    );
    p.insert(
        "stretch-row",
        row().id("probe").size(200, 100).child(b().w(20)),
    );
    p.insert(
        "content-column",
        column()
            .id("probe")
            .w(200)
            .gap(4)
            .children((0..3).map(|_| b().size(200, 20))),
    );
    p.insert(
        "content-row-in-column",
        column()
            .id("probe")
            .size(300, 200)
            .child(row().gap(10).children((0..2).map(|_| b().size(40, 30)))),
    );
    p.insert(
        "margins",
        column()
            .id("probe")
            .size(300, 200)
            .child(b().size(100, 20).m(10))
            .child(b().size(100, 20).ml(30)),
    );
    p.insert(
        "padding-border-content-box",
        column()
            .id("probe")
            .size(300, 200)
            .child(b().size(100, 40).p(10).border(2)),
    );
    p.insert(
        "border-box",
        column()
            .id("probe")
            .size(300, 200)
            .child(b().size(100, 40).p(10).border_box()),
    );
    p.insert(
        "absolute-right-bottom",
        div()
            .id("probe")
            .size(300, 200)
            .child(b().absolute().right(10).bottom(20).size(50, 30)),
    );
    p.insert(
        "absolute-left-right",
        div()
            .id("probe")
            .size(300, 200)
            .child(b().absolute().left(10).right(10).top(0).h(20)),
    );
    p.insert(
        "scroll-flow",
        scroll()
            .id("probe")
            .size(200, 100)
            .children((0..3).map(|_| b().size(200, 50))),
    );
    p.insert(
        "display-none",
        row()
            .id("probe")
            .size(300, 40)
            .child(b().size(50, 40).hidden())
            .child(b().size(50, 40)),
    );
    p.insert(
        "nested-grow-stretch",
        row()
            .id("probe")
            .size(300, 40)
            .child(b().size(50, 40))
            .child(column().flex_grow().h(40).child(b().h(10))),
    );
    p.insert(
        "wrap",
        row()
            .id("probe")
            .size(100, 60)
            .flex_wrap()
            .children((0..3).map(|_| b().size(40, 20))),
    );
    p.insert(
        "percent-width",
        row()
            .id("probe")
            .size(300, 40)
            .child(b().w(relative(0.5)).h(40))
            .child(b().flex_grow().h(40)),
    );
    p.insert(
        "grid-2-cols",
        grid()
            .id("probe")
            .grid_cols(2)
            .gap(10)
            .size(210, 100)
            .children((0..3).map(|_| b())),
    );
    p.insert(
        "margin-auto",
        row()
            .id("probe")
            .size(300, 40)
            .child(b().size(50, 40).ml(auto())),
    );
    p.insert(
        "block-flow-collapse",
        div()
            .id("probe")
            .w(200)
            .child(b().h(20).mb(10))
            .child(b().h(20).mt(15)),
    );
    p.insert(
        "min-height-column",
        column()
            .id("probe")
            .w(100)
            .min_h(80)
            .child(b().size(100, 20)),
    );
    p.insert(
        "stack-overlay",
        stack()
            .id("probe")
            .size(100, 100)
            .child(b().size(50, 50))
            .child(b().size(30, 30)),
    );
    p.insert(
        "text-auto-width",
        row()
            .id("probe")
            .size(300, 40)
            .items_center()
            .child(text("Hello world").text_size(16))
            .child(b().size(20, 20)),
    );
    p
}

/// `id x y w h` for every node, in document order.
fn geometry(node: &Node, out: &mut Vec<String>) {
    let r = node.bounds;
    let pad = node
        .style
        .padding
        .map(|p| format!(" pad {} {} {} {}", p.top, p.right, p.bottom, p.left))
        .unwrap_or_default();
    out.push(format!(
        "{} {} {} {} {}{}{}",
        node.id,
        r.x,
        r.y,
        r.width,
        r.height,
        pad,
        if node.visible { "" } else { " hidden" }
    ));
    for child in &node.children {
        geometry(child, out);
    }
}

fn boxes(surface: &Surface) -> Vec<String> {
    let mut out = Vec::new();
    geometry(surface.root.as_ref().unwrap(), &mut out);
    out
}

#[test]
fn layout_probes_match_tsx() {
    let fixture: BTreeMap<String, Surface> =
        serde_json::from_str(include_str!("../fixtures/probes.json")).unwrap();
    let mut differing = Vec::new();
    let mut report = String::new();
    for (name, element) in probes() {
        let tsx = boxes(&fixture[name]);
        let rust = boxes(&element.compile().expect("probe lays out"));
        if rust != tsx {
            differing.push(name);
            report += &format!("\n{name}:\n");
            for (r, t) in rust.iter().zip(&tsx) {
                if r != t {
                    report += &format!("  rust {r}\n  tsx  {t}\n");
                }
            }
            if rust.len() != tsx.len() {
                report += &format!("  rust has {} nodes, tsx {}\n", rust.len(), tsx.len());
            }
        }
    }
    assert_eq!(
        fixture.len(),
        probes().len(),
        "every TSX probe has a Rust twin"
    );
    println!(
        "{} of {} probes match{report}",
        fixture.len() - differing.len(),
        fixture.len()
    );
    let unexpected: Vec<_> = differing
        .iter()
        .filter(|n| !KNOWN_GAPS.contains(n))
        .collect();
    let fixed: Vec<_> = KNOWN_GAPS
        .iter()
        .filter(|n| !differing.contains(n))
        .collect();
    assert!(
        unexpected.is_empty() && fixed.is_empty(),
        "new gaps {unexpected:?}, now matching {fixed:?}{report}"
    );
}
