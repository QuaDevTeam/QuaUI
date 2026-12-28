//! One reusable attachment per active opacity depth, in target coordinates.
use super::{Ink, Instance};
use bytemuck::Zeroable;

impl Instance {
    pub(super) fn layer(ink: Ink, opacity: f32) -> Self {
        let [x, y, right, bottom] = [ink.left, ink.top, ink.right, ink.bottom].map(|v| v as f32);
        Self {
            rect: [x, y, right - x, bottom - y],
            clip: [x, y, right, bottom],
            fill: [0., 0., 0., opacity],
            ..Self::zeroed()
        }
    }
}

pub(super) struct Layer {
    pub(super) view: wgpu::TextureView,
    pub(super) sample: wgpu::BindGroup,
    pub(super) size: (u32, u32),
}

impl Layer {
    pub(super) fn layout(device: &wgpu::Device) -> wgpu::BindGroupLayout {
        device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("opacity source"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: false },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            }],
        })
    }

    pub(super) fn new(
        device: &wgpu::Device,
        layout: &wgpu::BindGroupLayout,
        format: wgpu::TextureFormat,
        size: (u32, u32),
    ) -> Self {
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("opacity layer"),
            size: wgpu::Extent3d {
                width: size.0,
                height: size.1,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });
        let view = texture.create_view(&Default::default());
        let sample = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("opacity source"),
            layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(&view),
            }],
        });
        Self { view, sample, size }
    }
}
