use quaui_desktop::winit::{
    dpi::LogicalSize,
    window::{WindowButtons, WindowLevel},
};
use quaui_desktop::*;

#[test]
fn viewport_rounds_once_at_the_backing_store_boundary() {
    let stage = WindowSize::new(321.5, 259.25);
    for (scale, expected) in [
        (1., (322, 259)),
        (1.25, (402, 324)),
        (1.5, (482, 389)),
        (2., (643, 519)),
        (3., (965, 778)),
    ] {
        let viewport = WindowViewport::from_logical(stage, scale).unwrap();
        assert_eq!(<(u32, u32)>::from(viewport.physical_size()), expected);
        let (width, height) = viewport.logical_size();
        assert!((f64::from(width) * scale - f64::from(expected.0)).abs() < 0.001);
        assert!((f64::from(height) * scale - f64::from(expected.1)).abs() < 0.001);
    }
    for ratio in [0., -1., f64::NAN, f64::INFINITY] {
        assert!(WindowViewport::from_logical(stage, ratio).is_err());
    }
    for width in [0., -1., f64::MAX, f64::NAN] {
        assert!(WindowViewport::from_logical(WindowSize::new(width, 10.), 2.).is_err());
    }
}

#[test]
fn headless_needs_no_event_loop_and_floating_maps_to_os_attributes() {
    let headless = WindowOptions {
        mode: WindowMode::Headless,
        ..Default::default()
    };
    assert!(create_window(None, &headless).unwrap().is_none());
    let options = WindowOptions {
        min_size: Some(WindowSize::new(120., 120.)),
        max_size: Some(WindowSize::new(600., 600.)),
        corner_radius: 18.,
        ..WindowOptions::floating(WindowSize::new(300., 240.))
    };
    let a = window_attributes(&options).unwrap().unwrap();
    assert!(a.transparent && !a.decorations && !a.resizable);
    assert_eq!(a.window_level, WindowLevel::AlwaysOnTop);
    assert_eq!(a.enabled_buttons, WindowButtons::CLOSE);
    assert_eq!(a.min_inner_size, Some(LogicalSize::new(120., 120.).into()));
    assert_eq!(a.max_inner_size, Some(LogicalSize::new(600., 600.).into()));
}

#[cfg(feature = "gpu")]
#[test]
fn compositing_rejects_opaque_only_devices_and_prefers_premultiplied_alpha() {
    use gpu::wgpu::CompositeAlphaMode::*;
    let alpha = WindowOptions {
        transparent: true,
        ..Default::default()
    };
    assert!(gpu::alpha_mode(&alpha, &[Opaque]).is_err());
    assert_eq!(
        gpu::alpha_mode(&alpha, &[Opaque, PostMultiplied]).unwrap(),
        PostMultiplied
    );
    assert_eq!(
        gpu::alpha_mode(&alpha, &[PostMultiplied, PreMultiplied]).unwrap(),
        PreMultiplied
    );
    assert_eq!(
        gpu::presentation_alpha(gpu::wgpu::Backend::Metal, PostMultiplied),
        PreMultiplied
    );
    assert_eq!(
        gpu::presentation_alpha(gpu::wgpu::Backend::Vulkan, PostMultiplied),
        PostMultiplied
    );
}
