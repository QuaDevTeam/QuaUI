//! QUAUI_TEST_DISPLAY=1 cargo test --manifest-path desktop/Cargo.toml --test native_windows
use quaui_desktop::winit::{
    application::ApplicationHandler,
    event::WindowEvent,
    event_loop::{ActiveEventLoop, EventLoop},
    window::{ResizeDirection, WindowId},
};
use quaui_desktop::*;

struct Checks;

impl ApplicationHandler for Checks {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        let main = WindowOptions {
            title: "QuaUI window test".into(),
            size_basis: WindowSizeBasis::Outer,
            size: WindowSize::new(480., 360.),
            min_size: Some(WindowSize::new(320., 240.)),
            max_size: Some(WindowSize::new(800., 640.)),
            ..Default::default()
        };
        let primary = create_window(Some(event_loop), &main).unwrap().unwrap();
        let config = WindowOptions {
            title: "QuaUI palette test".into(),
            ..WindowOptions::floating(WindowSize::new(240., 160.))
        };
        let palette = create_window(Some(event_loop), &config).unwrap().unwrap();
        assert_ne!(primary.id(), palette.id());
        let next = WindowOptions {
            title: "QuaUI updated palette".into(),
            closable: false,
            ..config.clone()
        };
        assert_eq!(
            update_window(&palette, &config, &next).unwrap(),
            WindowUpdate::Applied
        );
        for command in [
            WindowCommand::Minimize,
            WindowCommand::ToggleMaximize,
            WindowCommand::Resize(ResizeDirection::East),
            WindowCommand::Close,
        ] {
            assert_eq!(
                window_command(&palette, &next, command).unwrap(),
                CommandResult::Disabled
            );
        }
        assert_eq!(
            update_window(
                &palette,
                &next,
                &WindowOptions {
                    transparent: true,
                    ..next.clone()
                }
            )
            .unwrap(),
            WindowUpdate::Recreate
        );
        assert_eq!(
            window_command(&primary, &main, WindowCommand::Close).unwrap(),
            CommandResult::CloseRequested
        );
        drop(primary);
        assert_eq!(
            update_window(&palette, &next, &config).unwrap(),
            WindowUpdate::Applied
        );
        assert_eq!(
            window_command(&palette, &config, WindowCommand::Close).unwrap(),
            CommandResult::CloseRequested
        );
        drop(palette);
        event_loop.exit();
    }

    fn window_event(&mut self, _: &ActiveEventLoop, _: WindowId, _: WindowEvent) {}
}

fn main() {
    if std::env::var_os("QUAUI_TEST_DISPLAY").is_some() {
        EventLoop::new().unwrap().run_app(&mut Checks).unwrap();
        println!("Created two windows, applied live settings, checked disabled commands, and closed independently.");
    } else {
        println!("Set QUAUI_TEST_DISPLAY=1 to run the native window-manager checks.");
    }
}
