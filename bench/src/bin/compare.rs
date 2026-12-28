//! `cargo run --release --bin compare [-- --quick] [-- --json results.json]`
//!
//! Each case runs warm-up frames, then times individual frames and reports
//! the median and 95th percentile. Both frameworks run single-threaded on the
//! CPU and stop before GPU submission.
use gpui::{point, px, size, ScrollHandle, TestAppContext, UniformListScrollHandle};
use quaui::action;
use quaui::renderer::PreparedSurface;
use quaui_bench::gpui_scenes::{DashboardView, ListView, UniformListView};
use quaui_bench::host::{path_to, set_scroll, Frame, Rect};
use quaui_bench::scenes::*;
use quaui_bench::virtual_list::VirtualList;
use std::hint::black_box;
use std::time::{Duration, Instant};

struct Sample {
    case: String,
    framework: &'static str,
    median_us: f64,
    p95_us: f64,
    frames: usize,
}

fn measure(
    case: &str,
    framework: &'static str,
    budget: Duration,
    mut frame: impl FnMut(usize),
) -> Sample {
    let warmup = Instant::now();
    let mut i = 0;
    while i < 5 || (warmup.elapsed() < budget / 5 && i < 200) {
        frame(i);
        i += 1;
    }
    let mut times = Vec::new();
    let start = Instant::now();
    while times.len() < 10 || (start.elapsed() < budget && times.len() < 2000) {
        let t = Instant::now();
        frame(i);
        times.push(t.elapsed());
        i += 1;
    }
    times.sort();
    let us = |d: Duration| d.as_secs_f64() * 1e6;
    let sample = Sample {
        case: case.into(),
        framework,
        median_us: us(times[times.len() / 2]),
        p95_us: us(times[(times.len() * 95 / 100).min(times.len() - 1)]),
        frames: times.len(),
    };
    eprintln!(
        "  {:<44} {:<16} median {:>10.1} µs   p95 {:>10.1} µs  ({} frames)",
        sample.case, framework, sample.median_us, sample.p95_us, sample.frames
    );
    sample
}

/// Scroll positions that sweep the whole list and back, a wheel's worth per frame.
fn scroll_y(i: usize, rows: usize) -> f64 {
    let max = (rows as f64 * ROW as f64 - (LIST_H as f64 - 2.0)).max(0.0);
    let step = 120.0 * i as f64;
    let span = 2.0 * max.max(1.0);
    let t = step % span;
    if t > max {
        span - t
    } else {
        t
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let quick = args.iter().any(|a| a == "--quick");
    let json = args
        .iter()
        .position(|a| a == "--json")
        .and_then(|i| args.get(i + 1))
        .cloned();
    let budget = Duration::from_millis(if quick { 300 } else { 1500 });
    let stage = Rect {
        x: 0.0,
        y: 0.0,
        w: WIDTH,
        h: HEIGHT,
    };
    let mut samples = Vec::new();

    for rows in [1_000usize, 10_000] {
        let case = |what: &str| format!("list {rows} rows: {what}");
        eprintln!("list, {rows} rows ({} nodes)", 5 * rows + 6);

        // QuaUI: author, lay out, resolve paint order and paint, as after a state change.
        samples.push(measure(
            &case("full rebuild frame"),
            "QuaUI",
            budget,
            |_| {
                let surface = PreparedSurface::new(list_surface(rows));
                black_box(Frame::build_visible(&surface, None, stage).items.len());
            },
        ));
        samples.push(measure(
            &case("layout only (compile)"),
            "QuaUI",
            budget,
            |_| {
                black_box(list_surface(rows));
            },
        ));
        // QuaUI: the host owns the offset; scrolling repaints the resolved tree.
        let mut surface = PreparedSurface::new(list_surface(rows));
        samples.push(measure(&case("scroll frame"), "QuaUI", budget, |i| {
            surface.set_scroll_offset("list", 0.0, scroll_y(i, rows));
            black_box(Frame::build_visible(&surface, None, stage).items.len());
        }));
        let hover = |i: usize| format!("Button:open-{}", i % 12);
        surface.set_scroll_offset("list", 0.0, 0.0);
        samples.push(measure(&case("hover frame"), "QuaUI", budget, |i| {
            let id = hover(i);
            black_box(Frame::build_visible(&surface, Some(&id), stage).items.len());
        }));
        // Without the prepared plan: order resolved and every node visited per frame.
        let mut plain = list_surface(rows);
        let path = path_to(&plain, "list").expect("scroll node");
        samples.push(measure(
            &case("scroll frame, unprepared"),
            "QuaUI",
            budget,
            |i| {
                set_scroll(&mut plain, &path, scroll_y(i, rows));
                black_box(Frame::build(&plain, None, stage).items.len());
            },
        ));

        // GPUI: a plain scrolling div holding every row.
        {
            let mut cx = TestAppContext::single();
            let handle = ScrollHandle::new();
            let scroll = handle.clone();
            let (_view, vcx) = cx.add_window_view(move |_, _| ListView {
                rows,
                scroll,
                opened: None,
            });
            vcx.simulate_resize(size(px(WIDTH), px(HEIGHT)));
            vcx.update(|w, cx| w.draw(cx).clear(cx));
            samples.push(measure(
                &case("full rebuild frame"),
                "GPUI div",
                budget,
                |_| {
                    vcx.update(|w, cx| w.draw(cx).clear(cx));
                },
            ));
            samples.push(measure(&case("scroll frame"), "GPUI div", budget, |i| {
                handle.set_offset(point(px(0.), px(-scroll_y(i, rows) as f32)));
                vcx.update(|w, cx| w.draw(cx).clear(cx));
            }));
            cx.quit();
        }
        // GPUI: the virtualized list, which only builds visible rows.
        {
            let mut cx = TestAppContext::single();
            let handle = UniformListScrollHandle::new();
            let scroll = handle.clone();
            let (_view, vcx) = cx.add_window_view(move |_, _| UniformListView {
                rows,
                scroll,
                opened: None,
            });
            vcx.simulate_resize(size(px(WIDTH), px(HEIGHT)));
            vcx.update(|w, cx| w.draw(cx).clear(cx));
            samples.push(measure(
                &case("full rebuild frame"),
                "GPUI uniform",
                budget,
                |_| {
                    vcx.update(|w, cx| w.draw(cx).clear(cx));
                },
            ));
            samples.push(measure(
                &case("scroll frame"),
                "GPUI uniform",
                budget,
                |i| {
                    handle
                        .0
                        .borrow()
                        .base_handle
                        .set_offset(point(px(0.), px(-scroll_y(i, rows) as f32)));
                    vcx.update(|w, cx| w.draw(cx).clear(cx));
                },
            ));
            cx.quit();
        }
    }

    // An application-written virtual list: each scroll intent recompiles
    // only the rows near the viewport, then the host prepares and paints.
    for rows in [10_000usize, 1_000_000] {
        let case = |what: &str| format!("virtual list {rows} rows: {what}");
        eprintln!("virtual list, {rows} rows");
        let mut list = VirtualList::new(rows);
        let first = list.surface();
        drop(first);
        samples.push(measure(
            &case("full rebuild frame"),
            "QuaUI",
            budget,
            |_| {
                let surface = PreparedSurface::new(list.surface());
                black_box(Frame::build_visible(&surface, None, stage).items.len());
            },
        ));
        samples.push(measure(&case("scroll frame"), "QuaUI", budget, |i| {
            let intent = action("list-scrolled").with_scroll(0.0, scroll_y(i, rows));
            list.update(&intent);
            let surface = PreparedSurface::new(list.surface());
            black_box(Frame::build_visible(&surface, None, stage).items.len());
        }));
        let mut cx = TestAppContext::single();
        let handle = UniformListScrollHandle::new();
        let scroll = handle.clone();
        let (_view, vcx) = cx.add_window_view(move |_, _| UniformListView {
            rows,
            scroll,
            opened: None,
        });
        vcx.simulate_resize(size(px(WIDTH), px(HEIGHT)));
        vcx.update(|w, cx| w.draw(cx).clear(cx));
        samples.push(measure(
            &case("scroll frame"),
            "GPUI uniform",
            budget,
            |i| {
                handle
                    .0
                    .borrow()
                    .base_handle
                    .set_offset(point(px(0.), px(-scroll_y(i, rows) as f32)));
                vcx.update(|w, cx| w.draw(cx).clear(cx));
            },
        ));
        cx.quit();
    }

    let rows = 200;
    let case = |what: &str| format!("dashboard {} cards: {what}", rows * CARDS_PER_ROW);
    eprintln!(
        "dashboard, {} cards ({} nodes)",
        rows * CARDS_PER_ROW,
        rows * (1 + 8 * CARDS_PER_ROW) + 1
    );
    samples.push(measure(
        &case("full rebuild frame"),
        "QuaUI",
        budget,
        |_| {
            let surface = PreparedSurface::new(dashboard_surface(rows));
            black_box(Frame::build_visible(&surface, None, stage).items.len());
        },
    ));
    let surface = PreparedSurface::new(dashboard_surface(rows));
    samples.push(measure(&case("hover frame"), "QuaUI", budget, |i| {
        let id = format!("Button:open-{}-{}", i % 4, i % 5);
        black_box(Frame::build_visible(&surface, Some(&id), stage).items.len());
    }));
    {
        let mut cx = TestAppContext::single();
        let (_view, vcx) = cx.add_window_view(move |_, _| DashboardView {
            rows,
            clicked: None,
        });
        vcx.simulate_resize(size(px(WIDTH), px(HEIGHT)));
        vcx.update(|w, cx| w.draw(cx).clear(cx));
        samples.push(measure(
            &case("full rebuild frame"),
            "GPUI div",
            budget,
            |_| {
                vcx.update(|w, cx| w.draw(cx).clear(cx));
            },
        ));
        cx.quit();
    }

    println!("\n| case | framework | median µs | p95 µs |\n| --- | --- | ---: | ---: |");
    for s in &samples {
        println!(
            "| {} | {} | {:.1} | {:.1} |",
            s.case, s.framework, s.median_us, s.p95_us
        );
    }
    if let Some(path) = json {
        let rows: Vec<_> = samples
            .iter()
            .map(|s| serde_json::json!({"case": s.case, "framework": s.framework, "medianUs": s.median_us, "p95Us": s.p95_us, "frames": s.frames}))
            .collect();
        std::fs::write(&path, serde_json::to_string_pretty(&rows).unwrap()).expect("write results");
        eprintln!("wrote {path}");
    }
}
