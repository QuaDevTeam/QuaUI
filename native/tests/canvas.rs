use quaui::canvas::{canvas_bounds, flatten_path, hit_test};
use quaui::prelude::*;
use quaui::renderer::{NativePaintHost, PaintNode, PreparedSurface};
use quaui::UiSurfaceNodeRect as Rect;

#[derive(Default)]
struct CaptureHost {
    visited: Vec<(String, usize, Option<u64>, usize)>,
}

impl NativePaintHost for CaptureHost {
    type Clip = ();
    type Mark = ();

    fn clip(&self, _: Rect) {}

    fn paint(&mut self, entry: &PaintNode<'_, ()>) {
        let rev = entry.node.canvas.as_ref().map(|c| c.revision);
        let cmd_count = entry.node.canvas.as_ref().map_or(0, |c| c.commands.len());
        self.visited
            .push((entry.node.id.clone(), entry.span.start, rev, cmd_count));
    }
}

#[test]
fn prepared_surface_updates_canvas_and_shaders_in_place_without_relayout() {
    let surface = column()
        .id("root")
        .size(300, 200)
        .child(
            canvas()
                .id("chart")
                .size(200, 120)
                .view_box(0.0, 0.0, 100.0, 60.0)
                .draw(|c| {
                    c.fill_rect(10.0, 10.0, 20.0, 40.0, "#38bdf8").hit("bar-a");
                }),
        )
        .child(
            div().id("scope").size(200, 60).shader(
                LayerShader::new("fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }")
                    .with_progress(0.1)
                    .with_data(vec![0.0, 0.5, 1.0]),
            ),
        )
        .compile()
        .unwrap();

    let mut prepared = PreparedSurface::new(surface);
    assert_eq!(prepared.canvas_revision("chart"), Some(0));
    assert_eq!(prepared.canvas_hit_test("chart", 40.0, 60.0), Some("bar-a"));
    assert!(!prepared.set_canvas("missing", CanvasDrawing::default()));

    let mut initial_host = CaptureHost::default();
    prepared.paint(&mut initial_host);
    let initial_ranks: Vec<_> = initial_host
        .visited
        .iter()
        .map(|(id, rank, _, _)| (id.clone(), *rank))
        .collect();

    // Update canvas via builder closure; view_box is preserved and revision auto-bumps.
    assert!(prepared.update_canvas("chart", |c| {
        c.fill_rect(10.0, 10.0, 20.0, 40.0, "#38bdf8").hit("bar-a");
        c.fill_rect(50.0, 5.0, 20.0, 50.0, "#f43f5e").hit("bar-b");
    }));
    assert_eq!(prepared.canvas_revision("chart"), Some(1));
    assert_eq!(
        prepared.canvas("chart").unwrap().view_box,
        Some(Rect {
            x: 0.0,
            y: 0.0,
            width: 100.0,
            height: 60.0
        })
    );
    // In 200x120 content mapped from 100x60 view_box (2x scale), x=55..70 -> stage x=110..140.
    assert_eq!(prepared.canvas_hit_test("chart", 120.0, 50.0), Some("bar-b"));

    // Replace canvas explicitly with lower revision -> still bumps monotonically.
    let mut manual = CanvasBuilder::new();
    manual.fill_circle(50.0, 30.0, 15.0, "#22c55e").hit("dot");
    assert!(prepared.set_canvas("chart", manual.build()));
    assert_eq!(prepared.canvas_revision("chart"), Some(2));
    assert_eq!(prepared.canvas("chart").unwrap().commands.len(), 1);

    // Mutate shader data in place without layout or PaintPlan invalidation.
    assert!(prepared.update_shader("scope", 0, |s| {
        s.progress = 0.85;
        s.params = [2.0, 0.0, 0.0, 1.0];
        s.data = vec![0.1, 0.4, 0.9, 0.3];
    }));
    let shader = &prepared.shaders("scope").unwrap()[0];
    assert_eq!(shader.progress, 0.85);
    assert_eq!(shader.data, vec![0.1, 0.4, 0.9, 0.3]);

    let mut updated_host = CaptureHost::default();
    prepared.paint(&mut updated_host);
    let updated_ranks: Vec<_> = updated_host
        .visited
        .iter()
        .map(|(id, rank, _, _)| (id.clone(), *rank))
        .collect();
    assert_eq!(updated_ranks, initial_ranks);
    assert_eq!(
        updated_host
            .visited
            .iter()
            .find(|(id, ..)| id == "chart")
            .unwrap()
            .2,
        Some(2)
    );
}

#[test]
fn prepared_surface_recomputes_spans_when_shader_toggles_stacking_context() {
    // Neutral box with a high-z child lifted above a peer; attaching a shader
    // makes `group` a stacking context so `nested` stays trapped below `peer`.
    let surface = div()
        .id("root")
        .size(100, 100)
        .child(
            div()
                .id("group")
                .absolute()
                .size(50, 50)
                .child(div().id("nested").absolute().size(20, 20).z_index(10)),
        )
        .child(div().id("peer").absolute().size(50, 50).z_index(2))
        .compile()
        .unwrap();

    let mut prepared = PreparedSurface::new(surface);
    let rank_of = |p: &PreparedSurface, target: &str| {
        let mut host = CaptureHost::default();
        p.paint(&mut host);
        host.visited
            .into_iter()
            .find(|(id, ..)| id == target)
            .unwrap()
            .1
    };
    assert!(rank_of(&prepared, "nested") > rank_of(&prepared, "peer"));

    assert!(prepared.set_shaders(
        "group",
        vec![LayerShader::new(
            "fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }",
        )],
    ));
    assert!(rank_of(&prepared, "nested") < rank_of(&prepared, "peer"));

    assert!(prepared.set_shaders("group", Vec::new()));
    assert!(rank_of(&prepared, "nested") > rank_of(&prepared, "peer"));
}

#[test]
fn canvas_hits_follow_the_shared_scale_cases() {
    #[derive(serde::Deserialize)]
    struct Case {
        name: String,
        canvas: CanvasDrawing,
        bounds: Option<Rect>,
        hits: Vec<(f64, f64, Option<String>)>,
    }
    let cases: Vec<Case> =
        serde_json::from_str(include_str!("../../test/fixtures/canvas-hit.json")).unwrap();
    let content = Rect {
        x: 0.0,
        y: 0.0,
        width: 100.0,
        height: 100.0,
    };
    for case in cases {
        if let Some(expected) = case.bounds {
            assert_eq!(
                canvas_bounds(&case.canvas, content),
                Some(expected),
                "{}",
                case.name
            );
        }
        for (x, y, expected) in case.hits {
            assert_eq!(
                hit_test(&case.canvas, content, x, y),
                expected.as_deref(),
                "{} at ({x}, {y})",
                case.name,
            );
        }
    }
}

#[test]
fn canvas_hit_test_respects_shapes_order_transforms_clips_and_scroll() {
    let drawing = {
        let mut c = CanvasBuilder::new();
        // Base rounded rect
        c.rect(
            10.0,
            10.0,
            80.0,
            60.0,
            12.0,
            Some("#334155".into()),
            None,
        )
        .hit("base-rect");
        // Overlapping circle painted above rect
        c.fill_circle(50.0, 40.0, 15.0, "#38bdf8").hit("top-circle");
        // Donut slice (right half, inner_radius 20, outer 40)
        c.arc(
            150.0,
            50.0,
            40.0,
            20.0,
            -90.0,
            90.0,
            false,
            Some("#22c55e".into()),
            None,
        )
        .hit("donut-right");
        // Line with stroke width 6
        c.line(10.0, 90.0, 90.0, 90.0, CanvasStroke::new("#f59e0b", 6.0))
            .hit("hline");
        // Transformed and clipped shape
        c.save()
            .clip_rect(100.0, 100.0, 40.0, 40.0)
            .translate(100.0, 100.0)
            .fill_rect(0.0, 0.0, 80.0, 40.0, "#ec4899")
            .hit("clipped-bar")
            .restore();
        // Cubic curve closed path
        c.path(
            |p| {
                p.move_to(10.0, 120.0)
                    .cubic_to(30.0, 100.0, 50.0, 100.0, 70.0, 120.0)
                    .line_to(70.0, 150.0)
                    .line_to(10.0, 150.0)
                    .close();
            },
            Some("#8b5cf6".into()),
            None,
        )
        .hit("wave-area");
        c.build()
    };

    let content = Rect {
        x: 0.0,
        y: 0.0,
        width: 220.0,
        height: 180.0,
    };
    // Reverse paint order: circle wins over underlying rect at (50, 40).
    assert_eq!(hit_test(&drawing, content, 50.0, 40.0), Some("top-circle"));
    assert_eq!(hit_test(&drawing, content, 20.0, 20.0), Some("base-rect"));
    // Outside rounded corner of base-rect (top-left corner (10.5, 10.5) is outside r=12 arc).
    assert_eq!(hit_test(&drawing, content, 10.5, 10.5), None);
    // Donut hole misses; donut ring hits; left side misses.
    assert_eq!(hit_test(&drawing, content, 150.0, 50.0), None);
    assert_eq!(hit_test(&drawing, content, 180.0, 50.0), Some("donut-right"));
    assert_eq!(hit_test(&drawing, content, 120.0, 50.0), None);
    // Line stroke hit.
    assert_eq!(hit_test(&drawing, content, 50.0, 92.0), Some("hline"));
    // Clipped bar hits inside [100..140, 100..140] and misses outside clip at x=155.
    assert_eq!(hit_test(&drawing, content, 120.0, 120.0), Some("clipped-bar"));
    assert_eq!(hit_test(&drawing, content, 155.0, 120.0), None);
    // Curved path fill hit.
    assert_eq!(hit_test(&drawing, content, 40.0, 130.0), Some("wave-area"));

    // Bounds & path flattening sanity check.
    let bounds = canvas_bounds(&drawing, content).unwrap();
    assert!(bounds.width >= 170.0 && bounds.height >= 140.0);
    let flat = flatten_path(&[
        PathCommand::MoveTo { x: 0.0, y: 0.0 },
        PathCommand::QuadTo {
            cx: 10.0,
            cy: 20.0,
            x: 20.0,
            y: 0.0,
        },
        PathCommand::Close,
    ]);
    assert_eq!(flat.len(), 1);
    assert!(flat[0].closed);
    assert_eq!(flat[0].points.len(), 17);

    // Scroll offset integration via PreparedSurface::canvas_hit_test.
    let scrolled = scroll()
        .id("scroller")
        .size(220, 180)
        .scroll_y(40.0)
        .child(
            canvas()
                .id("plot")
                .absolute()
                .left(0)
                .top(0)
                .size(220, 260)
                .canvas_drawing(drawing),
        )
        .compile()
        .unwrap();
    let mut prepared = PreparedSurface::new(scrolled);
    // Circle at y=40 shifts to stage y=0 after scroll_y=40.
    assert_eq!(prepared.canvas_hit_test("plot", 50.0, 5.0), Some("top-circle"));
    prepared.set_scroll_offset("scroller", 0.0, 0.0);
    assert_eq!(prepared.canvas_hit_test("plot", 50.0, 40.0), Some("top-circle"));
}
