#![cfg(feature = "wgpu")]

use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Condvar, Mutex};
use std::task::{Context, Poll, Wake, Waker};

use quaui::shader_pipeline::{
    bind_group_layout_entries, build_wgsl_source, compile, create_bind_group_layout,
    pack_data_buffer_bytes, ShaderKind, MAX_DATA_LEN,
};

struct Signal(Mutex<bool>, Condvar);

impl Wake for Signal {
    fn wake(self: Arc<Self>) {
        let mut ready = self.0.lock().unwrap();
        *ready = true;
        self.1.notify_all();
    }
}

fn block_on<F: Future>(future: F) -> F::Output {
    let signal = Arc::new(Signal(Mutex::new(false), Condvar::new()));
    let waker = Waker::from(Arc::clone(&signal));
    let mut cx = Context::from_waker(&waker);
    let mut future = Box::pin(future);
    loop {
        if let Poll::Ready(out) = Pin::as_mut(&mut future).poll(&mut cx) {
            return out;
        }
        let mut ready = signal.0.lock().unwrap();
        while !*ready {
            ready = signal.1.wait(ready).unwrap();
        }
        *ready = false;
    }
}

#[test]
fn pack_data_buffer_validates_and_pads_empty_slices() {
    assert_eq!(pack_data_buffer_bytes(&[]).unwrap(), vec![0u8; 4]);
    let bytes = pack_data_buffer_bytes(&[0.25, 0.75]).unwrap();
    assert_eq!(bytes.len(), 8);
    assert_eq!(f32::from_ne_bytes(bytes[0..4].try_into().unwrap()), 0.25);
    assert_eq!(f32::from_ne_bytes(bytes[4..8].try_into().unwrap()), 0.75);

    assert!(pack_data_buffer_bytes(&[f32::NAN]).is_err());
    assert!(pack_data_buffer_bytes(&[f32::INFINITY]).is_err());
    assert!(pack_data_buffer_bytes(&vec![0.0; MAX_DATA_LEN + 1]).is_err());
}

#[test]
fn bind_group_layout_entries_match_shader_kinds() {
    assert_eq!(bind_group_layout_entries(ShaderKind::Layer).len(), 2);
    assert_eq!(
        bind_group_layout_entries(ShaderKind::LayerWithRoundedClips(2)).len(),
        2
    );
    let with_data = bind_group_layout_entries(ShaderKind::LayerWithData);
    assert_eq!(with_data.len(), 3);
    assert_eq!(with_data[2].binding, 2);
    assert!(matches!(
        with_data[2].ty,
        wgpu::BindingType::Buffer {
            ty: wgpu::BufferBindingType::Storage { read_only: true },
            ..
        }
    ));
    assert_eq!(
        bind_group_layout_entries(ShaderKind::LayerWithDataAndRoundedClips(1)).len(),
        3
    );
    assert_eq!(bind_group_layout_entries(ShaderKind::Transition).len(), 3);
}

#[test]
fn build_wgsl_source_assembles_all_shader_kinds_and_validates_inputs() {
    let effect = "fn effect(uv: vec2<f32>) -> vec4<f32> { return vec4<f32>(sampleData(uv.x)); }";
    let with_data = build_wgsl_source(ShaderKind::LayerWithData, effect).unwrap();
    assert!(with_data.contains("var<storage, read> quaData: array<f32>;"));
    assert!(with_data.contains("fn dataLen() -> u32"));
    assert!(with_data.contains("fn readData(index: u32) -> f32"));
    assert!(with_data.contains("fn sampleData(t: f32) -> f32"));
    assert!(!with_data.contains("clips: array<vec4<f32>"));

    let with_clips_and_data =
        build_wgsl_source(ShaderKind::LayerWithDataAndRoundedClips(2), effect).unwrap();
    assert!(with_clips_and_data.contains("var<storage, read> quaData: array<f32>;"));
    assert!(with_clips_and_data.contains("clips: array<vec4<f32>, 4>"));
    assert!(with_clips_and_data.contains("const quaClipCount: u32 = 2u;"));

    assert!(build_wgsl_source(ShaderKind::LayerWithDataAndRoundedClips(0), effect).is_err());
    assert!(build_wgsl_source(ShaderKind::LayerWithData, "   ").is_err());
}

#[test]
fn compiles_and_renders_layer_shader_with_storage_data_buffer() {
    if wgpu::Instance::enabled_backend_features().is_empty() {
        // Core `quaui` disables wgpu backend features so hosts select their own.
        return;
    }
    let instance = wgpu::Instance::default();
    let Some(adapter) = block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
        power_preference: wgpu::PowerPreference::LowPower,
        compatible_surface: None,
        force_fallback_adapter: false,
        ..Default::default()
    }))
    .ok()
    .or_else(|| {
        block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::LowPower,
            compatible_surface: None,
            force_fallback_adapter: true,
            ..Default::default()
        }))
        .ok()
    }) else {
        // Headless CI machine without GPU/software adapter.
        return;
    };

    let (device, queue) =
        block_on(adapter.request_device(&wgpu::DeviceDescriptor::default())).unwrap();
    let format = wgpu::TextureFormat::Rgba8Unorm;

    // 1. Compile all shader kinds against their matching bind group layouts.
    let layer_wgsl = "fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }";
    let data_wgsl = r#"
        fn effect(uv: vec2<f32>) -> vec4<f32> {
            let v = clamp(sampleData(uv.x), 0.0, 1.0);
            let first = clamp(readData(0u), 0.0, 1.0);
            let has_items = select(0.0, 1.0, dataLen() >= 2u);
            return vec4<f32>(v, first, has_items, 1.0);
        }
    "#;
    let trans_wgsl = "fn transition(uv: vec2<f32>) -> vec4<f32> { return mix(sampleFrom(uv), sampleTo(uv), progress); }";

    for (kind, wgsl) in [
        (ShaderKind::Layer, layer_wgsl),
        (ShaderKind::LayerWithRoundedClips(2), layer_wgsl),
        (ShaderKind::LayerWithData, data_wgsl),
        (ShaderKind::LayerWithDataAndRoundedClips(1), data_wgsl),
        (ShaderKind::Transition, trans_wgsl),
    ] {
        let layout = create_bind_group_layout(&device, kind);
        block_on(compile(&device, &layout, format, 1, kind, wgsl))
            .unwrap_or_else(|e| panic!("failed to compile {kind:?}: {e}"));
    }

    // 2. Render LayerWithData onto a 4x1 RGBA8 texture and verify readback matches `data`.
    let layout = create_bind_group_layout(&device, ShaderKind::LayerWithData);
    let pipeline =
        block_on(compile(&device, &layout, format, 1, ShaderKind::LayerWithData, data_wgsl))
            .unwrap();

    let (width, height) = (4u32, 1u32);
    let make_tex = |usage| {
        device.create_texture(&wgpu::TextureDescriptor {
            label: None,
            size: wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage,
            view_formats: &[],
        })
    };
    let src_tex = make_tex(wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST);
    let dst_tex = make_tex(wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC);
    let src_view = src_tex.create_view(&Default::default());
    let dst_view = dst_tex.create_view(&Default::default());

    let data: [f32; 2] = [0.2, 1.0];
    let uniform_floats: [f32; 12] = [
        0.5,
        data.len() as f32,
        0.0,
        0.0, // timing
        0.0,
        0.0,
        0.0,
        0.0, // params
        0.0,
        0.0,
        width as f32,
        height as f32, // viewport
    ];
    let uniform_bytes: Vec<u8> = uniform_floats
        .iter()
        .flat_map(|v| v.to_ne_bytes())
        .collect();
    let uniform_buf = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("uniforms"),
        size: uniform_bytes.len() as u64,
        usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    queue.write_buffer(&uniform_buf, 0, &uniform_bytes);

    let data_bytes = pack_data_buffer_bytes(&data).unwrap();
    let data_buf = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("quaData"),
        size: data_bytes.len() as u64,
        usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    queue.write_buffer(&data_buf, 0, &data_bytes);

    let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("layer-data"),
        layout: &layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(&src_view),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: uniform_buf.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: data_buf.as_entire_binding(),
            },
        ],
    });

    let readback = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("readback"),
        size: 256,
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });

    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("layer-data-pass"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &dst_view,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &bind_group, &[]);
        pass.draw(0..3, 0..1);
    }
    encoder.copy_texture_to_buffer(
        wgpu::TexelCopyTextureInfo {
            texture: &dst_tex,
            mip_level: 0,
            origin: wgpu::Origin3d::ZERO,
            aspect: wgpu::TextureAspect::All,
        },
        wgpu::TexelCopyBufferInfo {
            buffer: &readback,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(256),
                rows_per_image: Some(1),
            },
        },
        wgpu::Extent3d {
            width,
            height,
            depth_or_array_layers: 1,
        },
    );
    queue.submit([encoder.finish()]);

    let slice = readback.slice(0..16);
    let done = Arc::new(Mutex::new(false));
    let done_flag = Arc::clone(&done);
    slice.map_async(wgpu::MapMode::Read, move |res| {
        res.unwrap();
        *done_flag.lock().unwrap() = true;
    });
    let _ = device.poll(wgpu::PollType::wait_indefinitely());
    assert!(*done.lock().unwrap());

    let pixels = slice.get_mapped_range().unwrap();
    // Pixel centers at u = 0.125, 0.375, 0.625, 0.875 interpolate [0.2, 1.0] -> [0.3, 0.5, 0.7, 0.9].
    let expected_r = [77u8, 128, 179, 230];
    for i in 0..4 {
        let r = pixels[i * 4];
        let g = pixels[i * 4 + 1];
        let b = pixels[i * 4 + 2];
        let a = pixels[i * 4 + 3];
        assert!(
            r.abs_diff(expected_r[i]) <= 2,
            "pixel {i} red {r} != expected {}",
            expected_r[i]
        );
        assert!(g.abs_diff(51) <= 2, "pixel {i} green {g} != 51 (readData(0)=0.2)");
        assert_eq!(b, 255, "pixel {i} blue expected 255 (dataLen() >= 2)");
        assert_eq!(a, 255);
    }
    drop(pixels);
    readback.unmap();
}
