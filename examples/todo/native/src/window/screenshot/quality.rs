use super::super::{
    scene::{Item, Quad, Rect, Scene, TextRun},
    text::{self, Line, Text},
};

use super::*;
use quaui_desktop::WindowSize;
use std::sync::Arc;

struct Frame {
    width: u32,
    pixels: Vec<u8>,
}

impl Frame {
    fn at(&self, x: u32, y: u32) -> &[u8] {
        let start = ((y * self.width + x) * 4) as usize;
        &self.pixels[start..start + 4]
    }

    fn green(&self, x: u32, y: u32) -> f64 {
        self.at(x, y)[1].into()
    }

    // What a compositor would produce by magnifying an existing low-res glyph.
    fn bilinear_green(&self, x: u32, y: u32, scale: f64) -> f64 {
        let u = (f64::from(x) + 0.5) / scale - 0.5;
        let v = (f64::from(y) + 0.5) / scale - 0.5;
        let (left, top) = (u.floor() as u32, v.floor() as u32);
        let mix = |a: f64, b: f64, t: f64| a + (b - a) * t;
        let row = |y| mix(self.green(left, y), self.green(left + 1, y), u.fract());
        mix(row(top), row(top + 1), v.fract())
    }
}

// Squared intensity differences in the title only, excluding all borders and controls.
fn title_edges(scale: f64, sample: impl Fn(u32, u32) -> f64) -> f64 {
    let mut sum = 0.0;
    for y in (24. * scale) as u32..(64. * scale) as u32 - 1 {
        for x in (24. * scale) as u32..(140. * scale) as u32 - 1 {
            let g = sample(x, y);
            sum += (g - sample(x + 1, y)).powi(2) + (g - sample(x, y + 1)).powi(2);
        }
    }
    sum
}

#[test]
fn a_still_shows_finished_transitions() {
    let options = WindowOptions::default();
    let viewport = WindowViewport::from_logical(WindowSize::new(480., 640.), 1.).unwrap();
    // The demo's clock stands still, so a running fade would never end.
    assert!(!demo(&options, viewport, None).unwrap().animating());
}

#[test]
fn minimum_stage_fits_a_task_and_keeps_label_spaces_in_the_text_face() {
    let mut model = Todos::new();
    model.update(&action("add").param("value", "Milk"));
    let surface = model.surface(quaui_todo::MIN_WIDTH, quaui_todo::MIN_HEIGHT);
    let list = surface.node("list").unwrap().bounds;
    let task = surface.node("task-1").unwrap().bounds;
    assert!(task.y > list.y && task.y + task.height < list.y + list.height);
    let mut text = Text::new().unwrap();
    for id in ["title", "clear-done", "toggle-all"] {
        let node = surface.node(id).unwrap();
        let label = node.painted_text().unwrap().0;
        let font = text.font(&node.style);
        let buffer = text.layout(&label, &font, Line::SINGLE);
        assert!(
            f64::from(text::width(&buffer)) <= node.bounds.width,
            "{id}: {font:?}"
        );
        let line = buffer.layout_runs().next().unwrap();
        let face = line.glyphs[0].font_id;
        assert!(
            line.glyphs.iter().all(|g| g.font_id == face),
            "{id}: {font:?}"
        );
    }
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn redraw_at_display_density_after_resize() {
    let options = WindowOptions {
        decorations: false,
        transparent: true,
        corner_radius: 20.,
        ..Default::default()
    };
    let viewport = |w, h, dpr| WindowViewport::from_logical(WindowSize::new(w, h), dpr).unwrap();
    let original = viewport(480., 640., 1.);
    let mut gpu = OffscreenRenderer::new(&options, original).unwrap();
    let mut host = demo(&options, original, None).unwrap();
    let mut capture = |v: WindowViewport| {
        let stats = gpu.draw(&mut host, &options, v).unwrap();
        assert!(stats.draws() <= 3, "too many draws for the demo: {stats:?}");
        let size = v.physical_size();
        assert_eq!(gpu.output.size(), (size.width, size.height));
        let pixels = gpu.output.read_pixels(&gpu.device, &gpu.queue).unwrap();
        assert_eq!(pixels.len(), size.width as usize * size.height as usize * 4);
        Frame {
            width: size.width,
            pixels,
        }
    };
    let low = capture(original);
    for scale in [1.25, 1.5, 2., 3.] {
        let frame = capture(viewport(480., 640., scale));
        assert_eq!(frame.at(0, 0)[3], 0);
        let (border, y) = ((24. * scale) as u32, (280. * scale) as u32);
        assert!(frame.at(border - 1, y)[3].abs_diff(224) <= 1);
        // A one-logical-pixel border covers exactly its physical width, including
        // antialiasing coverage of its last pixel at fractional display scales.
        let coverage: f64 = (0..4)
            .map(|i| (255. - frame.green(border + i, y)) / (255. - 223.))
            .sum();
        assert!(
            (coverage - scale).abs() < 0.1,
            "{coverage} physical pixels at {scale}x"
        );
        let ink = title_edges(scale, |x, y| frame.green(x, y));
        let enlarged = title_edges(scale, |x, y| low.bilinear_green(x, y, scale));
        assert!(
            enlarged > 0. && ink > 1.2 * enlarged,
            "glyph edge energy {ink} vs {enlarged} at {scale}x"
        );
    }
    let prior = capture(viewport(480., 640., 1.25));
    let compact = capture(viewport(300., 400., 2.));
    assert_eq!(prior.width, compact.width);
    assert_eq!(prior.pixels.len(), compact.pixels.len());
    // Same 600x800 backing, but the left list border moved from x=30 to x=24.
    assert_eq!(prior.at(24, 400)[3], 224);
    assert_eq!(compact.at(24, 400)[3], 255);
    let odd = capture(viewport(581.25, 319.5, 1.5));
    assert_eq!(odd.width, 872);
    let restored = capture(original);
    assert!(
        restored.pixels == low.pixels,
        "the restored frame differs from a fresh frame"
    );
    assert!(gpu.output.resize(&gpu.device, 0, 100).is_err());
    assert_eq!(gpu.output.size(), (480, 640));
}

fn solid(rect: Rect, fill: [f32; 4], clip: Rect) -> Item {
    Item::Quad(Quad::solid(rect, fill, clip))
}

fn capture_scene(
    gpu: &mut OffscreenRenderer,
    fonts: &mut glyphon::FontSystem,
    scene: &Scene,
    scale: f32,
) -> (DrawStats, Frame) {
    let size = gpu.output.size();
    let view = gpu.output.view.clone();
    let target = || FrameTarget {
        view: &view,
        size,
        scale,
        clear: wgpu::Color::TRANSPARENT,
    };
    gpu.renderer
        .render_in_order(&gpu.device, &gpu.queue, fonts, scene, target())
        .unwrap();
    let reference = gpu.output.read_pixels(&gpu.device, &gpu.queue).unwrap();
    let stats = gpu
        .renderer
        .render(&gpu.device, &gpu.queue, fonts, scene, target())
        .unwrap();
    let pixels = gpu.output.read_pixels(&gpu.device, &gpu.queue).unwrap();
    assert_eq!(reference.len(), pixels.len());
    if let Some((i, (expected, actual))) = reference
        .as_chunks::<4>()
        .0
        .iter()
        .zip(pixels.as_chunks::<4>().0)
        .enumerate()
        .find(|(_, (a, b))| a != b)
    {
        panic!(
            "batching changed ({},{}) at {scale}x from {expected:?} to {actual:?}",
            i as u32 % size.0,
            i as u32 / size.0
        );
    }
    (
        stats,
        Frame {
            width: size.0,
            pixels,
        },
    )
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn a_bare_select_paints_the_label_arrow_and_open_options_without_overlap() {
    use super::super::input::Interaction;
    use quaui::prelude::*;

    let viewport = WindowViewport::from_logical(WindowSize::new(160., 128.), 1.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let mut text = Text::new().unwrap();
    let stage = Rect::new(0., 0., 160., 128.);
    for scale in [1., 2.] {
        let px = |v: f32| (v * scale) as u32;
        gpu.output
            .resize(&gpu.device, px(stage.w), px(stage.h))
            .unwrap();
        let mut draw = |selected, width: u32, open| {
            let surface = select(
                selected,
                [("Milk", "one"), ("MMMMMMMMMMMMMMMMMMMMMMMMM", "two")],
            )
            .id("sort")
            .at(8, 8)
            .size(width, 32)
            .text_size(18)
            .text_color(black())
            .bg(white())
            .compile()
            .unwrap();
            let mut state = Interaction::default();
            if open {
                state
                    .controls
                    .popup
                    .toggle("sort", surface.node("sort").unwrap().control.as_ref());
            }
            let scene = Scene::build(&surface, &mut state, &mut text, stage);
            // A missing glyph can still leave a dark rectangle in the image.
            for item in scene.items.iter() {
                if let Item::Text(run) = item {
                    assert!(run
                        .buffer
                        .layout_runs()
                        .flat_map(|line| line.glyphs)
                        .all(|g| g.glyph_id != 0));
                }
            }
            let (_, frame) = capture_scene(&mut gpu, &mut text.fonts, &scene, scale);
            (frame, scene.popup)
        };
        let ink = |frame: &Frame, r: Rect| {
            (px(r.y)..px(r.bottom()))
                .flat_map(|y| {
                    (px(r.x)..px(r.right()))
                        .filter(move |&x| frame.at(x, y)[3] > 200 && frame.green(x, y) < 128.)
                })
                .count()
        };
        let (short, _) = draw(0, 140, false);
        let (long, _) = draw(1, 140, false);
        let (open, list) = draw(1, 140, true);
        let label = Rect::new(8., 8., 122., 32.);
        let arrow = Rect::new(130., 8., 18., 32.);
        assert!(ink(&short, label) > 10 && ink(&long, label) > ink(&short, label));
        assert!(ink(&open, label) > 10 && ink(&open, arrow) > 3);
        for y in px(arrow.y)..px(arrow.bottom()) {
            for x in px(arrow.x)..px(arrow.right()) {
                assert_eq!(
                    short.at(x, y),
                    long.at(x, y),
                    "label covered the arrow at {x},{y}"
                );
                assert_eq!(long.at(x, y), open.at(x, y));
            }
        }
        let (narrow, narrow_list) = draw(0, 16, true);
        for (_, row) in narrow_list.unwrap().rows {
            assert!(ink(&narrow, row) > 0, "padding hid a narrow option");
        }
        let list = list.unwrap();
        assert_eq!(list.rows.len(), 2);
        for (_, row) in list.rows {
            assert!(ink(&open, row) > 10);
            assert_eq!(ink(&open, Rect::new(row.right() - 5., row.y, 5., row.h)), 0);
        }
    }
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn reused_buffers_follow_the_target_and_invalidate_on_edits_size_or_density() {
    let viewport = WindowViewport::from_logical(WindowSize::new(160., 80.), 1.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let mut text = Text::new().unwrap();
    let stage = Rect::new(0., 0., 160., 80.);
    let mut scene = Scene::default();
    let font = text.font(&Default::default());
    Arc::make_mut(&mut scene.items).extend([
        solid(Rect::new(0., 0., 20., 20.), [1., 0., 0., 1.], stage),
        Item::Text(TextRun {
            buffer: text.layout("Retained", &font, Line::SINGLE),
            x: 30.,
            y: 4.,
            scale: 1.,
            color: [1.; 4],
            clip: stage,
        }),
    ]);
    let mut draw = |scene: &Scene, size, scale, clear, reused| {
        let (width, height) = size;
        gpu.output.resize(&gpu.device, width, height).unwrap();
        let target = FrameTarget {
            view: &gpu.output.view,
            size,
            scale,
            clear,
        };
        let stats = gpu
            .renderer
            .render(&gpu.device, &gpu.queue, &mut text.fonts, scene, target)
            .unwrap();
        assert_eq!(stats.reused, reused);
        assert_eq!(stats.draws(), 2);
        Frame {
            width,
            pixels: gpu.output.read_pixels(&gpu.device, &gpu.queue).unwrap(),
        }
    };
    let size = (160, 80);
    let clear = wgpu::Color::TRANSPARENT;
    let first = draw(&scene, size, 1., clear, false);
    let repeated = draw(&scene, size, 1., clear, true);
    assert!(first.pixels == repeated.pixels);
    let white = draw(&scene, size, 1., wgpu::Color::WHITE, true);
    assert_eq!(white.at(150, 70), [255; 4]);
    assert_eq!(white.at(5, 5), [255, 0, 0, 255]);
    let scaled = draw(&scene, size, 2., clear, false);
    assert_eq!(first.at(30, 30), [0; 4]);
    assert_eq!(scaled.at(30, 30), [255, 0, 0, 255]);
    let resized = draw(&scene, (320, 160), 2., clear, false);
    assert_eq!(scaled.at(30, 30), resized.at(30, 30));
    let Item::Quad(q) = &mut Arc::make_mut(&mut scene.items)[0] else {
        unreachable!()
    };
    q.fill = [0., 1., 0., 1.];
    let edited = draw(&scene, (320, 160), 2., clear, false);
    assert_eq!(edited.at(30, 30), [0, 255, 0, 255]);
    let again = draw(&scene, (320, 160), 2., clear, true);
    assert!(edited.pixels == again.pixels);
    let items = Arc::downgrade(&scene.items);
    drop(scene);
    assert!(
        items.upgrade().is_none(),
        "the renderer held the previous scene"
    );
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn scaled_text_is_visible_through_a_clip_and_stays_under_later_boxes() {
    let mut text = Text::new().unwrap();
    let font = text.font(&Default::default());
    let buffer = text.layout("MMMMMMMM", &font, Line::SINGLE);
    let split = (text::width(&buffer) * 1.5).ceil();
    let viewport = WindowViewport::from_logical(WindowSize::new(480., 100.), 2.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let stage = Rect::new(0., 0., 480., 100.);
    let right = Rect::new(split, 0., stage.w - split, stage.h);
    let mut scene = Scene::default();
    Arc::make_mut(&mut scene.items).push(Item::Text(TextRun {
        buffer,
        x: 0.,
        y: 8.,
        scale: 2.5,
        color: [0., 0., 1., 1.],
        clip: stage,
    }));
    for scale in [1., 1.25, 2.] {
        let (_, plain) = capture_scene(&mut gpu, &mut text.fonts, &scene, scale);
        Arc::make_mut(&mut scene.items).push(solid(right, [1., 0., 0., 1.], stage));
        let (_, covered) = capture_scene(&mut gpu, &mut text.fonts, &scene, scale);
        Arc::make_mut(&mut scene.items).pop();
        let Item::Text(run) = &mut Arc::make_mut(&mut scene.items)[0] else {
            unreachable!()
        };
        run.clip = right;
        let (_, clipped) = capture_scene(&mut gpu, &mut text.fonts, &scene, scale);
        let Item::Text(run) = &mut Arc::make_mut(&mut scene.items)[0] else {
            unreachable!()
        };
        run.clip = stage;
        let mut ink = 0;
        for y in 1..(stage.h * scale) as u32 - 1 {
            for x in (split * scale) as u32 + 2..(stage.w * scale) as u32 - 1 {
                if plain.at(x, y)[3] > 0 {
                    ink += 1;
                    assert_eq!(
                        covered.at(x, y),
                        [255, 0, 0, 255],
                        "overlay at {x},{y} {scale}x"
                    );
                    assert_eq!(clipped.at(x, y), plain.at(x, y), "clip at {x},{y} {scale}x");
                }
            }
        }
        assert!(ink > 20, "the magnified text crosses the split");
    }
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn repeated_decorated_labels_share_draws() {
    let mut text = Text::new().unwrap();
    let font = text.font(&Default::default());
    let viewport = WindowViewport::from_logical(WindowSize::new(640., 480.), 1.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let mut scene = Scene::default();
    for i in 0..96 {
        let x = (i % 8) as f32 * 80.;
        let y = (i / 8) as f32 * 40.;
        let cell = Rect::new(x, y, 76., 36.);
        Arc::make_mut(&mut scene.items).push(solid(cell, [0., 0., 1., 1.], cell));
        Arc::make_mut(&mut scene.items).push(Item::Text(TextRun {
            buffer: text.layout("Hello", &font, Line::SINGLE),
            x: x + 4.,
            y: y + 4.,
            scale: 1.,
            color: [1.; 4],
            clip: cell,
        }));
        Arc::make_mut(&mut scene.items).push(solid(
            Rect::new(x, y + 12., 76., 4.),
            [1., 0., 0., 0.5],
            cell,
        ));
    }
    for scale in [1., 1.25, 2.] {
        let px = |logical: f32| (logical * scale).round() as u32;
        gpu.output.resize(&gpu.device, px(640.), px(480.)).unwrap();
        let (stats, frame) = capture_scene(&mut gpu, &mut text.fonts, &scene, scale);
        eprintln!("96 decorated labels at {scale}x: {stats:?}");
        assert_eq!(stats.quads, 192);
        assert!(stats.glyphs >= 96);
        assert_eq!(stats.draws(), 3);
        assert!(frame.at(px(8.), px(13.))[0] >= 127);
    }
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn fractional_clips_translucency_and_overlapping_text_match_strict_order() {
    let mut text = Text::new().unwrap();
    let viewport = WindowViewport::from_logical(WindowSize::new(320., 200.), 2.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let stage = Rect::new(0., 0., 320., 200.);
    let mut scene = Scene::default();
    let font = text.font(&quaui::UiSurfaceResolvedStyle {
        font_size: Some(22.),
        font_style: Some(quaui::UiSurfaceFontStyleProjection::Italic),
        ..Default::default()
    });
    for i in 0..48 {
        let x = ((i * 37) % 282) as f32 + 0.6;
        let y = ((i * 13) % 192) as f32 + 0.15;
        let clip = Rect::new(x + 0.2, y + 0.4, 72.7, 31.1).intersect(stage);
        Arc::make_mut(&mut scene.items).push(solid(
            Rect::new(x, y, 80.5, 40.),
            [0.1, 0.7, 0.3, 0.6],
            clip,
        ));
        Arc::make_mut(&mut scene.items).push(Item::Text(TextRun {
            buffer: text.layout("Afj", &font, Line::SINGLE),
            x,
            y,
            scale: [0.7, 1.75, 1.0][i % 3],
            color: [0.9, 0.3, 0.1, 0.8],
            clip,
        }));
        Arc::make_mut(&mut scene.items).push(solid(
            Rect::new(x, y + 20.1, 32., 1.3),
            [0., 0.2, 1., 0.4],
            clip,
        ));
    }
    for scale in [1., 1.25, 1.5, 2.] {
        let (stats, _) = capture_scene(&mut gpu, &mut text.fonts, &scene, scale);
        assert!(stats.draws() < scene.items.len() / 2, "{stats:?}");
    }

    let mut empty = Scene::default();
    Arc::make_mut(&mut empty.items).push(solid(stage, [1., 1., 1., 0.], stage));
    Arc::make_mut(&mut empty.items).push(solid(Rect::new(500., 0., 10., 10.), [1.; 4], stage));
    Arc::make_mut(&mut empty.items).push(Item::Text(TextRun {
        buffer: text.layout("    ", &font, Line::SINGLE),
        x: 0.,
        y: 0.,
        scale: 1.,
        color: [1.; 4],
        clip: stage,
    }));
    let (stats, frame) = capture_scene(&mut gpu, &mut text.fonts, &empty, 1.);
    assert_eq!(stats, DrawStats::default());
    assert!(frame.pixels.iter().all(|&channel| channel == 0));
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn asymmetric_borders_and_translucent_strokes_share_one_draw() {
    use quaui::prelude::*;
    let viewport = WindowViewport::from_logical(WindowSize::new(240., 60.), 1.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let mut text = Text::new().unwrap();
    let mut asymmetric = div()
        .size(80, 60)
        .border_box()
        .bg("yellow")
        .text_color("navy")
        .border(0)
        .border_t_color("red")
        .rounded_tl(80)
        .rounded_tr(80);
    asymmetric.node.style.border_top_width = Some(4.);
    asymmetric.node.style.border_left_width = Some(8.);
    let surface = row()
        .size(240, 60)
        .child(
            div()
                .size(80, 60)
                .border_box()
                .bg("#0000ff")
                .border(6)
                .border_color("#ff000080")
                .border_r_color("#00ff00")
                .border_b_color("transparent")
                .rounded_tl(36),
        )
        .child(
            div()
                .size(80, 60)
                .border_box()
                .bg("#ffffff")
                .border(6)
                .opacity(0.5)
                .border_color("#00000080"),
        )
        .child(asymmetric)
        .compile()
        .unwrap();
    let scene = Scene::build(
        &surface,
        &mut Default::default(),
        &mut text,
        Rect::new(0., 0., 240., 60.),
    );
    let (stats, frame) = capture_scene(&mut gpu, &mut text.fonts, &scene, 1.);
    assert_eq!(stats.draws(), 1);
    assert_eq!(stats.quads, 3);
    for (i, item) in scene.items.iter().enumerate() {
        let Item::Quad(q) = item else { panic!() };
        assert_eq!(q.rect, Rect::new(i as f32 * 80., 0., 80., 60.));
    }
    // Chromium independently paints the CSS in this fixture. A transparent
    // PNG can differ by one byte after conversion back to premultiplied RGBA.
    let css: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../../test/fixtures/box-pixels.json"
    ))
    .unwrap();
    let samples: Vec<[u8; 6]> = serde_json::from_value(css["premultiplied"].clone()).unwrap();
    for [x, y, r, g, b, a] in samples {
        let actual = frame.at(x.into(), y.into());
        for (&value, expected) in actual.iter().zip([r, g, b, a]) {
            let tolerance = u8::from(a > 0 && a < 255);
            assert!(
                value.abs_diff(expected) <= tolerance,
                "CSS at ({x},{y}) expected [{r}, {g}, {b}, {a}], got {actual:?}"
            );
        }
    }
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn opacity_is_applied_once_to_overlapping_children() {
    use quaui::prelude::*;
    let mut text = Text::new().unwrap();
    let viewport = WindowViewport::from_logical(WindowSize::new(320., 60.), 1.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let mut sample = |base: quaui::author::Element| {
        let surface = base
            .size(320, 60)
            .children((0..16).map(|_| {
                div()
                    .size(20, 60)
                    .opacity(0.5)
                    .bg("red")
                    .child(div().size(20, 30).bg("blue"))
            }))
            .compile()
            .unwrap();
        let scene = Scene::build(
            &surface,
            &mut Default::default(),
            &mut text,
            Rect::new(0., 0., 320., 60.),
        );
        capture_scene(&mut gpu, &mut text.fonts, &scene, 1.)
    };
    let (stats, frame) = sample(row());
    for i in 0..16 {
        assert_eq!(frame.at(10 + i * 20, 10), [0, 0, 128, 128]);
        assert_eq!(frame.at(10 + i * 20, 50), [128, 0, 0, 128]);
    }
    assert_eq!(
        stats.draws(),
        2,
        "independent groups should share their layer: {stats:?}"
    );
    let (stats, frame) = sample(row().bg("white"));
    for i in 0..16 {
        let pixel = frame.at(10 + i * 20, 10);
        assert!(pixel[0].abs_diff(128) <= 1 && pixel[1].abs_diff(128) <= 1);
        assert_eq!(&pixel[2..], [255, 255]);
    }
    assert_eq!(stats.draws(), 1, "uniform opaque backdrop: {stats:?}");
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn opacity_applies_once_to_overlapping_glyphs_in_one_run() {
    let mut text = Text::new().unwrap();
    let mut font = text.font(&Default::default());
    font.size = 32.;
    let viewport = WindowViewport::from_logical(WindowSize::new(160., 144.), 1.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let stage = Rect::new(0., 0., 160., 144.);
    for (line_height, draws) in [(1., 2), (48., 1)] {
        font.line_height = line_height;
        let run = TextRun {
            buffer: text.layout("M M\nM M", &font, Line::SINGLE),
            x: 8.,
            y: 36.,
            scale: 1.,
            color: [1.; 4],
            clip: stage,
        };
        assert_eq!(run.buffer.layout_runs().count(), 2);
        let mut scene = Scene::default();
        Arc::make_mut(&mut scene.items).push(Item::Text(run));
        let (source, full) = capture_scene(&mut gpu, &mut text.fonts, &scene, 1.);
        assert!(source.glyphs >= 4 && full.pixels.iter().any(|&v| v >= 220));
        let items = Arc::make_mut(&mut scene.items);
        let group = Item::Group {
            items: std::mem::take(items),
            opacity: 0.5,
        };
        items.push(group);
        let (stats, faded) = capture_scene(&mut gpu, &mut text.fonts, &scene, 1.);
        for (&before, &after) in full.pixels.iter().zip(&faded.pixels) {
            assert!(
                after.abs_diff(before / 2) <= 1,
                "{line_height}: {before} → {after}"
            );
        }
        assert_eq!(stats.draws(), draws, "line height {line_height}: {stats:?}");
    }
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn opacity_also_fades_glyphs_from_the_color_atlas() {
    use quaui::prelude::*;
    let mut text = Text::new().unwrap();
    let viewport = WindowViewport::from_logical(WindowSize::new(96., 80.), 1.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let mut draw = |opacity| {
        let surface = quaui::prelude::text("🍊")
            .size(96, 80)
            .text_size(40)
            .text_color("black")
            .opacity(opacity)
            .compile()
            .unwrap();
        let scene = Scene::build(
            &surface,
            &mut Default::default(),
            &mut text,
            Rect::new(0., 0., 96., 80.),
        );
        capture_scene(&mut gpu, &mut text.fonts, &scene, 1.)
    };
    let (_, full) = draw(1.);
    let (stats, faded) = draw(0.5);
    assert!(full.pixels.iter().any(|&v| v >= 240));
    let color = full
        .pixels
        .as_chunks::<4>()
        .0
        .iter()
        .any(|pixel| pixel[0] != pixel[2]);
    eprintln!("color glyph: {color}, {stats:?}");
    for (&channel, &actual) in full.pixels.iter().zip(&faded.pixels) {
        assert!(
            actual.abs_diff(channel / 2) <= 1,
            "full {channel} faded {actual}"
        );
    }
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn nested_and_intersecting_opacity_groups_reuse_clean_targets() {
    use quaui::prelude::*;
    let surface = div()
        .size(80, 60)
        .child(
            div().size(60, 60).bg("#ff000080").opacity(0.5).child(
                div()
                    .size(50, 60)
                    .bg("blue")
                    .opacity(0.5)
                    .child(div().size(25, 60).bg("lime")),
            ),
        )
        .child(
            div()
                .absolute()
                .left(40)
                .top(0)
                .size(40, 60)
                .bg("white")
                .opacity(0.5)
                .child(div().size(20, 60).bg("black")),
        )
        .compile()
        .unwrap();
    let mut text = Text::new().unwrap();
    let scene = Scene::build(
        &surface,
        &mut Default::default(),
        &mut text,
        Rect::new(0., 0., 80., 60.),
    );
    let viewport = WindowViewport::from_logical(WindowSize::new(80., 60.), 1.).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let css: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../../test/fixtures/box-pixels.json"
    ))
    .unwrap();
    let samples: Vec<[u8; 6]> = serde_json::from_value(css["overlap"].clone()).unwrap();
    for scale in [1., 1.25, 2., 1.] {
        gpu.output
            .resize(&gpu.device, (80. * scale) as u32, (60. * scale) as u32)
            .unwrap();
        let (stats, frame) = capture_scene(&mut gpu, &mut text.fonts, &scene, scale);
        assert_eq!(stats.layer_draws, 3, "{stats:?}");
        for &[x, y, r, g, b, a] in &samples {
            let actual = frame.at((x as f32 * scale) as u32, (y as f32 * scale) as u32);
            assert!(
                actual
                    .iter()
                    .zip([r, g, b, a])
                    .all(|(&channel, expected)| channel.abs_diff(expected) <= 1),
                "at {x},{y} ({scale}x) expected [{r},{g},{b},{a}] got {actual:?}"
            );
        }
    }
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn the_draw_budget_follows_visible_rows_and_popup_layers() {
    let viewport = WindowViewport::from_logical(WindowSize::new(480., 640.), 1.25).unwrap();
    let mut gpu = OffscreenRenderer::new(&WindowOptions::default(), viewport).unwrap();
    let mut model = Todos::new();
    for i in 1..=128 {
        model.update(&action("add").param("value", format!("Review task {i}")));
        if i % 2 == 0 {
            model.update(&action("toggle").param("id", i));
        }
    }
    let mut host = Host::new(model, 480., 640., false).unwrap();
    let mut sample = |host: &mut Host, label: &str| {
        host.settle();
        let (fonts, scene) = host.frame();
        let (stats, frame) = capture_scene(&mut gpu, fonts, scene, 1.25);
        eprintln!("{label}: {stats:?}");
        assert!(
            stats.quads <= 64 && stats.glyphs <= 360,
            "invisible rows submitted: {stats:?}"
        );
        (stats.draws(), frame.pixels)
    };
    host.keyboard_focus("draft");
    let (top_count, top) = sample(&mut host, "focused field");
    let list = host.scene.scroller("list").unwrap().viewport;
    host.pointer_moved(list.x + 30., list.y + 30.);
    assert!(host.wheel(0., -1e6));
    let (bottom_count, bottom) = sample(&mut host, "scrolled to end");
    assert!(top != bottom);
    let sort = host.scene.target("sort").unwrap().rect;
    host.pointer_moved(sort.x + 10., sort.y + 10.);
    host.pointer_down();
    host.pointer_up();
    assert!(host.scene.popup.is_some());
    let (popup_count, popup) = sample(&mut host, "open select");
    assert!(bottom != popup);
    assert!(top_count <= 4 && bottom_count <= 4 && popup_count <= 6);
}
