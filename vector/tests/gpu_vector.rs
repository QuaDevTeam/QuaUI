//! Real-GPU integration tests for `quaui-vector` (SVG via `Image` nodes, `Canvas`
//! vector draw lists, L1/L2/L3 caching, HiDPI scaling, and alpha/AA pixel readback).
use std::sync::{Arc, Mutex};

use quaui::prelude::*;
use quaui_vector::{
    append_canvas_to_scene, is_svg_asset, CachedTexture, SvgRenderRequest, VectorCacheConfig,
    VectorRenderer, VectorRendererOptions,
};
use vello::peniko::Color;
use vello::Scene;

#[track_caller]
fn gpu_context() -> Option<(wgpu::Device, wgpu::Queue)> {
    let context = try_gpu_context();
    if std::env::var_os("QUAUI_TEST_GPU").is_some() {
        assert!(
            context.is_some(),
            "QUAUI_TEST_GPU requires a non-GL adapter with compute shader support"
        );
    }
    context
}

fn try_gpu_context() -> Option<(wgpu::Device, wgpu::Queue)> {
    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
    let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
        power_preference: wgpu::PowerPreference::LowPower,
        compatible_surface: None,
        force_fallback_adapter: false,
        ..Default::default()
    }))
    .ok()
    .or_else(|| {
        pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::LowPower,
            compatible_surface: None,
            force_fallback_adapter: true,
            ..Default::default()
        }))
        .ok()
    })?;
    if adapter.get_info().backend == wgpu::Backend::Gl
        || !adapter
            .get_downlevel_capabilities()
            .flags
            .contains(wgpu::DownlevelFlags::COMPUTE_SHADERS)
    {
        return None;
    }
    let (device, queue) =
        pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default())).ok()?;
    eprintln!("vector tests using {:?}", adapter.get_info().backend);
    Some((device, queue))
}

fn readback_rgba(device: &wgpu::Device, queue: &wgpu::Queue, tex: &CachedTexture) -> Vec<u8> {
    let row_bytes = tex.width * 4;
    let padded_row = row_bytes.next_multiple_of(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT);
    let readback = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("quaui-vector::test-readback"),
        size: u64::from(padded_row) * u64::from(tex.height),
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    encoder.copy_texture_to_buffer(
        wgpu::TexelCopyTextureInfo {
            texture: &tex.texture,
            mip_level: 0,
            origin: wgpu::Origin3d::ZERO,
            aspect: wgpu::TextureAspect::All,
        },
        wgpu::TexelCopyBufferInfo {
            buffer: &readback,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(padded_row),
                rows_per_image: Some(tex.height),
            },
        },
        wgpu::Extent3d {
            width: tex.width,
            height: tex.height,
            depth_or_array_layers: 1,
        },
    );
    queue.submit([encoder.finish()]);

    let slice = readback.slice(..);
    let done = Arc::new(Mutex::new(false));
    let done_flag = Arc::clone(&done);
    slice.map_async(wgpu::MapMode::Read, move |res| {
        res.unwrap();
        *done_flag.lock().unwrap() = true;
    });
    let _ = device.poll(wgpu::PollType::wait_indefinitely());
    assert!(*done.lock().unwrap());

    let mapped = slice.get_mapped_range().unwrap();
    let mut pixels = Vec::with_capacity((tex.width * tex.height * 4) as usize);
    for y in 0..tex.height {
        let start = (y * padded_row) as usize;
        pixels.extend_from_slice(&mapped[start..start + row_bytes as usize]);
    }
    drop(mapped);
    readback.unmap();
    pixels
}

fn pixel(pixels: &[u8], width: u32, x: u32, y: u32) -> [u8; 4] {
    let idx = ((y * width + x) * 4) as usize;
    [pixels[idx], pixels[idx + 1], pixels[idx + 2], pixels[idx + 3]]
}

#[test]
fn renders_svg_image_node_with_object_fit_hidpi_and_antialiasing() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let svg = include_bytes!("../../test/fixtures/media/badge.svg");

    let surface = image("media/badge.svg")
        .id("badge")
        .size(80, 40)
        .object_fit(ObjectFit::Contain)
        .compile()
        .unwrap();
    let node = surface.root.as_ref().unwrap();
    let img_ref = node.image.as_ref().unwrap();
    assert!(img_ref.is_svg());
    assert!(is_svg_asset(&img_ref.asset_name, svg));

    let mut renderer = VectorRenderer::new(&device, VectorRendererOptions::default()).unwrap();
    // 80x40 logical at 2x DPR -> 160x80 physical; `contain` centers a 80x80 circle at x=40..120.
    let tex = renderer
        .render_image_node_svg(&device, &queue, node, &img_ref.asset_name, svg, 2.0, false)
        .unwrap()
        .unwrap();
    assert_eq!((tex.width, tex.height), (160, 80));
    assert_eq!(tex.intrinsic_size, (40.0, 40.0));

    let pixels = readback_rgba(&device, &queue, &tex);
    // Letterbox regions on left and right are transparent.
    assert_eq!(pixel(&pixels, 160, 10, 40), [0, 0, 0, 0]);
    assert_eq!(pixel(&pixels, 160, 150, 40), [0, 0, 0, 0]);
    // Center of circle matches #22c55e (34, 197, 94, 255).
    let center = pixel(&pixels, 160, 80, 40);
    assert!(center[0].abs_diff(34) <= 2, "center={center:?}");
    assert!(center[1].abs_diff(197) <= 2, "center={center:?}");
    assert!(center[2].abs_diff(94) <= 2, "center={center:?}");
    assert_eq!(center[3], 255);

    // Circle perimeter exhibits smooth analytic anti-aliasing (partial alpha along diagonal edge).
    let mut partial_alpha = 0usize;
    for y in 4..76 {
        for x in 40..120 {
            let a = pixel(&pixels, 160, x, y)[3];
            if a > 10 && a < 245 {
                partial_alpha += 1;
            }
        }
    }
    assert!(
        partial_alpha >= 40,
        "expected anti-aliased curved boundary, found only {partial_alpha} partial-alpha pixels"
    );
}

#[test]
fn svg_gradients_opacity_and_cache_tiers_work_predictably() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let gradient_svg = br##"<svg xmlns="http://www.w3.org/2000/svg" width="100" height="20" viewBox="0 0 100 20">
        <defs>
            <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#ff0000"/>
                <stop offset="100%" stop-color="#0000ff"/>
            </linearGradient>
        </defs>
        <rect x="0" y="0" width="100" height="20" fill="url(#g)"/>
    </svg>"##;

    let alpha_svg = br##"<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
        <rect x="0" y="0" width="16" height="16" fill="#ff0000" fill-opacity="0.5"/>
    </svg>"##;

    // Small GPU cache budget: enough for 1x 100x20 (8000 bytes) + 1x 16x16 (1024 bytes),
    // but adding a 200x40 (32000 bytes) entry exceeds 16 KiB and skips/evicts as configured.
    let options = VectorRendererOptions {
        cache: VectorCacheConfig {
            max_parsed_svgs: 8,
            max_gpu_cache_bytes: 16_384,
            max_cached_texture_dim: 512,
        },
        ..Default::default()
    };
    let mut renderer = VectorRenderer::new(&device, options).unwrap();

    // 1. First render: L1 miss + L2 miss -> 1 parse, 1 GPU render.
    let req = SvgRenderRequest::new(100, 20);
    let tex1 = renderer
        .render_svg_texture(&device, &queue, "grad.svg", gradient_svg, req)
        .unwrap();
    let stats = renderer.stats();
    assert_eq!((stats.l1_misses, stats.l1_hits), (1, 0));
    assert_eq!((stats.l2_misses, stats.l2_hits), (1, 0));
    assert_eq!(stats.gpu_renders, 1);
    assert_eq!(stats.l2_gpu_bytes, 100 * 20 * 4);

    // Verify linear gradient goes from red on left to blue on right.
    let pixels = readback_rgba(&device, &queue, &tex1);
    let left = pixel(&pixels, 100, 2, 10);
    let mid = pixel(&pixels, 100, 50, 10);
    let right = pixel(&pixels, 100, 97, 10);
    assert!(left[0] > 235 && left[2] < 20, "left={left:?}");
    assert!(mid[0].abs_diff(128) <= 12 && mid[2].abs_diff(128) <= 12, "mid={mid:?}");
    assert!(right[2] > 235 && right[0] < 20, "right={right:?}");

    // 2. Identical repeat request: L2 cache hit, zero parse, zero GPU render.
    let tex2 = renderer
        .render_svg_texture(&device, &queue, "grad.svg", gradient_svg, req)
        .unwrap();
    assert!(Arc::ptr_eq(&tex1, &tex2));
    assert_eq!(renderer.stats().l2_hits, 1);
    assert_eq!(renderer.stats().gpu_renders, 1);

    // 3. New physical size (2x DPR = 200x40 = 32000B > 16384B budget):
    //    L1 hit (zero re-parse), renders live without exceeding GPU cache budget.
    let tex_2x = renderer
        .render_svg_texture(&device, &queue, "grad.svg", gradient_svg, SvgRenderRequest::new(200, 40))
        .unwrap();
    assert_eq!((tex_2x.width, tex_2x.height), (200, 40));
    assert_eq!(renderer.stats().l1_hits, 1);
    assert_eq!(renderer.stats().svg_parses, 1);
    assert_eq!(renderer.stats().gpu_renders, 2);
    assert!(renderer.stats().l2_gpu_bytes <= 16_384);

    // 4. Verify Vello writes straight-alpha (unpremultiplied) RGBA matching decoded raster
    //    Image textures: 50% red on transparent -> [255, 0, 0, ~128].
    let alpha_tex = renderer
        .render_svg_texture(&device, &queue, "alpha.svg", alpha_svg, SvgRenderRequest::new(16, 16))
        .unwrap();
    let alpha_px = pixel(&readback_rgba(&device, &queue, &alpha_tex), 16, 8, 8);
    assert_eq!(alpha_px[0], 255, "expected straight-alpha red channel, got {alpha_px:?}");
    assert_eq!((alpha_px[1], alpha_px[2]), (0, 0), "alpha_px={alpha_px:?}");
    assert!(alpha_px[3].abs_diff(128) <= 2, "alpha_px={alpha_px:?}");

    // 5. Verify object-fit: cover + cubic Bezier path rendering fills edge-to-edge cleanly.
    let cover_tex = renderer
        .render_svg_texture(
            &device,
            &queue,
            "badge-cover.svg",
            include_bytes!("../../test/fixtures/media/badge.svg"),
            SvgRenderRequest::new(80, 40).object_fit(ObjectFit::Cover),
        )
        .unwrap();
    let cover_px = readback_rgba(&device, &queue, &cover_tex);
    // Cover scales the 40x40 SVG to 80x80 centered vertically (y=-20..60), so x=10,y=20 is inside the circle.
    let cover_left = pixel(&cover_px, 80, 10, 20);
    assert!(cover_left[1] > 180 && cover_left[3] == 255, "cover_left={cover_left:?}");

    // 6. Invalidation drops both L1 and L2 entries for the asset.
    renderer.invalidate_asset("grad.svg");
    renderer.invalidate_asset("badge-cover.svg");
    assert_eq!(renderer.stats().l1_entries, 1);
    assert_eq!(renderer.stats().l2_entries, 1);
    assert_eq!(renderer.stats().l2_gpu_bytes, 16 * 16 * 4);
}

#[test]
fn renders_quaui_canvas_and_batched_live_scene_on_same_pipeline() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let mut renderer = VectorRenderer::new(&device, VectorRendererOptions::default()).unwrap();

    // 1. Render a QuaUI Canvas node with shapes, clip, opacity, and revision caching.
    let surface = canvas()
        .id("chart")
        .size(100, 60)
        .view_box(0.0, 0.0, 100.0, 60.0)
        .draw(|c| {
            c.revision(1);
            c.fill_rect(0.0, 0.0, 100.0, 60.0, "#102030");
            c.save();
            c.clip_rect(10.0, 10.0, 30.0, 40.0);
            c.fill_rect(0.0, 0.0, 100.0, 60.0, "#ef4444");
            c.restore();
            c.fill_circle(75.0, 30.0, 15.0, "#38bdf8");
        })
        .compile()
        .unwrap();
    let node = surface.root.as_ref().unwrap();
    let drawing = node.canvas.as_ref().unwrap();

    let tex1 = renderer
        .render_canvas_texture(&device, &queue, "chart", drawing, 100.0, 60.0, 1.0)
        .unwrap()
        .unwrap();
    let pixels = readback_rgba(&device, &queue, &tex1);
    // Outside clip -> dark background (#102030 = 16, 32, 48).
    assert_eq!(pixel(&pixels, 100, 5, 5), [16, 32, 48, 255]);
    // Inside clip -> red (#ef4444 = 239, 68, 68).
    assert_eq!(pixel(&pixels, 100, 25, 30), [239, 68, 68, 255]);
    // Circle center -> sky blue (#38bdf8 = 56, 189, 248).
    assert_eq!(pixel(&pixels, 100, 75, 30), [56, 189, 248, 255]);

    // Same revision hits L2 cache.
    let tex2 = renderer
        .render_canvas_texture(&device, &queue, "chart", drawing, 100.0, 60.0, 1.0)
        .unwrap()
        .unwrap();
    assert!(Arc::ptr_eq(&tex1, &tex2));
    assert_eq!(renderer.stats().gpu_renders, 1);

    // 2. L3 live batch: combine one SVG + one Canvas into a single shared Vello Scene.
    let svg = br##"<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
        <rect x="0" y="0" width="20" height="20" fill="#facc15"/>
    </svg>"##;
    let parsed = renderer.parse_or_get_svg("live-badge.svg", svg).unwrap();
    let mut live_scene = Scene::new();
    let svg_node = image("live-badge.svg")
        .size(40, 40)
        .object_fit(ObjectFit::Fill)
        .compile()
        .unwrap()
        .root
        .unwrap();
    let mbox = quaui::paint::media_box(&svg_node, 20.0, 20.0, false);
    parsed.append_in_media_box(&mut live_scene, (10.0, 10.0), mbox, 1.0);
    append_canvas_to_scene(
        &mut live_scene,
        drawing,
        quaui::UiSurfaceNodeRect {
            x: 60.0,
            y: 10.0,
            width: 100.0,
            height: 60.0,
        },
        1.0,
    );

    let stage_tex = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("stage"),
        size: wgpu::Extent3d {
            width: 180,
            height: 80,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Rgba8Unorm,
        usage: wgpu::TextureUsages::STORAGE_BINDING | wgpu::TextureUsages::COPY_SRC,
        view_formats: &[],
    });
    let stage_view = stage_tex.create_view(&Default::default());
    renderer
        .render_scene_to_view(&device, &queue, &live_scene, &stage_view, 180, 80, Color::TRANSPARENT)
        .unwrap();

    let wrapped = CachedTexture {
        texture: stage_tex,
        view: stage_view,
        width: 180,
        height: 80,
        intrinsic_size: (180.0, 80.0),
        byte_size: 180 * 80 * 4,
    };
    let stage_px = readback_rgba(&device, &queue, &wrapped);
    // Yellow SVG placed at (10..50, 10..50) -> #facc15 (250, 204, 21).
    assert_eq!(pixel(&stage_px, 180, 30, 30), [250, 204, 21, 255]);
    // Canvas circle at 60 + 75 = 135, 10 + 30 = 40 -> #38bdf8 (56, 189, 248).
    assert_eq!(pixel(&stage_px, 180, 135, 40), [56, 189, 248, 255]);
}

#[test]
fn canvas_cache_distinguishes_logical_extents_at_the_same_pixel_size() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let mut renderer = VectorRenderer::new(&device, VectorRendererOptions::default()).unwrap();
    let mut builder = CanvasBuilder::new();
    builder.revision(1).fill_rect(0., 0., 20., 20., "#ff0000");
    let drawing = builder.build();
    let render = |renderer: &mut VectorRenderer, side, scale| {
        renderer
            .render_canvas_texture(&device, &queue, "tile", &drawing, side, side, scale)
            .unwrap()
            .unwrap()
    };
    let small = render(&mut renderer, 64., 1.);
    let large = render(&mut renderer, 32., 2.);
    assert_eq!(
        pixel(&readback_rgba(&device, &queue, &small), 64, 30, 30),
        [0; 4]
    );
    assert_eq!(
        pixel(&readback_rgba(&device, &queue, &large), 64, 30, 30),
        [255, 0, 0, 255]
    );
    assert_eq!(large.intrinsic_size, (32., 32.));
    assert!(Arc::ptr_eq(&small, &render(&mut renderer, 64., 1.)));
    assert!(Arc::ptr_eq(&large, &render(&mut renderer, 32., 2.)));
    assert_eq!(renderer.stats().gpu_renders, 2);
    assert_eq!(renderer.stats().l2_hits, 2);
}

#[test]
fn canvas_view_box_preserves_two_pixel_strokes_across_coordinate_scales() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let mut renderer = VectorRenderer::new(&device, VectorRendererOptions::default()).unwrap();
    // Matches the clipped line in test/chromium/canvas.mjs. Advance the
    // revision each time so every scale is rasterized independently.
    for (revision, unit) in [1e-12, 0.01, 1e7, 1e40].into_iter().enumerate() {
        let mut builder = CanvasBuilder::new();
        builder
            .revision(revision as u64)
            .view_box(0., 0., 100. * unit, 100. * unit)
            .clip_rect(10. * unit, 10. * unit, 80. * unit, 80. * unit)
            .line(
                10. * unit,
                50. * unit,
                90. * unit,
                50. * unit,
                CanvasStroke::new("#ff0000", 2. * unit),
            );
        let tex = renderer
            .render_canvas_texture(&device, &queue, "stroke", &builder.build(), 100., 100., 1.)
            .unwrap()
            .unwrap();
        let rgba = readback_rgba(&device, &queue, &tex);
        for y in [49, 50] {
            assert_eq!(
                pixel(&rgba, 100, 50, y),
                [255, 0, 0, 255],
                "unit={unit:e}, y={y}"
            );
        }
        for (x, y) in [(50, 20), (50, 48), (50, 51), (5, 50), (95, 50)] {
            assert_eq!(pixel(&rgba, 100, x, y), [0; 4], "unit={unit:e}, ({x}, {y})");
        }
    }
}

#[test]
fn canvas_restore_without_save_preserves_the_clip_and_fills_to_rounded_edges() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let mut renderer = VectorRenderer::new(&device, VectorRendererOptions::default()).unwrap();
    let mut builder = CanvasBuilder::new();
    builder
        .clip_rect(5., 0., 25., 20.)
        .restore()
        .fill_rect(0., 0., 30., 20., "#123456");
    let tex = renderer
        .render_canvas_texture(&device, &queue, "clip", &builder.build(), 30., 20., 1.25)
        .unwrap()
        .unwrap();
    assert_eq!((tex.width, tex.height), (38, 25));
    let rgba = readback_rgba(&device, &queue, &tex);
    assert_eq!(pixel(&rgba, 38, 2, 10), [0; 4]);
    assert_eq!(pixel(&rgba, 38, 37, 10), [0x12, 0x34, 0x56, 255]);
}

#[test]
fn translated_svg_clips_share_pixels_but_different_crops_stay_distinct() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let mut renderer = VectorRenderer::new(&device, VectorRendererOptions::default()).unwrap();
    let svg = br##"<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20">
      <rect width="20" height="20" fill="red"/><rect x="20" width="20" height="20" fill="blue"/>
    </svg>"##;
    let render = |renderer: &mut VectorRenderer, x: f64, offset: f64| {
        let clip = quaui::UiSurfaceNodeRect {
            x,
            y: x * 2.,
            width: 20.,
            height: 20.,
        };
        let media = quaui::paint::MediaBox {
            clip,
            rect: quaui::UiSurfaceNodeRect {
                x: x - offset,
                width: 40.,
                ..clip
            },
            repeat_x: false,
            repeat_y: false,
        };
        renderer
            .render_svg_texture(
                &device,
                &queue,
                "two.svg",
                svg,
                SvgRenderRequest::new(20, 20).media_box(media),
            )
            .unwrap()
    };
    let red = render(&mut renderer, 0., 0.);
    let blue = render(&mut renderer, 12., 20.);
    assert_eq!(
        pixel(&readback_rgba(&device, &queue, &red), 20, 10, 10),
        [255, 0, 0, 255]
    );
    assert_eq!(
        pixel(&readback_rgba(&device, &queue, &blue), 20, 10, 10),
        [0, 0, 255, 255]
    );
    for x in 1..=32 {
        let moved = render(&mut renderer, f64::from(x), 0.);
        assert!(Arc::ptr_eq(&red, &moved), "same pixels at x={x}");
    }
    assert_eq!(renderer.stats().gpu_renders, 2);
    assert_eq!(renderer.stats().l2_hits, 32);
}

#[test]
fn overflowing_svg_artwork_stays_inside_its_intrinsic_viewport() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let svg = br##"<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20">
      <rect x="-10" width="40" height="20" fill="red"/>
    </svg>"##;
    let mut renderer = VectorRenderer::new(&device, VectorRendererOptions::default()).unwrap();
    let tex = renderer
        .render_svg_texture(
            &device,
            &queue,
            "overflow",
            svg,
            SvgRenderRequest::new(40, 20).object_fit(ObjectFit::Contain),
        )
        .unwrap();
    let rgba = readback_rgba(&device, &queue, &tex);
    assert_eq!(pixel(&rgba, 40, 20, 10), [255, 0, 0, 255]);
    assert_eq!(pixel(&rgba, 40, 5, 10), [0; 4]);
    assert_eq!(pixel(&rgba, 40, 32, 10), [0; 4]);
}

#[test]
fn repeated_image_nodes_can_hit_the_gpu_cache_without_an_svg_parse_cache() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let options = VectorRendererOptions {
        cache: VectorCacheConfig {
            max_parsed_svgs: 0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut renderer = VectorRenderer::new(&device, options).unwrap();
    let surface = image("badge")
        .size(60, 40)
        .object_fit(ObjectFit::Contain)
        .compile()
        .unwrap();
    let node = surface.root.as_ref().unwrap();
    let svg = include_bytes!("../../test/fixtures/media/badge.svg");
    for _ in 0..8 {
        renderer
            .render_image_node_svg(&device, &queue, node, "badge", svg, 1., false)
            .unwrap()
            .unwrap();
    }
    let stats = renderer.stats();
    assert_eq!(stats.l1_entries, 0);
    assert_eq!(stats.gpu_renders, 1);
    assert_eq!(stats.l2_hits, 7);
    assert_eq!(stats.svg_parses, 1);
}

#[test]
fn rejects_oversize_targets_before_allocating_or_parsing() {
    let Some((device, queue)) = gpu_context() else {
        return;
    };
    let mut renderer = VectorRenderer::new(&device, VectorRendererOptions::default()).unwrap();
    let large = device.limits().max_texture_dimension_2d + 1;
    let svg = renderer.render_svg_texture(
        &device,
        &queue,
        "huge",
        &[],
        SvgRenderRequest::new(large, 1),
    );
    assert!(matches!(
        svg,
        Err(quaui_vector::VectorError::InvalidDimensions { .. })
    ));
    let canvas = renderer.render_canvas_texture(
        &device,
        &queue,
        "huge",
        &CanvasBuilder::new().build(),
        1.,
        f64::from(large),
        1.,
    );
    assert!(matches!(
        canvas,
        Err(quaui_vector::VectorError::InvalidDimensions { .. })
    ));
    assert_eq!(renderer.stats().gpu_renders, 0);
    assert_eq!(renderer.stats().l1_misses, 0);
}
