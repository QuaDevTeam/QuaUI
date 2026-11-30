//! Draws a [`Scene`] with one instanced quad pipeline and glyphon text.
//!
//! Boxes and text alternate in paint order. Items are grouped into batches of
//! boxes followed by text, and a box that overlaps text already queued in the
//! current batch starts the next batch, so nothing paints out of order.
use std::ops::Range;

use bytemuck::{Pod, Zeroable};
use glyphon::{
    Cache, Color, ColorMode, FontSystem, PrepareError, Resolution, SwashCache, TextArea, TextAtlas,
    TextBounds, TextRenderer, Viewport,
};
use wgpu::util::DeviceExt;

use super::scene::{Item, Quad, Rect, Rgba, Scene};
use super::text;

/// The page behind the root box, in case the surface leaves gaps.
const CLEAR: wgpu::Color = wgpu::Color::WHITE;

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Instance {
    rect: [f32; 4],
    fill: [f32; 4],
    stroke: [f32; 4],
    clip: [f32; 4],
    shape: [f32; 2],
    segment: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Globals {
    size: [f32; 2],
    _pad: [f32; 2],
}

/// Boxes that draw before the batch's text.
struct Batch {
    quads: Range<u32>,
    texts: Vec<usize>,
    /// Where queued text may paint, for overlap tests.
    ink: Vec<Rect>,
}

impl Batch {
    fn new(start: u32) -> Self {
        Self {
            quads: start..start,
            texts: Vec::new(),
            ink: Vec::new(),
        }
    }
}

pub struct Renderer {
    pipeline: wgpu::RenderPipeline,
    globals: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
    instances: wgpu::Buffer,
    atlas: TextAtlas,
    viewport: Viewport,
    swash: SwashCache,
    /// One glyphon renderer per batch; each owns its vertex buffer.
    text: Vec<TextRenderer>,
}

impl Renderer {
    /// `format` must be a non-sRGB view so blending happens on sRGB values,
    /// matching browsers and glyphon's web color mode.
    pub fn new(device: &wgpu::Device, queue: &wgpu::Queue, format: wgpu::TextureFormat) -> Self {
        let shader = device.create_shader_module(wgpu::include_wgsl!("quad.wgsl"));
        let globals = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("quad globals"),
            contents: bytemuck::bytes_of(&Globals {
                size: [1.0, 1.0],
                _pad: [0.0; 2],
            }),
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("quad globals"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("quad globals"),
            layout: &layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: globals.as_entire_binding(),
            }],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("quads"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let attributes = wgpu::vertex_attr_array![
            0 => Float32x4, 1 => Float32x4, 2 => Float32x4, 3 => Float32x4, 4 => Float32x2,
            5 => Float32x4
        ];
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("quads"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<Instance>() as u64,
                    step_mode: wgpu::VertexStepMode::Instance,
                    attributes: &attributes,
                })],
            },
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleStrip,
                ..Default::default()
            },
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            multiview_mask: None,
            cache: None,
        });
        let cache = Cache::new(device);
        let atlas = TextAtlas::with_color_mode(device, queue, &cache, format, ColorMode::Web);
        Self {
            pipeline,
            globals,
            bind_group,
            instances: instance_buffer(device, 256),
            viewport: Viewport::new(device, &cache),
            atlas,
            swash: SwashCache::new(),
            text: Vec::new(),
        }
    }

    /// Paint one frame into `target`, `size` physical pixels at `scale`
    /// physical pixels per logical pixel.
    #[allow(clippy::too_many_arguments)]
    pub fn render(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        fonts: &mut FontSystem,
        scene: &Scene,
        target: &wgpu::TextureView,
        size: (u32, u32),
        scale: f32,
    ) -> Result<(), PrepareError> {
        let (instances, batches) = batch(scene, scale);

        queue.write_buffer(
            &self.globals,
            0,
            bytemuck::bytes_of(&Globals {
                size: [size.0 as f32, size.1 as f32],
                _pad: [0.0; 2],
            }),
        );
        let needed = (instances.len() * std::mem::size_of::<Instance>()) as u64;
        if needed > self.instances.size() {
            self.instances = instance_buffer(device, instances.len().next_power_of_two());
        }
        queue.write_buffer(&self.instances, 0, bytemuck::cast_slice(&instances));

        self.viewport.update(
            queue,
            Resolution {
                width: size.0,
                height: size.1,
            },
        );
        while self.text.len() < batches.len() {
            self.text.push(TextRenderer::new(
                &mut self.atlas,
                device,
                wgpu::MultisampleState::default(),
                None,
            ));
        }
        for (batch, renderer) in batches.iter().zip(&mut self.text) {
            let areas = batch
                .texts
                .iter()
                .filter_map(|&index| match &scene.items[index] {
                    Item::Text(run) => Some(TextArea {
                        buffer: &run.buffer,
                        left: run.x * scale,
                        top: run.y * scale,
                        scale,
                        bounds: physical_bounds(run.clip, scale),
                        default_color: glyph_color(run.color),
                        custom_glyphs: &[],
                    }),
                    Item::Quad(_) => None,
                });
            renderer.prepare(
                device,
                queue,
                fonts,
                &mut self.atlas,
                &self.viewport,
                areas,
                &mut self.swash,
            )?;
        }

        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some("quaui frame"),
        });
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("quaui frame"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: target,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(CLEAR),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            for (batch, renderer) in batches.iter().zip(&self.text) {
                if !batch.quads.is_empty() {
                    pass.set_pipeline(&self.pipeline);
                    pass.set_bind_group(0, &self.bind_group, &[]);
                    pass.set_vertex_buffer(0, self.instances.slice(..));
                    pass.draw(0..4, batch.quads.clone());
                }
                if !batch.texts.is_empty() {
                    // Rendering only fails for glyphs missing from the atlas,
                    // which `prepare` just placed there.
                    renderer
                        .render(&self.atlas, &self.viewport, &mut pass)
                        .expect("prepared glyphs are in the atlas");
                }
            }
        }
        queue.submit([encoder.finish()]);
        self.atlas.trim();
        Ok(())
    }
}

fn instance_buffer(device: &wgpu::Device, count: usize) -> wgpu::Buffer {
    device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("quad instances"),
        size: (count.max(1) * std::mem::size_of::<Instance>()) as u64,
        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

/// Split the display list into ordered batches of quads then text.
fn batch(scene: &Scene, scale: f32) -> (Vec<Instance>, Vec<Batch>) {
    let mut instances = Vec::new();
    let mut batches = vec![Batch::new(0)];
    for (index, item) in scene.items.iter().enumerate() {
        match item {
            Item::Quad(quad) => {
                let painted = quad.rect.intersect(quad.clip);
                if painted.is_empty() {
                    continue;
                }
                let current = batches.last().expect("at least one batch");
                if current.ink.iter().any(|ink| ink.overlaps(painted)) {
                    batches.push(Batch::new(instances.len() as u32));
                }
                instances.push(instance(quad, scale));
                if let Some(current) = batches.last_mut() {
                    current.quads.end = instances.len() as u32;
                }
            }
            Item::Text(run) => {
                let Some((start, end)) = text::ink_span(&run.buffer) else {
                    continue;
                };
                let height = run
                    .buffer
                    .layout_runs()
                    .map(|line| line.line_top + line.line_height)
                    .fold(0.0, f32::max);
                // Glyphs can overhang their advance a little.
                let ink = Rect::new(
                    run.x + start - 2.0,
                    run.y - 2.0,
                    end - start + 4.0,
                    height + 4.0,
                )
                .intersect(run.clip);
                if ink.is_empty() {
                    continue;
                }
                if let Some(current) = batches.last_mut() {
                    current.texts.push(index);
                    current.ink.push(ink);
                }
            }
        }
    }
    (instances, batches)
}

fn instance(quad: &Quad, scale: f32) -> Instance {
    let Quad {
        rect,
        radius,
        border,
        fill,
        stroke,
        clip,
        segment,
    } = *quad;
    Instance {
        rect: [
            rect.x * scale,
            rect.y * scale,
            rect.w * scale,
            rect.h * scale,
        ],
        fill,
        stroke,
        clip: [
            clip.x * scale,
            clip.y * scale,
            clip.right() * scale,
            clip.bottom() * scale,
        ],
        shape: [radius * scale, border * scale],
        segment: segment.map_or([0.0; 4], |s| s.map(|v| v * scale)),
    }
}

fn physical_bounds(clip: Rect, scale: f32) -> TextBounds {
    TextBounds {
        left: (clip.x * scale).floor() as i32,
        top: (clip.y * scale).floor() as i32,
        right: (clip.right() * scale).ceil() as i32,
        bottom: (clip.bottom() * scale).ceil() as i32,
    }
}

fn glyph_color([r, g, b, a]: Rgba) -> Color {
    let byte = |value: f32| (value.clamp(0.0, 1.0) * 255.0).round() as u8;
    Color::rgba(byte(r), byte(g), byte(b), byte(a))
}
