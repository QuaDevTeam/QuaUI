//! Attach QuaUI to an existing winit event loop. The application owns the
//! loop and decides how long each visible or headless session lives.
use std::{error::Error, sync::Arc};

pub use quaui::window::*;
mod viewport;
pub use viewport::WindowViewport;
pub use winit;
#[cfg(feature = "file-picker")]
mod files;
#[cfg(feature = "file-picker")]
pub use files::{pick_files, FilePickerOptions};
use winit::dpi::{LogicalPosition, LogicalSize};
use winit::event_loop::ActiveEventLoop;
use winit::window::{Fullscreen, Window, WindowAttributes, WindowButtons, WindowLevel};

#[cfg(feature = "gpu")]
pub mod gpu;
#[cfg(target_os = "linux")]
mod x11;

fn enabled_buttons(options: &WindowOptions) -> WindowButtons {
    let mut buttons = WindowButtons::empty();
    buttons.set(WindowButtons::CLOSE, options.closable);
    buttons.set(WindowButtons::MINIMIZE, options.minimizable);
    buttons.set(WindowButtons::MAXIMIZE, options.maximizable);
    buttons
}

fn level(options: &WindowOptions) -> WindowLevel {
    if options.always_on_top {
        WindowLevel::AlwaysOnTop
    } else {
        WindowLevel::Normal
    }
}

// winit constrains the client. Convert outer-frame limits using this window's
// actual insets and DPI, including decorations supplied by the window manager.
fn frame_size(window: &Window, basis: WindowSizeBasis) -> LogicalSize<f64> {
    if basis == WindowSizeBasis::Outer {
        let inner = window.inner_size();
        let outer = window.outer_size();
        let scale = window.scale_factor();
        return LogicalSize::new(
            f64::from(outer.width.saturating_sub(inner.width)) / scale,
            f64::from(outer.height.saturating_sub(inner.height)) / scale,
        );
    }
    LogicalSize::new(0., 0.)
}

fn client_size(size: WindowSize, frame: LogicalSize<f64>) -> LogicalSize<f64> {
    LogicalSize::new(
        (size.width - frame.width).max(1.),
        (size.height - frame.height).max(1.),
    )
}

/// Recalculate whole-window limits after a DPI or native-decoration change.
pub fn refresh_frame_limits(window: &Window, options: &WindowOptions) {
    if options.size_basis == WindowSizeBasis::Outer {
        let frame = frame_size(window, options.size_basis);
        window.set_min_inner_size(options.min_size.map(|size| client_size(size, frame)));
        window.set_max_inner_size(options.max_size.map(|size| client_size(size, frame)));
    }
}

pub fn window_attributes(
    options: &WindowOptions,
) -> Result<Option<WindowAttributes>, &'static str> {
    options.validate()?;
    if options.mode == WindowMode::Headless {
        return Ok(None);
    }
    let size = |s: WindowSize| LogicalSize::new(s.width, s.height);
    let mut attrs = Window::default_attributes()
        .with_title(&options.title)
        .with_fullscreen(
            (options.mode == WindowMode::Fullscreen).then_some(Fullscreen::Borderless(None)),
        )
        .with_inner_size(size(options.size))
        .with_decorations(options.decorations)
        .with_resizable(options.resizable)
        .with_enabled_buttons(enabled_buttons(options))
        .with_transparent(options.needs_alpha())
        .with_window_level(level(options));
    if options.size_basis == WindowSizeBasis::Client {
        if let Some(min) = options.min_size {
            attrs = attrs.with_min_inner_size(size(min));
        }
        if let Some(max) = options.max_size {
            attrs = attrs.with_max_inner_size(size(max));
        }
    }
    if let Some(p) = options.position {
        attrs = attrs.with_position(LogicalPosition::new(p.x, p.y));
    }
    #[cfg(target_os = "windows")]
    if options.needs_alpha() {
        use winit::platform::windows::WindowAttributesExtWindows;
        attrs = attrs.with_no_redirection_bitmap(true);
    }
    Ok(Some(attrs))
}

/// Pass `None` for a display-free host. No native handle is created in headless mode.
pub fn create_window(
    event_loop: Option<&ActiveEventLoop>,
    options: &WindowOptions,
) -> Result<Option<Arc<Window>>, Box<dyn Error>> {
    let Some(mut attrs) = window_attributes(options)? else {
        return Ok(None);
    };
    // Give the window manager real windowed bounds to restore after fullscreen.
    let fullscreen = attrs.fullscreen.take();
    let window = event_loop
        .ok_or("creating a desktop window needs an active event loop")?
        .create_window(attrs)?;
    if options.size_basis == WindowSizeBasis::Outer {
        let frame = frame_size(&window, options.size_basis);
        refresh_frame_limits(&window, options);
        let _ = window.request_inner_size(client_size(options.size, frame));
    }
    if fullscreen.is_some() {
        window.set_fullscreen(Some(Fullscreen::Borderless(window.current_monitor())));
    }
    #[cfg(target_os = "linux")]
    if !options.closable || !options.maximizable || !options.minimizable {
        x11::apply_buttons(&window, options)?;
    }
    Ok(Some(Arc::new(window)))
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum WindowUpdate {
    Applied,
    Recreate,
}

/// Apply changed window-manager settings and retain user-moved/resized bounds
/// when their configured values stay the same. Fullscreen uses the same
/// window and drawable, so focus and input state survive the transition.
pub fn update_window(
    window: &Window,
    current: &WindowOptions,
    next: &WindowOptions,
) -> Result<WindowUpdate, Box<dyn Error>> {
    next.validate()?;
    if current.mode == WindowMode::Headless
        || next.mode == WindowMode::Headless
        || current.transparent != next.transparent
        || current.corner_radius != next.corner_radius
    {
        return Ok(WindowUpdate::Recreate);
    }
    if current.mode != next.mode {
        let fullscreen = (next.mode == WindowMode::Fullscreen)
            .then(|| Fullscreen::Borderless(window.current_monitor()));
        window.set_fullscreen(fullscreen);
    }
    let buttons = enabled_buttons(next);
    let buttons_changed = buttons != enabled_buttons(current);
    if current.resizable != next.resizable {
        window.set_resizable(next.resizable);
    }
    if current.decorations != next.decorations {
        window.set_decorations(next.decorations);
    }
    if buttons_changed {
        window.set_enabled_buttons(buttons);
    }
    #[cfg(target_os = "linux")]
    if buttons_changed || current.resizable != next.resizable {
        x11::apply_buttons(window, next)?;
    }
    if current.title != next.title {
        window.set_title(&next.title);
    }
    if current.always_on_top != next.always_on_top {
        window.set_window_level(level(next));
    }
    let frame_changed =
        current.size_basis != next.size_basis || current.decorations != next.decorations;
    let frame = if frame_changed
        || current.min_size != next.min_size
        || current.max_size != next.max_size
        || current.size != next.size
    {
        frame_size(window, next.size_basis)
    } else {
        LogicalSize::new(0., 0.)
    };
    let size = |s| client_size(s, frame);
    if frame_changed || current.min_size != next.min_size {
        window.set_min_inner_size(next.min_size.map(size));
    }
    if frame_changed || current.max_size != next.max_size {
        window.set_max_inner_size(next.max_size.map(size));
    }
    if current.size_basis != next.size_basis || current.size != next.size {
        let _ = window.request_inner_size(size(next.size));
    }
    if current.position != next.position {
        if let Some(p) = next.position {
            window.set_outer_position(LogicalPosition::new(p.x, p.y));
        }
    }
    Ok(WindowUpdate::Applied)
}

/// Commands for an authored title bar. CloseRequested must also respect `closable`.
#[derive(Clone, Copy, Debug)]
pub enum WindowCommand {
    Drag,
    Resize(winit::window::ResizeDirection),
    Minimize,
    ToggleMaximize,
    Close,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CommandResult {
    Applied,
    Disabled,
    CloseRequested,
}

pub fn window_command(
    window: &Window,
    options: &WindowOptions,
    command: WindowCommand,
) -> Result<CommandResult, winit::error::ExternalError> {
    match command {
        WindowCommand::Drag => window.drag_window()?,
        WindowCommand::Resize(edge) if options.resizable => window.drag_resize_window(edge)?,
        WindowCommand::Minimize if options.minimizable => window.set_minimized(true),
        WindowCommand::ToggleMaximize if options.maximizable => {
            window.set_maximized(!window.is_maximized())
        }
        WindowCommand::Close if options.closable => return Ok(CommandResult::CloseRequested),
        _ => return Ok(CommandResult::Disabled),
    }
    Ok(CommandResult::Applied)
}
