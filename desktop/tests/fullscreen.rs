//! QUAUI_TEST_DISPLAY=1 cargo test --all-features --test fullscreen
use quaui_desktop::{
    create_window,
    gpu::{wgpu, WindowSurface},
    update_window,
    winit::{
        application::ApplicationHandler,
        event::WindowEvent,
        event_loop::{ActiveEventLoop, ControlFlow, EventLoop},
        window::{Fullscreen, WindowId},
    },
    WindowMode, WindowOptions, WindowSize, WindowUpdate,
};
use std::time::{Duration, Instant};

struct Check {
    options: WindowOptions,
    surface: Option<WindowSurface>,
    phase: usize,
    deadline: Instant,
    next_redraw: Instant,
    phase_started: Instant,
    second_output: bool,
    destination: Option<quaui_desktop::winit::monitor::MonitorHandle>,
}

impl ApplicationHandler for Check {
    fn resumed(&mut self, events: &ActiveEventLoop) {
        if self.surface.is_some() {
            return;
        }
        let window = create_window(Some(events), &self.options).unwrap().unwrap();
        self.surface =
            Some(pollster::block_on(WindowSurface::new(events, window, &self.options)).unwrap());
    }

    fn window_event(&mut self, events: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        let Some(surface) = self.surface.as_mut() else {
            return;
        };
        match event {
            WindowEvent::Resized(size) => surface.resize(size),
            WindowEvent::ScaleFactorChanged { .. } => surface.scale_factor_changed(),
            WindowEvent::RedrawRequested => {
                let mut drawn = None;
                surface
                    .present(|device, queue, target| {
                        let mut encoder = device.create_command_encoder(&Default::default());
                        let pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                                view: target.view,
                                depth_slice: None,
                                resolve_target: None,
                                ops: wgpu::Operations {
                                    load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                                    store: wgpu::StoreOp::Store,
                                },
                            })],
                            ..Default::default()
                        });
                        drop(pass);
                        queue.submit([encoder.finish()]);
                        drawn = Some(target.size);
                        Ok(())
                    })
                    .unwrap();
                let Some(monitor) = surface.window.current_monitor() else {
                    return;
                };
                let fullscreen =
                    matches!(surface.window.fullscreen(), Some(Fullscreen::Borderless(_)));
                let monitor_size = monitor.size();
                let Some(size) = drawn else { return };
                if fullscreen != (self.phase != 1)
                    || (size == (monitor_size.width, monitor_size.height)) != fullscreen
                {
                    return;
                }
                if self
                    .destination
                    .as_ref()
                    .is_some_and(|output| output != &monitor)
                {
                    return;
                }
                // The drawable can reach its final dimensions before AppKit
                // finishes its asynchronous fullscreen animation.
                if self.phase_started.elapsed() < Duration::from_secs(1) {
                    return;
                }
                let (refresh, mode) = surface.presentation_timing();
                assert_eq!(refresh.borderless_fullscreen, fullscreen);
                if !fullscreen || refresh.dxgi_vrr_adapter().is_none() {
                    assert_eq!(mode, Some(wgpu::PresentMode::Fifo));
                }
                #[cfg(target_os = "linux")]
                assert_eq!(
                    refresh.nominal_millihertz,
                    monitor.refresh_rate_millihertz().filter(|&rate| rate > 0)
                );
                println!("monitor={:?} fullscreen={fullscreen} target={size:?} mode={mode:?} display={refresh:?}", monitor.name());
                self.phase += 1;
                self.phase_started = Instant::now();
                if self.phase == 3 && self.second_output {
                    let next = surface
                        .window
                        .available_monitors()
                        .find(|m| *m != monitor)
                        .expect("second test output");
                    surface
                        .window
                        .set_fullscreen(Some(Fullscreen::Borderless(Some(next.clone()))));
                    self.destination = Some(next);
                    return;
                }
                if self.phase >= 3 {
                    events.exit();
                    return;
                }
                let next = WindowOptions {
                    mode: if fullscreen {
                        WindowMode::Windowed
                    } else {
                        WindowMode::Fullscreen
                    },
                    ..self.options.clone()
                };
                assert_eq!(
                    update_window(&surface.window, &self.options, &next).unwrap(),
                    WindowUpdate::Applied
                );
                self.options = next;
            }
            WindowEvent::CloseRequested => events.exit(),
            _ => {}
        }
    }

    fn about_to_wait(&mut self, events: &ActiveEventLoop) {
        let now = Instant::now();
        if now >= self.deadline {
            if let Some(s) = &self.surface {
                eprintln!(
                    "deadline in phase {}, fullscreen={:?}, size={:?}",
                    self.phase,
                    s.window.fullscreen(),
                    s.window.inner_size()
                );
            }
            events.exit();
            return;
        }
        if now >= self.next_redraw {
            if let Some(surface) = &self.surface {
                surface.window.request_redraw();
            }
            self.next_redraw = now + Duration::from_millis(16);
        }
        events.set_control_flow(ControlFlow::WaitUntil(self.next_redraw));
    }
}

fn main() {
    if std::env::var_os("QUAUI_TEST_DISPLAY").is_none() {
        return;
    }
    let now = Instant::now();
    let mut check = Check {
        options: WindowOptions {
            title: "QuaUI fullscreen test".into(),
            mode: WindowMode::Fullscreen,
            size: WindowSize::new(480., 320.),
            ..Default::default()
        },
        surface: None,
        phase: 0,
        deadline: now + Duration::from_secs(15),
        next_redraw: now,
        phase_started: now,
        second_output: std::env::var_os("QUAUI_TEST_SECOND_OUTPUT").is_some(),
        destination: None,
    };
    EventLoop::new().unwrap().run_app(&mut check).unwrap();
    assert_eq!(
        check.phase,
        if check.second_output { 4 } else { 3 },
        "expected each requested swapchain transition to finish"
    );
}
