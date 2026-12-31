//! Host-owned winit event loop. Route each OS event to exactly one surface.
use quaui::UiSurfaceCursor as Cursor;
use quaui_desktop::gpu::WindowSurface;
use quaui_desktop::winit::{
    application::ApplicationHandler,
    dpi::{LogicalPosition, LogicalSize},
    event::{ElementState, Ime, KeyEvent, MouseButton, MouseScrollDelta, WindowEvent},
    event_loop::{ActiveEventLoop, EventLoop},
    keyboard::{Key as Logical, ModifiersState, NamedKey},
    window::{CursorIcon, ResizeDirection, WindowId},
};
use quaui_desktop::{
    create_window, refresh_frame_limits, window_command, CommandResult, WindowCommand, WindowKey,
    WindowOptions, WindowRegistry,
};
use quaui_todo::Todos;
use std::error::Error;
use std::time::Instant;

use super::input::{Host, Key, LINE_HEIGHT};
use super::render::Renderer;

pub fn run(windows: Vec<WindowOptions>) -> Result<(), Box<dyn Error>> {
    let event_loop = EventLoop::new()?;
    let mut app = App {
        windows: WindowRegistry::default(),
        initial: windows,
        error: None,
    };
    event_loop.run_app(&mut app)?;
    app.error.map_or(Ok(()), Err)
}

struct App {
    windows: WindowRegistry<Pane, Todos>,
    initial: Vec<WindowOptions>,
    error: Option<Box<dyn Error>>,
}

struct Pane {
    host: Host,
    renderer: Renderer,
    view: WindowSurface,
    options: WindowOptions,
    modifiers: ModifiersState,
    cursor: Cursor,
    pointer: Option<(f32, f32)>,
    ime: bool,
    pending_dpi_change: bool,
    /// The zero of the host clock.
    opened: Instant,
}

enum PaneAction {
    None,
    Close,
    Open,
}

impl App {
    fn open(
        &mut self,
        event_loop: &ActiveEventLoop,
        options: WindowOptions,
        model: Todos,
    ) -> Result<(), Box<dyn Error>> {
        let window =
            create_window(Some(event_loop), &options)?.ok_or("expected a desktop target")?;
        let view = pollster::block_on(WindowSurface::new(event_loop, window, &options))?;
        let (width, height) = view.logical_size();
        let mut host = Host::new(model, width, height, options.transparent)?;
        let parent = view.window.clone();
        host.set_file_picker(move |control| quaui_desktop::pick_files(control, Some(&parent)));
        let renderer = Renderer::new(&view.device, &view.queue, view.format);
        view.window.request_redraw();
        self.windows.open(Pane {
            host,
            renderer,
            view,
            options,
            cursor: Cursor::Default,
            modifiers: ModifiersState::empty(),
            pointer: None,
            ime: false,
            pending_dpi_change: false,
            opened: Instant::now(),
        });
        Ok(())
    }

    fn route(
        &mut self,
        event_loop: &ActiveEventLoop,
        key: WindowKey,
        event: WindowEvent,
    ) -> Result<(), Box<dyn Error>> {
        let messages = self.windows.take_messages(key).unwrap();
        let pane = self.windows.get_mut(key).unwrap();
        // A message carries a full model snapshot. A newer one supersedes earlier snapshots.
        if let Some(last) = messages.into_iter().last() {
            pane.host.adopt(last.payload);
            pane.sync();
        }
        let action = pane.event(event)?;
        if pane.host.model_changed {
            pane.host.model_changed = false;
            let model = pane.host.model().clone();
            let peers: Vec<_> = self
                .windows
                .iter()
                .filter_map(|(peer, _)| (peer != key).then_some(peer))
                .collect();
            for peer in peers {
                self.windows
                    .post(key, peer, model.clone())
                    .expect("both panes are open");
                self.windows.get(peer).unwrap().view.window.request_redraw();
            }
        }
        match action {
            PaneAction::Close => {
                self.windows.close(key);
                if self.windows.is_empty() {
                    event_loop.exit();
                }
            }
            PaneAction::Open => {
                let pane = self.windows.get(key).unwrap();
                self.open(event_loop, pane.options.clone(), pane.host.model().clone())?;
            }
            PaneAction::None => {}
        }
        Ok(())
    }
}

impl ApplicationHandler for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        for options in std::mem::take(&mut self.initial) {
            if let Err(error) = self.open(event_loop, options, Todos::new()) {
                self.error = Some(error);
                event_loop.exit();
                break;
            }
        }
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, id: WindowId, event: WindowEvent) {
        let key = self
            .windows
            .iter()
            .find_map(|(key, pane)| (pane.view.window.id() == id).then_some(key));
        if let Some(key) = key {
            if let Err(error) = self.route(event_loop, key, event) {
                self.error = Some(error);
                event_loop.exit();
            }
        }
    }
}

impl Pane {
    fn event(&mut self, event: WindowEvent) -> Result<PaneAction, Box<dyn Error>> {
        self.host
            .set_time(self.opened.elapsed().as_secs_f64() * 1000.0);
        match &event {
            WindowEvent::Destroyed => return Ok(PaneAction::Close),
            WindowEvent::Resized(size) => self.view.resize(*size),
            WindowEvent::ScaleFactorChanged { .. } => {
                self.pending_dpi_change = true;
                self.view.scale_factor_changed();
                return Ok(PaneAction::None);
            }
            _ => {}
        }
        let viewport = self.view.viewport();
        let dpi_changed = viewport.drawable() && std::mem::take(&mut self.pending_dpi_change);
        if dpi_changed {
            refresh_frame_limits(&self.view.window, &self.options);
        }
        if viewport.drawable() {
            let (width, height) = viewport.logical_size();
            self.host.resize(width, height);
        }
        let scale = viewport.scale_factor();
        let repaint = match event {
            WindowEvent::CloseRequested => {
                return Ok(if self.options.closable {
                    PaneAction::Close
                } else {
                    PaneAction::None
                })
            }
            WindowEvent::Resized(_) => true,
            WindowEvent::Occluded(occluded) => !occluded,
            WindowEvent::RedrawRequested => {
                self.host.animate();
                let (fonts, scene) = self.host.frame();
                self.view.present(|device, queue, target| {
                    self.renderer.render(device, queue, fonts, scene, target)?;
                    Ok(())
                })?;
                if self.host.animating() {
                    self.view.window.request_redraw();
                }
                false
            }
            WindowEvent::Focused(false) => {
                self.modifiers = ModifiersState::empty();
                self.host.window_blurred();
                true
            }
            WindowEvent::KeyboardInput { ref event, .. }
                if event.state.is_pressed()
                    && !event.repeat
                    && (self.modifiers.control_key() || self.modifiers.super_key()) =>
            {
                match event.logical_key.as_ref() {
                    Logical::Character("n") => return Ok(PaneAction::Open),
                    Logical::Character("w") if self.options.closable => {
                        return Ok(PaneAction::Close)
                    }
                    Logical::Character("m") => {
                        window_command(&self.view.window, &self.options, WindowCommand::Minimize)?;
                        false
                    }
                    _ => self.key(event),
                }
            }
            WindowEvent::CursorMoved { position, .. } => {
                let logical = position.to_logical::<f32>(scale);
                let p = (logical.x, logical.y);
                self.pointer = Some(p);
                self.host.pointer_moved(p.0, p.1)
            }
            WindowEvent::CursorLeft { .. } => {
                self.pointer = None;
                self.host.pointer_left()
            }
            WindowEvent::MouseInput {
                state,
                button: MouseButton::Left,
                ..
            } => {
                match state {
                    ElementState::Pressed if self.drag_chrome()? => return Ok(PaneAction::None),
                    ElementState::Pressed => self.host.pointer_down(),
                    ElementState::Released => self.host.pointer_up(),
                }
                true
            }
            WindowEvent::MouseInput {
                state: ElementState::Pressed,
                button: MouseButton::Right,
                ..
            } => {
                self.host.pointer_menu();
                true
            }
            WindowEvent::MouseWheel { delta, .. } => {
                let (x, y) = match delta {
                    MouseScrollDelta::LineDelta(x, y) => (x * LINE_HEIGHT, y * LINE_HEIGHT),
                    MouseScrollDelta::PixelDelta(pixels) => pixels.to_logical::<f32>(scale).into(),
                };
                self.host.wheel(x, y)
            }
            WindowEvent::ModifiersChanged(modifiers) => {
                self.modifiers = modifiers.state();
                false
            }
            WindowEvent::KeyboardInput { event, .. } if event.state.is_pressed() => {
                self.key(&event)
            }
            WindowEvent::Ime(Ime::Commit(text)) => self.host.insert(&text),
            WindowEvent::Ime(Ime::Preedit(text, cursor)) => {
                self.host.preedit(text, cursor.map(|(start, _)| start))
            }
            WindowEvent::Ime(Ime::Disabled) => self.host.preedit(String::new(), None),
            _ => false,
        };
        if repaint || dpi_changed {
            self.sync();
        }
        Ok(PaneAction::None)
    }

    // A thin resize border and a draggable top margin for undecorated windows.
    fn drag_chrome(&self) -> Result<bool, Box<dyn Error>> {
        if self.options.decorations {
            return Ok(false);
        }
        let Some((x, y)) = self.pointer else {
            return Ok(false);
        };
        let (w, h) = self.view.logical_size();
        let edge = match (x < 6.0, x >= w - 6.0, y < 6.0, y >= h - 6.0) {
            (true, _, true, _) => Some(ResizeDirection::NorthWest),
            (_, true, true, _) => Some(ResizeDirection::NorthEast),
            (true, _, _, true) => Some(ResizeDirection::SouthWest),
            (_, true, _, true) => Some(ResizeDirection::SouthEast),
            (true, _, _, _) => Some(ResizeDirection::West),
            (_, true, _, _) => Some(ResizeDirection::East),
            (_, _, true, _) => Some(ResizeDirection::North),
            (_, _, _, true) => Some(ResizeDirection::South),
            _ => None,
        };
        let command = match edge {
            Some(edge) if self.options.resizable => WindowCommand::Resize(edge),
            _ if y < 24.0 => WindowCommand::Drag,
            _ => return Ok(false),
        };
        Ok(window_command(&self.view.window, &self.options, command)? == CommandResult::Applied)
    }

    fn key(&mut self, event: &KeyEvent) -> bool {
        let shortcut = self.modifiers.super_key() || self.modifiers.control_key();
        let editing = self.host.editing();
        let key = match &event.logical_key {
            Logical::Named(NamedKey::Tab) => Some(Key::Tab {
                back: self.modifiers.shift_key(),
            }),
            Logical::Named(NamedKey::Enter) => Some(Key::Enter),
            // In a field, Space arrives as text.
            Logical::Named(NamedKey::Space) if !editing => Some(Key::Space),
            Logical::Named(NamedKey::Escape) => Some(Key::Escape),
            // Command-arrow jumps to the ends of the line on macOS.
            Logical::Named(NamedKey::ArrowLeft) if self.modifiers.super_key() => Some(Key::Home),
            Logical::Named(NamedKey::ArrowRight) if self.modifiers.super_key() => Some(Key::End),
            Logical::Named(NamedKey::ArrowLeft) => Some(Key::Left),
            Logical::Named(NamedKey::ArrowRight) => Some(Key::Right),
            Logical::Named(NamedKey::ArrowUp) => Some(Key::Up),
            Logical::Named(NamedKey::ArrowDown) => Some(Key::Down),
            Logical::Named(NamedKey::PageUp) => Some(Key::PageUp),
            Logical::Named(NamedKey::PageDown) => Some(Key::PageDown),
            Logical::Named(NamedKey::Home) => Some(Key::Home),
            Logical::Named(NamedKey::End) => Some(Key::End),
            Logical::Named(NamedKey::Backspace) => Some(Key::Backspace),
            Logical::Named(NamedKey::Delete) => Some(Key::Delete),
            Logical::Named(NamedKey::ContextMenu) => Some(Key::Menu),
            _ => None,
        };
        if let Some(key) = key {
            return self.host.key(key);
        }
        match &event.text {
            Some(text) if editing && !shortcut => self.host.insert(text),
            _ => false,
        }
    }

    /// Repaint and bring the cursor icon and IME state in line with the host.
    fn sync(&mut self) {
        let window = &self.view.window;
        window.request_redraw();
        let cursor = self.host.cursor();
        if cursor != self.cursor {
            self.cursor = cursor;
            window.set_cursor(match cursor {
                Cursor::Default => CursorIcon::Default,
                Cursor::Pointer => CursorIcon::Pointer,
                Cursor::Text => CursorIcon::Text,
                Cursor::Grab => CursorIcon::Grab,
                Cursor::Grabbing => CursorIcon::Grabbing,
                Cursor::Move => CursorIcon::Move,
                Cursor::ColResize => CursorIcon::ColResize,
                Cursor::RowResize => CursorIcon::RowResize,
                Cursor::NotAllowed => CursorIcon::NotAllowed,
            });
        }
        let editing = self.host.editing();
        if editing != self.ime {
            self.ime = editing;
            window.set_ime_allowed(editing);
        }
        if let Some(caret) = self.host.ime_area().filter(|_| editing) {
            window.set_ime_cursor_area(
                LogicalPosition::new(caret.x, caret.y),
                LogicalSize::new(caret.w.max(1.0), caret.h),
            );
        }
    }
}
