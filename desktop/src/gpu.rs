//! Optional wgpu 30 presentation for a host that paints premultiplied RGBA.
//! The same final pass can draw to a swapchain or an offscreen RGBA texture.
use super::WindowOptions;
use wgpu::CompositeAlphaMode as Alpha;

pub use wgpu;

/// Use the adapter's native drawable resolution for windows and large exports.
pub fn device_descriptor(adapter: &wgpu::Adapter) -> wgpu::DeviceDescriptor<'static> {
    let supported = adapter.limits();
    let required_limits = wgpu::Limits {
        max_buffer_size: supported.max_buffer_size,
        ..wgpu::Limits::default().using_resolution(supported)
    };
    wgpu::DeviceDescriptor {
        required_limits,
        ..Default::default()
    }
}

/// Select a composition-capable swapchain on Windows. Other platforms use
/// their normal backend and the alpha modes reported by the created surface.
pub fn instance_descriptor(
    display: winit::event_loop::OwnedDisplayHandle,
    options: &WindowOptions,
) -> wgpu::InstanceDescriptor {
    let descriptor = wgpu::InstanceDescriptor::new_with_display_handle(Box::new(display));
    #[cfg(target_os = "windows")]
    if options.needs_alpha() {
        let mut descriptor = descriptor;
        descriptor.backends = wgpu::Backends::DX12;
        descriptor.backend_options.dx12.presentation_system =
            wgpu::Dx12SwapchainKind::DxgiFromVisual;
        return descriptor;
    }
    let _ = options;
    descriptor.with_env()
}

pub fn alpha_mode(options: &WindowOptions, modes: &[Alpha]) -> Result<Alpha, &'static str> {
    if !options.needs_alpha() {
        return Ok(Alpha::Auto);
    }
    // X11 Vulkan commonly exposes INHERIT on an ARGB visual. The X compositor
    // expects premultiplied color on the transparent window created by winit.
    let preferred: &[Alpha] = if cfg!(target_os = "linux") {
        &[Alpha::PreMultiplied, Alpha::PostMultiplied, Alpha::Inherit]
    } else {
        &[Alpha::PreMultiplied, Alpha::PostMultiplied]
    };
    preferred
        .iter()
        .copied()
        .find(|m| modes.contains(m))
        .ok_or("this surface has no compositable alpha mode")
}

/// Pixel encoding consumed by the desktop compositor. In wgpu 30 the Metal
/// backend advertises PostMultiplied to make the layer non-opaque, while
/// Core Animation reads its pixels as premultiplied (gfx-rs/wgpu#9922).
pub fn presentation_alpha(backend: wgpu::Backend, configured: Alpha) -> Alpha {
    if backend == wgpu::Backend::Metal && configured == Alpha::PostMultiplied {
        Alpha::PreMultiplied
    } else {
        configured
    }
}

pub struct WindowCompositor {
    pipeline: wgpu::RenderPipeline,
    uniform: wgpu::Buffer,
    format: wgpu::TextureFormat,
    input: Option<Input>,
}

struct Input {
    size: (u32, u32),
    view: wgpu::TextureView,
    group: wgpu::BindGroup,
}

impl WindowCompositor {
    /// The output and the paint target use the same non-sRGB view format.
    /// Opaque and premultiplied rectangular windows can paint directly.
    pub fn new(device: &wgpu::Device, format: wgpu::TextureFormat) -> Self {
        let shader = device.create_shader_module(wgpu::include_wgsl!("corners.wgsl"));
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("QuaUI window composition"),
            layout: None,
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: Default::default(),
            depth_stencil: None,
            multisample: Default::default(),
            multiview_mask: None,
            cache: None,
        });
        let uniform = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("QuaUI window corners"),
            size: 8,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        Self {
            pipeline,
            uniform,
            format,
            input: None,
        }
    }

    /// Render the entire client into this view, then call finish with its destination.
    pub fn target(&mut self, device: &wgpu::Device, size: (u32, u32)) -> &wgpu::TextureView {
        let input = &mut self.input;
        if input.as_ref().is_none_or(|i| i.size != size) {
            let texture = device.create_texture(&wgpu::TextureDescriptor {
                label: Some("QuaUI client content"),
                size: wgpu::Extent3d {
                    width: size.0,
                    height: size.1,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: self.format,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT
                    | wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            });
            let view = texture.create_view(&Default::default());
            let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("QuaUI client content"),
                layout: &self.pipeline.get_bind_group_layout(0),
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: wgpu::BindingResource::TextureView(&view),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: self.uniform.as_entire_binding(),
                    },
                ],
            });
            *input = Some(Input { size, view, group });
        }
        &input.as_ref().unwrap().view
    }

    pub fn finish(
        &self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        destination: &wgpu::TextureView,
        radius_px: f32,
        alpha: Alpha,
    ) {
        let input = self.input.as_ref().expect("call target before finish");
        let params = [
            radius_px,
            if alpha == Alpha::PostMultiplied {
                1.0
            } else {
                0.0
            },
        ];
        queue.write_buffer(&self.uniform, 0, bytemuck::cast_slice(&params));
        let mut encoder = device.create_command_encoder(&Default::default());
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("QuaUI composite window"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: destination,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &input.group, &[]);
            pass.draw(0..3, 0..1);
        }
        queue.submit([encoder.finish()]);
    }
}

mod window;
pub use window::{FrameTarget, WindowSurface};
mod offscreen;
pub use offscreen::OffscreenTarget;
#[cfg(any(target_os = "linux", target_os = "windows"))]
mod buffered;
#[cfg(target_os = "windows")]
mod win32_present;
#[cfg(target_os = "linux")]
mod x11_present;
