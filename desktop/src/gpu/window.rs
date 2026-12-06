use super::{alpha_mode, instance_descriptor, WindowCompositor, WindowOptions};
use crate::WindowViewport;
use quaui_display::{DisplayRefresh, WindowRefresh};
use std::{error::Error, sync::Arc};
use winit::{dpi::PhysicalSize, event_loop::ActiveEventLoop, window::Window};

/// Non-sRGB render target for one frame. Clear with the supplied color or
/// your application's own premultiplied background.
pub struct FrameTarget<'a> {
    pub view: &'a wgpu::TextureView,
    pub size: (u32, u32),
    pub scale: f32,
    pub clear: wgpu::Color,
}

enum Presentation {
    Swapchain {
        surface: wgpu::Surface<'static>,
        instance: wgpu::Instance,
        adapter: wgpu::Adapter,
        dxgi_gpu: Option<(u32, i32)>,
        supports_immediate: bool,
        config: wgpu::SurfaceConfiguration,
    },
    #[cfg(any(target_os = "linux", target_os = "windows"))]
    Buffered(super::buffered::BufferedPresenter),
}

struct Setup {
    presentation: Presentation,
    format: wgpu::TextureFormat,
    alpha: wgpu::CompositeAlphaMode,
    device: wgpu::Device,
    queue: wgpu::Queue,
}

fn present_mode(
    output: DisplayRefresh,
    dxgi_gpu: Option<(u32, i32)>,
    immediate: bool,
) -> wgpu::PresentMode {
    if dxgi_gpu.is_some_and(|luid| output.allows_dxgi_immediate(luid, immediate)) {
        wgpu::PresentMode::Immediate
    } else {
        wgpu::PresentMode::Fifo
    }
}

async fn window_device(
    instance: &wgpu::Instance,
    surface: &wgpu::Surface<'_>,
    _opaque: bool,
) -> Result<(wgpu::Adapter, wgpu::Device, wgpu::Queue), Box<dyn Error>> {
    let adapter = instance
        .request_adapter(&wgpu::RequestAdapterOptions {
            compatible_surface: Some(surface),
            ..Default::default()
        })
        .await?;
    // wgpu enumerates Vulkan first on Windows. Keep the selected GPU and
    // prefer its DXGI surface so a later move to a VRR display can use it.
    #[cfg(windows)]
    {
        let info = adapter.get_info();
        if _opaque
            && info.backend == wgpu::Backend::Vulkan
            && matches!(info.vendor, 0x1002 | 0x10de)
        {
            let mut matching = instance
                .enumerate_adapters(wgpu::Backends::DX12)
                .await
                .into_iter()
                .filter(|candidate| {
                    let other = candidate.get_info();
                    (other.vendor, other.device) == (info.vendor, info.device)
                });
            if let (Some(candidate), None) = (matching.next(), matching.next()) {
                if surface
                    .get_capabilities(&candidate)
                    .present_modes
                    .contains(&wgpu::PresentMode::Immediate)
                {
                    if let Ok((device, queue)) = candidate
                        .request_device(&super::device_descriptor(&candidate))
                        .await
                    {
                        return Ok((candidate, device, queue));
                    }
                }
            }
        }
    }
    let (device, queue) = adapter
        .request_device(&super::device_descriptor(&adapter))
        .await?;
    Ok((adapter, device, queue))
}

async fn setup(
    event_loop: &ActiveEventLoop,
    window: &Arc<Window>,
    options: &WindowOptions,
    output: DisplayRefresh,
) -> Result<Setup, Box<dyn Error>> {
    let instance = wgpu::Instance::new(instance_descriptor(
        event_loop.owned_display_handle(),
        options,
    ));
    let surface = instance.create_surface(window.clone())?;
    let (adapter, device, queue) =
        window_device(&instance, &surface, !options.needs_alpha()).await?;
    let caps = surface.get_capabilities(&adapter);
    #[cfg(windows)]
    let dxgi_gpu = if options.needs_alpha() {
        None
    } else {
        // SAFETY: only read the adapter descriptor while wgpu holds the HAL guard.
        unsafe {
            adapter
                .as_hal::<wgpu::hal::api::Dx12>()
                .and_then(|hal| hal.raw_adapter().GetDesc1().ok())
        }
        .map(|desc| (desc.AdapterLuid.LowPart, desc.AdapterLuid.HighPart))
    };
    #[cfg(not(windows))]
    let dxgi_gpu = None;
    let supports_immediate = caps.present_modes.contains(&wgpu::PresentMode::Immediate);
    let alpha = alpha_mode(options, &caps.alpha_modes);
    #[cfg(target_os = "linux")]
    if options.needs_alpha()
        && (alpha.is_err() || adapter.get_info().device_type == wgpu::DeviceType::Cpu)
    {
        if let Some(native) = super::x11_present::X11Presenter::new(window)? {
            return Ok(Setup {
                presentation: Presentation::Buffered(super::buffered::BufferedPresenter::new(
                    native,
                )),
                format: wgpu::TextureFormat::Bgra8Unorm,
                alpha: wgpu::CompositeAlphaMode::PreMultiplied,
                device,
                queue,
            });
        }
    }
    let alpha = alpha?;
    let pixel_alpha = super::presentation_alpha(adapter.get_info().backend, alpha);
    let swapchain = caps
        .formats
        .iter()
        .copied()
        .find(|f| !f.is_srgb())
        .or_else(|| caps.formats.first().copied())
        .ok_or("window surface supports no formats")?;
    let format = swapchain.remove_srgb_suffix();
    let size = window.inner_size();
    let config = wgpu::SurfaceConfiguration {
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
        format: swapchain,
        color_space: wgpu::SurfaceColorSpace::Auto,
        width: size.width.max(1),
        height: size.height.max(1),
        present_mode: present_mode(output, dxgi_gpu, supports_immediate),
        desired_maximum_frame_latency: 2,
        alpha_mode: alpha,
        view_formats: if swapchain == format {
            Vec::new()
        } else {
            vec![format]
        },
    };
    let scope = device.push_error_scope(wgpu::ErrorFilter::Validation);
    surface.configure(&device, &config);
    if let Some(error) = scope.pop().await {
        return Err(error.into());
    }
    Ok(Setup {
        presentation: Presentation::Swapchain {
            surface,
            instance,
            adapter,
            dxgi_gpu,
            supports_immediate,
            config,
        },
        format,
        alpha: pixel_alpha,
        device,
        queue,
    })
}

#[cfg(target_os = "windows")]
async fn layered_setup(window: &Window) -> Result<Setup, Box<dyn Error>> {
    // A layered window has no DXGI dependency. Use an offscreen adapter, including
    // Vulkan on machines whose DirectComposition path is unavailable.
    let instance =
        wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle().with_env());
    let adapter = instance.request_adapter(&Default::default()).await?;
    let (device, queue) = adapter
        .request_device(&super::device_descriptor(&adapter))
        .await?;
    let native = super::win32_present::LayeredPresenter::new(window)?;
    Ok(Setup {
        presentation: Presentation::Buffered(super::buffered::BufferedPresenter::new(native)),
        format: wgpu::TextureFormat::Bgra8Unorm,
        alpha: wgpu::CompositeAlphaMode::PreMultiplied,
        device,
        queue,
    })
}

/// The presentation target and GPU state for one native window. The native
/// surface is dropped before the winit window that owns its handle.
pub struct WindowSurface {
    compositor: Option<WindowCompositor>,
    presentation: Presentation,
    refresh: WindowRefresh,
    viewport: WindowViewport,
    pending_scale: bool,
    radius: f32,
    alpha: wgpu::CompositeAlphaMode,
    clear: wgpu::Color,
    pub format: wgpu::TextureFormat,
    pub device: wgpu::Device,
    pub queue: wgpu::Queue,
    pub window: Arc<Window>,
}

impl WindowSurface {
    pub async fn new(
        event_loop: &ActiveEventLoop,
        window: Arc<Window>,
        options: &WindowOptions,
    ) -> Result<Self, Box<dyn Error>> {
        options.validate()?;
        if options.mode == crate::WindowMode::Headless {
            return Err("headless targets render to an offscreen texture".into());
        }
        let mut refresh = WindowRefresh::default();
        let result = setup(event_loop, &window, options, refresh.sample(&window)).await;
        #[cfg(target_os = "windows")]
        let result = match result {
            Err(error) if options.needs_alpha() && !options.decorations => layered_setup(&window)
                .await
                .map_err(|fallback| -> Box<dyn Error> {
                    format!("DirectComposition: {error}; layered window: {fallback}").into()
                }),
            other => other,
        };
        let Setup {
            presentation,
            format,
            alpha,
            device,
            queue,
        } = result?;
        let compositor = (options.corner_radius > 0.0
            || alpha == wgpu::CompositeAlphaMode::PostMultiplied)
            .then(|| WindowCompositor::new(&device, format));
        Ok(Self {
            compositor,
            presentation,
            refresh,
            viewport: WindowViewport::from_window(&window),
            pending_scale: false,
            radius: options.corner_radius as f32,
            alpha,
            clear: if options.transparent {
                wgpu::Color::TRANSPARENT
            } else {
                wgpu::Color::WHITE
            },
            format,
            device,
            queue,
            window,
        })
    }

    pub fn logical_size(&self) -> (f32, f32) {
        self.viewport.logical_size()
    }

    /// Last sampled display setting and the configured swapchain mode. Buffered
    /// composition has no swapchain; the panel's instantaneous Hz is external.
    pub fn presentation_timing(&self) -> (DisplayRefresh, Option<wgpu::PresentMode>) {
        let mode = match &self.presentation {
            Presentation::Swapchain { config, .. } => Some(config.present_mode),
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            Presentation::Buffered(_) => None,
        };
        (self.refresh.current(), mode)
    }

    /// Record a resize immediately. Reconfigure the GPU only for the next drawable frame.
    pub fn resize(&mut self, size: PhysicalSize<u32>) {
        self.viewport = WindowViewport::for_window(&self.window, size);
        self.pending_scale = false;
    }

    /// Call from ScaleFactorChanged. Winit may apply its suggested size after
    /// the event handler returns. Sample the final pair when input or paint resumes.
    pub fn scale_factor_changed(&mut self) {
        self.pending_scale = true;
        self.window.request_redraw();
    }

    pub fn viewport(&mut self) -> WindowViewport {
        if self.pending_scale || self.viewport.scale_factor() != self.window.scale_factor() {
            self.viewport = WindowViewport::from_window(&self.window);
            self.pending_scale = false;
        }
        self.viewport
    }

    pub fn present(
        &mut self,
        paint: impl FnOnce(&wgpu::Device, &wgpu::Queue, FrameTarget<'_>) -> Result<(), Box<dyn Error>>,
    ) -> Result<(), Box<dyn Error>> {
        let viewport = self.viewport();
        if !viewport.drawable() {
            return Ok(());
        }
        let physical = viewport.physical_size();
        let limit = self.device.limits().max_texture_dimension_2d;
        if physical.width > limit || physical.height > limit {
            return Err(format!(
                "window {}x{} exceeds the GPU texture limit of {limit}",
                physical.width, physical.height
            )
            .into());
        }
        let size = (physical.width, physical.height);
        let scale = viewport.scale_factor() as f32;
        let output = self.refresh.sample(&self.window);
        let draw = |target: &wgpu::TextureView| -> Result<(), Box<dyn Error>> {
            let view = match &mut self.compositor {
                Some(compositor) => compositor.target(&self.device, size),
                None => target,
            };
            paint(
                &self.device,
                &self.queue,
                FrameTarget {
                    view,
                    size,
                    scale,
                    clear: self.clear,
                },
            )?;
            if let Some(compositor) = &self.compositor {
                compositor.finish(
                    &self.device,
                    &self.queue,
                    target,
                    self.radius * scale,
                    self.alpha,
                );
            }
            self.window.pre_present_notify();
            Ok(())
        };
        match &mut self.presentation {
            #[cfg(any(target_os = "linux", target_os = "windows"))]
            Presentation::Buffered(blit) => {
                let view = blit.view(&self.device, size)?;
                draw(&view)?;
                blit.present(&self.device, &self.queue)
            }
            Presentation::Swapchain {
                surface,
                instance,
                adapter,
                dxgi_gpu,
                supports_immediate,
                config,
            } => {
                let mode = present_mode(output, *dxgi_gpu, *supports_immediate);
                if (config.width, config.height) != size || config.present_mode != mode {
                    config.width = size.0;
                    config.height = size.1;
                    config.present_mode = mode;
                    surface.configure(&self.device, config);
                }
                let (frame, suboptimal) = match surface.get_current_texture() {
                    wgpu::CurrentSurfaceTexture::Success(frame) => (frame, false),
                    wgpu::CurrentSurfaceTexture::Suboptimal(frame) => (frame, true),
                    wgpu::CurrentSurfaceTexture::Occluded => return Ok(()),
                    wgpu::CurrentSurfaceTexture::Timeout => {
                        self.window.request_redraw();
                        return Ok(());
                    }
                    wgpu::CurrentSurfaceTexture::Lost => {
                        *surface = instance.create_surface(self.window.clone())?;
                        *supports_immediate = surface
                            .get_capabilities(adapter)
                            .present_modes
                            .contains(&wgpu::PresentMode::Immediate);
                        config.present_mode = present_mode(output, *dxgi_gpu, *supports_immediate);
                        surface.configure(&self.device, config);
                        self.window.request_redraw();
                        return Ok(());
                    }
                    wgpu::CurrentSurfaceTexture::Outdated => {
                        surface.configure(&self.device, config);
                        self.window.request_redraw();
                        return Ok(());
                    }
                    wgpu::CurrentSurfaceTexture::Validation => {
                        return Err("the window surface failed validation".into())
                    }
                };
                let view = frame.texture.create_view(&wgpu::TextureViewDescriptor {
                    format: Some(self.format),
                    ..Default::default()
                });
                draw(&view)?;
                self.queue.present(frame);
                if suboptimal {
                    surface.configure(&self.device, config);
                }
                Ok(())
            }
        }
    }
}
