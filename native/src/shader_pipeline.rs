//! Shared programmable pass for wgpu hosts. Both entry points consume an
//! isolated premultiplied RGBA source at binding 0 and three vec4 uniforms at
//! binding 1 (`timing.x` = progress, `timing.y` = data length when using
//! `LayerWithData*`, `params`, physical `viewport` x/y/width/height).
//!
//! - `LayerWithData` / `LayerWithDataAndRoundedClips(N)` bind a read-only float
//!   storage buffer at `@group(0) @binding(2)` exposed to WGSL as `quaData`,
//!   `dataLen()`, `readData(i)` and `sampleData(t)`.
//! - `Transition` samples the outgoing image at `@group(0) @binding(2)`.

pub use crate::MAX_LAYER_SHADER_DATA_LEN as MAX_DATA_LEN;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum ShaderKind {
    Layer,
    /// Bind an additional pair of vec4s per clip after the ordinary uniforms:
    /// physical x/y/width/height, then resolved TL/TR/BR/BL corner radii.
    LayerWithRoundedClips(u32),
    /// Layer effect with a read-only float storage buffer at `@group(0) @binding(2)`.
    /// Set `uniforms.timing.y = data.len() as f32` and upload [`pack_data_buffer_bytes`].
    LayerWithData,
    /// Rounded clip uniforms combined with the read-only float storage buffer at `@binding(2)`.
    LayerWithDataAndRoundedClips(u32),
    Transition,
}

impl ShaderKind {
    pub fn has_data_buffer(self) -> bool {
        matches!(
            self,
            Self::LayerWithData | Self::LayerWithDataAndRoundedClips(_)
        )
    }

    pub fn rounded_clip_count(self) -> u32 {
        match self {
            Self::LayerWithRoundedClips(n) | Self::LayerWithDataAndRoundedClips(n) => n,
            _ => 0,
        }
    }
}

/// Bind group layout entries matching the WGSL bindings generated for `kind`.
pub fn bind_group_layout_entries(kind: ShaderKind) -> Vec<wgpu::BindGroupLayoutEntry> {
    let mut entries = vec![
        wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: false },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        },
        wgpu::BindGroupLayoutEntry {
            binding: 1,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: None,
            },
            count: None,
        },
    ];
    match kind {
        ShaderKind::Layer | ShaderKind::LayerWithRoundedClips(_) => {}
        ShaderKind::LayerWithData | ShaderKind::LayerWithDataAndRoundedClips(_) => {
            entries.push(wgpu::BindGroupLayoutEntry {
                binding: 2,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Storage { read_only: true },
                    has_dynamic_offset: false,
                    min_binding_size: std::num::NonZeroU64::new(4),
                },
                count: None,
            });
        }
        ShaderKind::Transition => {
            entries.push(wgpu::BindGroupLayoutEntry {
                binding: 2,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: false },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            });
        }
    }
    entries
}

/// Create the standard bind group layout for `kind`.
pub fn create_bind_group_layout(
    device: &wgpu::Device,
    kind: ShaderKind,
) -> wgpu::BindGroupLayout {
    let entries = bind_group_layout_entries(kind);
    device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("quaui::shader-bind-group-layout"),
        entries: &entries,
    })
}

/// Validate and serialize `LayerShader::data` into host-endian `f32` bytes for
/// a `wgpu::BufferUsages::STORAGE` buffer. An empty slice returns 4 zero bytes
/// so the buffer satisfies WebGPU's non-empty binding requirement while
/// `uniforms.timing.y = 0.0` reports `dataLen() == 0u`.
pub fn pack_data_buffer_bytes(data: &[f32]) -> Result<Vec<u8>, String> {
    if data.len() > MAX_DATA_LEN {
        return Err(format!(
            "LayerShader data length {} exceeds maximum {MAX_DATA_LEN}",
            data.len()
        ));
    }
    if data.is_empty() {
        return Ok(vec![0u8; 4]);
    }
    let mut bytes = Vec::with_capacity(data.len() * 4);
    for &value in data {
        if !value.is_finite() {
            return Err("LayerShader data values must be finite".into());
        }
        bytes.extend_from_slice(&value.to_ne_bytes());
    }
    Ok(bytes)
}

/// Assemble the complete WGSL shader module source for `kind` and `source`,
/// validating source size and rounded-clip count.
pub fn build_wgsl_source(kind: ShaderKind, source: &str) -> Result<String, String> {
    if source.trim().is_empty() || source.len() > 65536 {
        return Err("WGSL source must contain 1..65536 bytes".into());
    }
    let clip_count = kind.rounded_clip_count();
    let (extra_fields, coverage) = if matches!(
        kind,
        ShaderKind::LayerWithRoundedClips(_) | ShaderKind::LayerWithDataAndRoundedClips(_)
    ) {
        if clip_count == 0 {
            return Err("Rounded clip count must be at least 1".into());
        }
        (
            format!(", clips: array<vec4<f32>, {}>", u64::from(clip_count) * 2),
            ROUNDED_COVERAGE,
        )
    } else {
        (String::new(), UNCLIPPED_COVERAGE)
    };
    let (inputs, footer) = match kind {
        ShaderKind::Layer | ShaderKind::LayerWithRoundedClips(_) => (LAYER_INPUTS, LAYER_FRAGMENT),
        ShaderKind::LayerWithData | ShaderKind::LayerWithDataAndRoundedClips(_) => {
            (LAYER_DATA_INPUTS, LAYER_FRAGMENT)
        }
        ShaderKind::Transition => (TRANSITION_INPUTS, TRANSITION_FRAGMENT),
    };
    let uniforms = format!(
        "struct TransitionUniforms {{ timing: vec4<f32>, params: vec4<f32>, viewport: vec4<f32>{extra_fields} }}"
    );
    Ok(format!(
        "{uniforms}\nconst quaClipCount: u32 = {clip_count}u;\n{HEADER}\n{coverage}\n{inputs}\n{source}\n{footer}"
    ))
}

pub async fn compile(
    device: &wgpu::Device,
    layout: &wgpu::BindGroupLayout,
    format: wgpu::TextureFormat,
    sample_count: u32,
    kind: ShaderKind,
    source: &str,
) -> Result<wgpu::RenderPipeline, String> {
    let clip_count = kind.rounded_clip_count();
    if matches!(
        kind,
        ShaderKind::LayerWithRoundedClips(_) | ShaderKind::LayerWithDataAndRoundedClips(_)
    ) && (clip_count == 0
        || 48 + u64::from(clip_count) * 32 > device.limits().max_uniform_buffer_binding_size)
    {
        return Err("Rounded clip uniforms exceed the device binding limit".into());
    }
    let wgsl = build_wgsl_source(kind, source)?;
    let scope = device.push_error_scope(wgpu::ErrorFilter::Validation);
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
        label: Some("quaui::shader"),
        source: wgpu::ShaderSource::Wgsl(wgsl.into()),
    });
    let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("quaui::shader-layout"),
        bind_group_layouts: &[Some(layout)],
        immediate_size: 0,
    });
    let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("quaui::shader"),
        layout: Some(&pipeline_layout),
        vertex: wgpu::VertexState {
            module: &module,
            entry_point: Some("vs_main"),
            compilation_options: Default::default(),
            buffers: &[],
        },
        primitive: Default::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState {
            count: sample_count,
            ..Default::default()
        },
        fragment: Some(wgpu::FragmentState {
            module: &module,
            entry_point: Some("fs_main"),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format,
                blend: (kind != ShaderKind::Transition)
                    .then_some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING),
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        multiview_mask: None,
        cache: None,
    });
    if let Some(error) = scope.pop().await {
        return Err(error.to_string());
    }
    Ok(pipeline)
}

const HEADER: &str = r#"
@group(0) @binding(0) var toTexture: texture_2d<f32>;
@group(0) @binding(1) var<uniform> uniforms: TransitionUniforms;
var<private> progress: f32;
var<private> params: vec4<f32>;
fn sampleImage(image: texture_2d<f32>, uv: vec2<f32>) -> vec4<f32> {
    let size = vec2<i32>(textureDimensions(image));
    let p = uniforms.viewport.xy + clamp(uv, vec2(0.0), vec2(1.0)) * uniforms.viewport.zw - 0.5;
    let base = vec2<i32>(floor(p)); let w = fract(p);
    return mix(mix(textureLoad(image, clamp(base, vec2(0), size-1), 0), textureLoad(image, clamp(base+vec2(1,0), vec2(0), size-1), 0), w.x),
               mix(textureLoad(image, clamp(base+vec2(0,1), vec2(0), size-1), 0), textureLoad(image, clamp(base+vec2(1,1), vec2(0), size-1), 0), w.x), w.y);
}
@vertex fn vs_main(@builtin(vertex_index) index: u32) -> @builtin(position) vec4<f32> {
    let p = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
    return vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
"#;
const TRANSITION_FRAGMENT: &str = r#"
@fragment fn fs_main(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    progress = clamp(uniforms.timing.x, 0.0, 1.0); params = uniforms.params;
    let uv = (position.xy - uniforms.viewport.xy) / uniforms.viewport.zw;
    if (any(uv < vec2(0.0)) || any(uv > vec2(1.0))) { return vec4(0.0); }
    return transition(uv);
}
"#;

const TRANSITION_INPUTS: &str = r#"
@group(0) @binding(2) var fromTexture: texture_2d<f32>;
fn sampleFrom(uv: vec2<f32>) -> vec4<f32> { return sampleImage(fromTexture, uv); }
fn sampleTo(uv: vec2<f32>) -> vec4<f32> { return sampleImage(toTexture, uv); }
"#;
const LAYER_INPUTS: &str = r#"
fn sampleLayer(uv: vec2<f32>) -> vec4<f32> { return sampleImage(toTexture, uv); }
"#;
const LAYER_DATA_INPUTS: &str = r#"
@group(0) @binding(2) var<storage, read> quaData: array<f32>;
fn sampleLayer(uv: vec2<f32>) -> vec4<f32> { return sampleImage(toTexture, uv); }
fn dataLen() -> u32 { return min(u32(max(uniforms.timing.y, 0.0)), arrayLength(&quaData)); }
fn readData(index: u32) -> f32 {
    let count = dataLen();
    if (count == 0u) { return 0.0; }
    return quaData[min(index, count - 1u)];
}
fn sampleData(t: f32) -> f32 {
    let count = dataLen();
    if (count == 0u) { return 0.0; }
    if (count == 1u) { return quaData[0u]; }
    let pos = clamp(t, 0.0, 1.0) * f32(count - 1u);
    let i0 = u32(floor(pos));
    let i1 = min(i0 + 1u, count - 1u);
    return mix(quaData[i0], quaData[i1], fract(pos));
}
"#;
const LAYER_FRAGMENT: &str = r#"
@fragment fn fs_main(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    progress = clamp(uniforms.timing.x, 0.0, 1.0);
    params = uniforms.params;
    let uv = (position.xy - uniforms.viewport.xy) / uniforms.viewport.zw;
    if (any(uv < vec2(0.0)) || any(uv >= vec2(1.0))) { discard; }
    return applyLayerClip(position.xy, effect(uv));
}
"#;

const UNCLIPPED_COVERAGE: &str = r#"
fn applyLayerClip(position: vec2<f32>, color: vec4<f32>) -> vec4<f32> { return color; }
"#;
const ROUNDED_COVERAGE: &str = r#"
fn applyLayerClip(position: vec2<f32>, color: vec4<f32>) -> vec4<f32> {
    var coverage = 1.0;
    for (var i = 0u; i < quaClipCount; i++) {
        let bounds = uniforms.clips[2u*i];
        let radii = uniforms.clips[2u*i+1u];
        let p = position - bounds.xy;
        // CSS overlap reduction is already reflected in the radii. Test all
        // four corner regions independently, including radii over half a side.
        let offsets = array<vec2<f32>,4>(p, vec2(bounds.z-p.x,p.y), bounds.zw-p, vec2(p.x,bounds.w-p.y));
        for (var corner=0u; corner<4u; corner++) {
            let r = radii[corner];
            let local = offsets[corner];
            if (all(local < vec2(r))) {
                coverage = min(coverage, clamp(r - length(local-vec2(r)) + 0.5, 0.0, 1.0));
            }
        }
        let edge = min(p, bounds.zw-p);
        coverage = min(coverage, clamp(min(edge.x,edge.y)+0.5, 0.0, 1.0));
    }
    // The input may already contain antialiased coverage. Preserve it and
    // bound any newly generated alpha, including a program that ignores input.
    return color * (min(coverage, color.a) / max(color.a, 0.000001));
}
"#;
