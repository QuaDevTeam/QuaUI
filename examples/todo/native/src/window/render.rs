//! Draws a [`Scene`] with one instanced quad pipeline and glyphon text.
//! Each instance uses its clipped physical coverage for ordering, including
//! antialiased edges, scaled glyphs and overhang outside the layout box.
use std::collections::HashMap;
use std::ops::Range;
use std::sync::{Arc, Weak};

use bytemuck::{Pod, Zeroable};
use glyphon::{
    Cache, CacheKey, Color, ColorMode, FontSystem, PrepareError, Resolution, SwashCache, TextArea,
    TextAtlas, TextBounds, TextRenderer, Viewport,
};
use wgpu::util::DeviceExt;

use super::scene::{Item, Quad, Rect, Rgba, Scene, TextRun};
use quaui::renderer::Ink;

mod layer;
mod plan;
use layer::Layer;
use plan::{Batch, Fade};

use quaui_desktop::gpu::FrameTarget;

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Instance {
    rect: [f32; 4],
    fill: [f32; 4],
    clip: [f32; 4],
    radii: [f32; 4],
    borders: [f32; 4],
    segment: [f32; 4],
    strokes: [[f32; 4]; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct Globals {
    size: [f32; 2],
    _pad: [f32; 2],
}

/// Draws encoded in the UI pass. A transparent window may also composite once.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct DrawStats {
    pub quad_draws: usize,
    pub text_draws: usize,
    pub layer_draws: usize,
    pub quads: usize,
    pub glyphs: usize,
    /// Replayed the existing buffers into a fresh target, with no new upload.
    pub reused: bool,
}

impl DrawStats {
    pub fn draws(self) -> usize {
        self.quad_draws + self.text_draws + self.layer_draws
    }
}

/// One set of uploaded buffers belongs to one immutable display list at
/// one physical size and DPR. Views and clear colors come from each redraw.
struct Uploaded {
    source: Weak<Vec<Item>>,
    size: (u32, u32),
    scale: f32,
    passes: Vec<Pass>,
    stats: DrawStats,
}

struct Pass {
    depth: usize,
    clear: bool,
    draws: Vec<Draw>,
}

enum Draw {
    Quads(Range<u32>),
    Text(usize),
    Composite(Range<u32>),
}

#[derive(Clone, Copy, Default)]
struct GlyphPlacement {
    bounds: Rect,
    color: bool,
}

/// How a run can be faded. Glyphon blends each glyph independently.
#[derive(Clone, Copy, PartialEq, Eq)]
enum GlyphBlend {
    Separate,
    Overlapping,
    OwnColor,
}

pub struct Renderer {
    pipeline: wgpu::RenderPipeline,
    composite: wgpu::RenderPipeline,
    layer_layout: wgpu::BindGroupLayout,
    layers: Vec<Layer>,
    format: wgpu::TextureFormat,
    globals: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
    instances: wgpu::Buffer,
    staging: Vec<Instance>,
    uploaded: Option<Uploaded>,
    atlas: TextAtlas,
    viewport: Viewport,
    swash: SwashCache,
    /// Cache only placement, never a second copy of the atlas bitmaps.
    glyph_bounds: HashMap<CacheKey, GlyphPlacement>,
    /// One glyphon renderer per text draw, each with its own vertex buffer.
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
        let layer_layout = Layer::layout(device);
        let make_pipeline = |entry_point, layouts: &[Option<&wgpu::BindGroupLayout>]| {
            let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                label: Some(entry_point),
                bind_group_layouts: layouts,
                immediate_size: 0,
            });
            let attributes = wgpu::vertex_attr_array![
                0 => Float32x4, 1 => Float32x4, 2 => Float32x4, 3 => Float32x4, 4 => Float32x4,
                5 => Float32x4, 6 => Float32x4, 7 => Float32x4, 8 => Float32x4, 9 => Float32x4
            ];
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(entry_point),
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
                    entry_point: Some(entry_point),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format,
                        blend: Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                multiview_mask: None,
                cache: None,
            })
        };
        let pipeline = make_pipeline("fs_main", &[Some(&layout)]);
        let composite = make_pipeline("composite", &[Some(&layout), Some(&layer_layout)]);
        let cache = Cache::new(device);
        let atlas = TextAtlas::with_color_mode(device, queue, &cache, format, ColorMode::Web);
        Self {
            pipeline,
            composite,
            layer_layout,
            layers: Vec::new(),
            format,
            globals,
            bind_group,
            instances: instance_buffer(device, 256),
            staging: Vec::new(),
            uploaded: None,
            viewport: Viewport::new(device, &cache),
            atlas,
            swash: SwashCache::new(),
            text: Vec::new(),
            glyph_bounds: HashMap::new(),
        }
    }

    /// Paint one frame into `target`, `size` physical pixels at `scale`
    /// physical pixels per logical pixel.
    pub fn render(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        fonts: &mut FontSystem,
        scene: &Scene,
        target: FrameTarget<'_>,
    ) -> Result<DrawStats, PrepareError> {
        let source = Arc::downgrade(&scene.items);
        if let Some(frame) = &self.uploaded {
            if source.ptr_eq(&frame.source)
                && target.size == frame.size
                && target.scale == frame.scale
            {
                let mut stats = self.submit(device, queue, target, &frame.passes, frame.stats);
                stats.reused = true;
                return Ok(stats);
            }
        }
        // Even a failed prepare can overwrite part of the old atlas and buffers.
        self.uploaded = None;
        let batches = self.batches(fonts, &scene.items, target.scale, target.size, false);
        let (passes, stats) = self.prepare(device, queue, fonts, target.size, batches)?;
        let (size, scale) = (target.size, target.scale);
        let result = self.submit(device, queue, target, &passes, stats);
        self.uploaded = Some(Uploaded {
            source,
            size,
            scale,
            passes,
            stats,
        });
        Ok(result)
    }

    /// Pixel oracle for the batching tests. Bypass both culling and reordering.
    #[cfg(test)]
    pub(super) fn render_in_order(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        fonts: &mut FontSystem,
        scene: &Scene,
        target: FrameTarget<'_>,
    ) -> Result<DrawStats, PrepareError> {
        self.uploaded = None;
        let draws = self.batches(fonts, &scene.items, target.scale, target.size, true);
        let (passes, stats) = self.prepare(device, queue, fonts, target.size, draws)?;
        Ok(self.submit(device, queue, target, &passes, stats))
    }

    fn prepare(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        fonts: &mut FontSystem,
        size: (u32, u32),
        batches: Vec<Batch<'_>>,
    ) -> Result<(Vec<Pass>, DrawStats), PrepareError> {
        let instances = &mut self.staging;
        let mut passes = Vec::new();
        let mut parents = Vec::new();
        let mut pass = Pass {
            depth: 0,
            clear: true,
            draws: Vec::new(),
        };
        let mut max_depth = 0;
        let mut stats = DrawStats::default();
        self.viewport.update(
            queue,
            Resolution {
                width: size.0,
                height: size.1,
            },
        );
        for batch in batches {
            match batch {
                Batch::Quads(range) => {
                    stats.quads += range.len();
                    pass.draws.push(Draw::Quads(range));
                }
                Batch::BeginLayer => {
                    // Encode a group before its parent. Only split the parent's
                    // pass when a previous composite still needs to sample the
                    // same attachment that this group is about to reuse.
                    if pass
                        .draws
                        .iter()
                        .any(|draw| matches!(draw, Draw::Composite(_)))
                    {
                        passes.push(pass);
                        pass = Pass {
                            depth: parents.len(),
                            clear: false,
                            draws: Vec::new(),
                        };
                    }
                    let depth = pass.depth + 1;
                    max_depth = max_depth.max(depth);
                    parents.push(pass);
                    pass = Pass {
                        depth,
                        clear: true,
                        draws: Vec::new(),
                    };
                }
                Batch::Composite(layers) => {
                    passes.push(pass);
                    pass = parents.pop().expect("each layer has a matching parent");
                    let start = instances.len() as u32;
                    instances.extend(layers);
                    pass.draws
                        .push(Draw::Composite(start..instances.len() as u32));
                }
                Batch::Text(areas) => {
                    let index = stats.text_draws;
                    if index == self.text.len() {
                        self.text.push(TextRenderer::new(
                            &mut self.atlas,
                            device,
                            wgpu::MultisampleState::default(),
                            None,
                        ));
                    }
                    // glyphon's depth callback runs once per emitted glyph after
                    // atlas lookup and clipping. It draws only nonempty buffers.
                    let before = stats.glyphs;
                    let prepared = self.text[index].prepare_with_depth(
                        device,
                        queue,
                        fonts,
                        &mut self.atlas,
                        &self.viewport,
                        areas,
                        &mut self.swash,
                        |_| {
                            stats.glyphs += 1;
                            0.0
                        },
                    );
                    if let Err(error) = prepared {
                        self.atlas.trim();
                        return Err(error);
                    }
                    if stats.glyphs > before {
                        stats.text_draws += 1;
                        pass.draws.push(Draw::Text(index));
                    }
                }
            }
        }
        // Do not retain a buffer for every overlapping label in a past frame.
        self.text.truncate(stats.text_draws.max(4));
        passes.push(pass);
        if self.layers.first().is_some_and(|layer| layer.size != size) {
            self.layers.clear();
        }
        self.layers.truncate(max_depth);
        self.layers.resize_with(max_depth, || {
            Layer::new(device, &self.layer_layout, self.format, size)
        });
        if !instances.is_empty() {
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
            queue.write_buffer(&self.instances, 0, bytemuck::cast_slice(instances));
        }
        self.atlas.trim();
        Ok((passes, stats))
    }

    fn submit(
        &self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        target: FrameTarget<'_>,
        passes: &[Pass],
        mut stats: DrawStats,
    ) -> DrawStats {
        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
            label: Some("quaui frame"),
        });
        for &Pass {
            depth,
            clear: fresh,
            ref draws,
        } in passes
        {
            let (view, background) = if depth == 0 {
                (target.view, target.clear)
            } else {
                (&self.layers[depth - 1].view, wgpu::Color::TRANSPARENT)
            };
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("quaui frame"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: if fresh {
                            wgpu::LoadOp::Clear(background)
                        } else {
                            wgpu::LoadOp::Load
                        },
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            for draw in draws {
                match draw {
                    Draw::Quads(range) => {
                        pass.set_pipeline(&self.pipeline);
                        pass.set_bind_group(0, &self.bind_group, &[]);
                        pass.set_vertex_buffer(0, self.instances.slice(..));
                        pass.draw(0..4, range.clone());
                        stats.quad_draws += 1;
                    }
                    Draw::Composite(range) => {
                        pass.set_pipeline(&self.composite);
                        pass.set_bind_group(0, &self.bind_group, &[]);
                        pass.set_bind_group(1, &self.layers[depth].sample, &[]);
                        pass.set_vertex_buffer(0, self.instances.slice(..));
                        pass.draw(0..4, range.clone());
                        stats.layer_draws += 1;
                    }
                    Draw::Text(index) => self.text[*index]
                        .render(&self.atlas, &self.viewport, &mut pass)
                        .expect("prepared glyphs are in the atlas"),
                }
            }
        }
        queue.submit([encoder.finish()]);
        stats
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

fn text_area(run: &TextRun, scale: f32, fade: Option<Fade>) -> TextArea<'_> {
    TextArea {
        buffer: &run.buffer,
        left: run.x * scale,
        top: run.y * scale,
        scale: scale * run.scale,
        bounds: physical_bounds(run.clip, scale),
        default_color: glyph_color(fade.map_or(run.color, |fade| fade.apply(run.color))),
        custom_glyphs: &[],
    }
}

impl Renderer {
    /// Match glyphon's physical origin, baseline rounding and Swash bearing.
    /// Neither a line box nor an advance includes all the ink of a glyph.
    fn text_ink<const IN_GROUP: bool>(
        &mut self,
        fonts: &mut FontSystem,
        run: &TextRun,
        scale: f32,
        viewport: Ink,
    ) -> (Ink, GlyphBlend) {
        let area = text_area(run, scale, None);
        let clip = clip_ink(area.bounds).intersect(viewport);
        if run.color[3] <= 0. || !clip.overlaps(viewport) {
            return (Ink::EMPTY, GlyphBlend::Separate);
        }
        let mut ink = Ink::EMPTY;
        let mut blend = GlyphBlend::Separate;
        for line in area.buffer.layout_runs() {
            // Match glyphon's line rejection before doing any Swash work
            // for rows outside the scroll window.
            let top = (area.top + line.line_top * area.scale) as i32;
            let bottom = top.saturating_add((line.line_height * area.scale) as i32);
            if top > area.bounds.bottom || bottom < area.bounds.top {
                continue;
            }
            let mut line_ink = Ink::EMPTY;
            let baseline = (line.line_y * area.scale).round();
            for glyph in line.glyphs {
                let physical = glyph.physical((area.left, area.top), area.scale);
                let GlyphPlacement { bounds: b, color } =
                    self.glyph_placement(fonts, physical.cache_key);
                if b.is_empty() {
                    continue;
                }
                let x = physical.x as f32 + b.x;
                let y = physical.y as f32 + baseline + b.y;
                let bounds = Ink {
                    left: x.into(),
                    top: y.into(),
                    right: (x + b.w).into(),
                    bottom: (y + b.h).into(),
                };
                if !IN_GROUP {
                    ink = ink.union(bounds);
                    continue;
                }
                if !bounds.overlaps(clip) {
                    continue;
                }
                let bounds = bounds.intersect(clip);
                if color || glyph.color_opt.is_some() {
                    blend = GlyphBlend::OwnColor;
                } else if blend == GlyphBlend::Separate && line_ink.overlaps(bounds) {
                    // Italic overhangs and combining marks can accumulate alpha.
                    blend = GlyphBlend::Overlapping;
                }
                line_ink = line_ink.union(bounds);
            }
            // Compare whole lines separately so the first glyph on a new
            // line doesn't extend the previous line across all its neighbors.
            if IN_GROUP {
                if blend == GlyphBlend::Separate && ink.overlaps(line_ink) {
                    blend = GlyphBlend::Overlapping;
                }
                ink = ink.union(line_ink);
            }
        }
        (ink.intersect(clip), blend)
    }

    fn glyph_placement(&mut self, fonts: &mut FontSystem, key: CacheKey) -> GlyphPlacement {
        if let Some(&bounds) = self.glyph_bounds.get(&key) {
            return bounds;
        }
        let bounds = self.swash.get_image_uncached(fonts, key).map_or_else(
            GlyphPlacement::default,
            |image| {
                let p = image.placement;
                GlyphPlacement {
                    bounds: Rect::new(
                        p.left as f32,
                        -p.top as f32,
                        p.width as f32,
                        p.height as f32,
                    ),
                    color: matches!(image.content, glyphon::SwashContent::Color),
                }
            },
        );
        if self.glyph_bounds.len() >= 4096 {
            self.glyph_bounds.clear();
        }
        self.glyph_bounds.insert(key, bounds);
        bounds
    }
}

fn clip_ink(bounds: TextBounds) -> Ink {
    Ink {
        left: bounds.left.into(),
        top: bounds.top.into(),
        right: bounds.right.into(),
        bottom: bounds.bottom.into(),
    }
}

fn quad_ink(quad: &Quad, scale: f32) -> Ink {
    let rect = quad.rect;
    if rect.is_empty()
        || (quad.fill[3] <= 0.
            && !quad
                .borders
                .iter()
                .zip(&quad.strokes)
                .any(|(&width, ink)| width > 0. && ink[3] > 0.))
    {
        return Ink::EMPTY;
    }
    // The shader covers pixel centers less than half a pixel beyond the edge.
    Ink {
        left: (rect.x * scale).floor().into(),
        top: (rect.y * scale).floor().into(),
        right: (rect.x * scale + rect.w * scale).ceil().into(),
        bottom: (rect.y * scale + rect.h * scale).ceil().into(),
    }
    .intersect(clip_ink(physical_bounds(quad.clip, scale)))
}

fn instance(quad: &Quad, scale: f32, fade: Option<Fade>) -> Instance {
    let Quad {
        rect,
        radii,
        borders,
        fill,
        strokes,
        clip,
        segment,
    } = *quad;
    // CSS scales all four radii by the same factor when a pair overlaps.
    let [tl, tr, br, bl] = radii;
    let factor = if segment.is_some() || radii == [0.; 4] {
        1.
    } else {
        (rect.w / (tl + tr).max(bl + br))
            .min(rect.h / (tl + bl).max(tr + br))
            .min(1.)
    };
    let premultiply = |color: Rgba| {
        let [r, g, b, a] = fade.map_or(color, |fade| fade.apply(color));
        [r * a, g * a, b * a, a]
    };
    Instance {
        rect: [
            rect.x * scale,
            rect.y * scale,
            rect.w * scale,
            rect.h * scale,
        ],
        fill: premultiply(fill),
        strokes: strokes.map(premultiply),
        clip: [
            clip.x * scale,
            clip.y * scale,
            clip.right() * scale,
            clip.bottom() * scale,
        ],
        radii: radii.map(|radius| radius * factor * scale),
        borders: borders.map(|border| border * scale),
        segment: segment.map_or([0.0; 4], |s| s.map(|v| v * scale)),
    }
}

fn physical_bounds(clip: Rect, scale: f32) -> TextBounds {
    // Match the quad shader: keep centers in [left, right) × [top, bottom).
    let edge = |v: f32| (v * scale - 0.5).ceil() as i32;
    TextBounds {
        left: edge(clip.x),
        top: edge(clip.y),
        right: edge(clip.right()),
        bottom: edge(clip.bottom()),
    }
}

fn glyph_color([r, g, b, a]: Rgba) -> Color {
    let byte = |value: f32| (value.clamp(0.0, 1.0) * 255.0).round() as u8;
    Color::rgba(byte(r), byte(g), byte(b), byte(a))
}
