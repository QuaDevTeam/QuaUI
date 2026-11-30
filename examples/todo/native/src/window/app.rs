//! The winit event loop: owns the window and GPU surface, translates input
//! into host calls and repaints when the frame changes.
use std::error::Error;
use std::sync::Arc;

use quaui_todo::{Todos, HEIGHT, MIN_HEIGHT, MIN_WIDTH, WIDTH};
use winit::application::ApplicationHandler;
use winit::dpi::{LogicalPosition, LogicalSize, PhysicalSize};
use winit::event::{ElementState, Ime, KeyEvent, MouseButton, MouseScrollDelta, WindowEvent};
use winit::event_loop::{ActiveEventLoop, EventLoop};
use winit::keyboard::{Key as Logical, ModifiersState, NamedKey};
use winit::window::{CursorIcon, Window, WindowId};

use super::input::{Cursor, Host, Key, LINE_HEIGHT};
use super::render::Renderer;

pub fn run() -> Result<(), Box<dyn Error>> {
    let event_loop = EventLoop::new()?;
    let mut app = App {
        host: Host::new(Todos::new(), WIDTH, HEIGHT),
        view: None,
        modifiers: ModifiersState::empty(),
        cursor: Cursor::Default,
        ime: false,
        error: None,
    };
    event_loop.run_app(&mut app)?;
    app.error.map_or(Ok(()), Err)
}

struct App {
    host: Host,
    view: Option<View>,
    modifiers: ModifiersState,
    cursor: Cursor,
    /// Whether the window currently accepts IME composition.
    ime: bool,
    error: Option<Box<dyn Error>>,
}

impl ApplicationHandler for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.view.is_some() {
            return;
        }
        let attributes = Window::default_attributes()
            .with_title("QuaUI Todo")
            .with_inner_size(LogicalSize::new(WIDTH, HEIGHT))
            .with_min_inner_size(LogicalSize::new(MIN_WIDTH, MIN_HEIGHT))
            .with_resizable(true);
        match View::new(event_loop, attributes) {
            Ok(view) => {
                let (width, height) = view.logical_size();
                self.host.resize(width, height);
                view.window.request_redraw();
                self.view = Some(view);
            }
            Err(error) => {
                self.error = Some(error);
                event_loop.exit();
            }
        }
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        let Some(view) = self.view.as_mut() else {
            return;
        };
        let scale = view.window.scale_factor() as f32;
        let repaint = match event {
            WindowEvent::CloseRequested => {
                event_loop.exit();
                false
            }
            WindowEvent::Resized(size) => {
                view.resize(size);
                let (width, height) = view.logical_size();
                self.host.resize(width, height);
                true
            }
            WindowEvent::Occluded(occluded) => !occluded,
            WindowEvent::RedrawRequested => {
                if let Err(error) = view.draw(&mut self.host) {
                    self.error = Some(error);
                    event_loop.exit();
                }
                false
            }
            WindowEvent::CursorMoved { position, .. } => self
                .host
                .pointer_moved(position.x as f32 / scale, position.y as f32 / scale),
            WindowEvent::CursorLeft { .. } => self.host.pointer_left(),
            WindowEvent::MouseInput {
                state,
                button: MouseButton::Left,
                ..
            } => {
                match state {
                    ElementState::Pressed => self.host.pointer_down(),
                    ElementState::Released => self.host.pointer_up(),
                }
                true
            }
            WindowEvent::MouseWheel { delta, .. } => self.host.wheel(match delta {
                MouseScrollDelta::LineDelta(_, lines) => lines * LINE_HEIGHT,
                MouseScrollDelta::PixelDelta(pixels) => pixels.y as f32 / scale,
            }),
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
        if repaint {
            self.sync();
        }
    }
}

impl App {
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
            Logical::Named(NamedKey::Home) => Some(Key::Home),
            Logical::Named(NamedKey::End) => Some(Key::End),
            Logical::Named(NamedKey::Backspace) => Some(Key::Backspace),
            Logical::Named(NamedKey::Delete) => Some(Key::Delete),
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
        let Some(view) = &self.view else {
            return;
        };
        let window = &view.window;
        window.request_redraw();
        let cursor = self.host.cursor();
        if cursor != self.cursor {
            self.cursor = cursor;
            window.set_cursor(match cursor {
                Cursor::Default => CursorIcon::Default,
                Cursor::Pointer => CursorIcon::Pointer,
                Cursor::Text => CursorIcon::Text,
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

/// The window and its GPU surface. Fields drop in order, so the surface goes
/// before the window it presents to.
struct View {
    renderer: Renderer,
    surface: wgpu::Surface<'static>,
    config: wgpu::SurfaceConfiguration,
    /// A non-sRGB view of the swapchain, so blending matches browsers.
    format: wgpu::TextureFormat,
    device: wgpu::Device,
    queue: wgpu::Queue,
    instance: wgpu::Instance,
    window: Arc<Window>,
}

impl View {
    fn new(
        event_loop: &ActiveEventLoop,
        attributes: winit::window::WindowAttributes,
    ) -> Result<Self, Box<dyn Error>> {
        let window = Arc::new(event_loop.create_window(attributes)?);
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_with_display_handle(
            Box::new(event_loop.owned_display_handle()),
        ));
        let surface = instance.create_surface(window.clone())?;
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            compatible_surface: Some(&surface),
            ..Default::default()
        }))?;
        let (device, queue) =
            pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default()))?;
        let caps = surface.get_capabilities(&adapter);
        let swapchain = caps
            .formats
            .iter()
            .copied()
            .find(|format| !format.is_srgb())
            .or_else(|| caps.formats.first().copied())
            .ok_or("the window surface supports no formats")?;
        let format = swapchain.remove_srgb_suffix();
        let size = window.inner_size();
        let config = wgpu::SurfaceConfiguration {
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            format: swapchain,
            color_space: wgpu::SurfaceColorSpace::Auto,
            width: size.width.max(1),
            height: size.height.max(1),
            present_mode: wgpu::PresentMode::AutoVsync,
            desired_maximum_frame_latency: 2,
            alpha_mode: caps
                .alpha_modes
                .first()
                .copied()
                .unwrap_or(wgpu::CompositeAlphaMode::Auto),
            view_formats: if format == swapchain {
                Vec::new()
            } else {
                vec![format]
            },
        };
        surface.configure(&device, &config);
        let renderer = Renderer::new(&device, &queue, format);
        Ok(Self {
            renderer,
            surface,
            config,
            format,
            device,
            queue,
            instance,
            window,
        })
    }

    fn logical_size(&self) -> (f32, f32) {
        let scale = self.window.scale_factor() as f32;
        (
            self.config.width as f32 / scale,
            self.config.height as f32 / scale,
        )
    }

    fn resize(&mut self, size: PhysicalSize<u32>) {
        if size.width == 0 || size.height == 0 {
            return;
        }
        self.config.width = size.width;
        self.config.height = size.height;
        self.surface.configure(&self.device, &self.config);
    }

    fn draw(&mut self, host: &mut Host) -> Result<(), Box<dyn Error>> {
        let (frame, suboptimal) = match self.surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(frame) => (frame, false),
            // Present this frame, then reconfigure for the next one.
            wgpu::CurrentSurfaceTexture::Suboptimal(frame) => (frame, true),
            // `WindowEvent::Occluded(false)` asks again once the window shows.
            wgpu::CurrentSurfaceTexture::Occluded => {
                return Ok(());
            }
            wgpu::CurrentSurfaceTexture::Timeout => {
                self.window.request_redraw();
                return Ok(());
            }
            wgpu::CurrentSurfaceTexture::Outdated => {
                self.surface.configure(&self.device, &self.config);
                self.window.request_redraw();
                return Ok(());
            }
            wgpu::CurrentSurfaceTexture::Lost => {
                self.surface = self.instance.create_surface(self.window.clone())?;
                self.surface.configure(&self.device, &self.config);
                self.window.request_redraw();
                return Ok(());
            }
            wgpu::CurrentSurfaceTexture::Validation => {
                return Err("the window surface failed validation".into());
            }
        };
        let target = frame.texture.create_view(&wgpu::TextureViewDescriptor {
            format: Some(self.format),
            ..Default::default()
        });
        let (fonts, scene) = host.frame();
        self.renderer.render(
            &self.device,
            &self.queue,
            fonts,
            scene,
            &target,
            (self.config.width, self.config.height),
            self.window.scale_factor() as f32,
        )?;
        self.window.pre_present_notify();
        self.queue.present(frame);
        if suboptimal {
            self.surface.configure(&self.device, &self.config);
        }
        Ok(())
    }
}
