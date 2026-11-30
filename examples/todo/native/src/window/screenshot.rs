//! Renders one frame of a prepared demo state to a PNG without opening a
//! window, so the host's output can be reviewed and compared.
use std::error::Error;
use std::fs::File;
use std::io::BufWriter;
use std::path::Path;

use quaui::{action, UiIntentProjection as Intent};
use quaui_todo::{Todos, HEIGHT, WIDTH};

use super::input::Host;
use super::render::Renderer;

const SCALE: f32 = 2.0;
/// Readback rows are padded to this many bytes.
const ROW_ALIGNMENT: u32 = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;

/// Builds the demo through the same intents a user would send.
fn demo(focus: Option<String>) -> Host {
    let mut host = Host::new(Todos::new(), WIDTH, HEIGHT);
    let edit = |text: &str| action("draft").param("value", text);
    for title in [
        "Buy oat milk",
        "Water the plants",
        "Book the dentist",
        "Call grandma",
    ] {
        host.dispatch(&edit(title));
        host.dispatch(&Intent::new("add"));
    }
    host.dispatch(&action("toggle").param("id", 2));
    host.dispatch(&edit("Plan the week"));
    if let Some(id) = focus {
        host.keyboard_focus(&id);
    }
    host
}

pub fn run(path: &Path, focus: Option<String>) -> Result<(), Box<dyn Error>> {
    let mut host = demo(focus);
    let (width, height) = (
        (WIDTH * SCALE).round() as u32,
        (HEIGHT * SCALE).round() as u32,
    );

    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
    let adapter = pollster::block_on(instance.request_adapter(&Default::default()))?;
    let (device, queue) =
        pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default()))?;

    let format = wgpu::TextureFormat::Rgba8Unorm;
    let texture = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("screenshot"),
        size: wgpu::Extent3d {
            width,
            height,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        view_formats: &[],
    });
    let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
    let mut renderer = Renderer::new(&device, &queue, format);
    let (fonts, scene) = host.frame();
    renderer.render(&device, &queue, fonts, scene, &view, (width, height), SCALE)?;

    let row = (width * 4).div_ceil(ROW_ALIGNMENT) * ROW_ALIGNMENT;
    let readback = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("screenshot readback"),
        size: u64::from(row * height),
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor::default());
    encoder.copy_texture_to_buffer(
        wgpu::TexelCopyTextureInfo {
            texture: &texture,
            mip_level: 0,
            origin: wgpu::Origin3d::ZERO,
            aspect: wgpu::TextureAspect::All,
        },
        wgpu::TexelCopyBufferInfo {
            buffer: &readback,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(row),
                rows_per_image: Some(height),
            },
        },
        wgpu::Extent3d {
            width,
            height,
            depth_or_array_layers: 1,
        },
    );
    queue.submit([encoder.finish()]);
    readback.map_async(wgpu::MapMode::Read, .., |result| {
        result.expect("map the screenshot readback buffer");
    });
    device.poll(wgpu::PollType::wait_indefinitely())?;

    let mapped = readback.get_mapped_range(..)?;
    let mut pixels = Vec::with_capacity((width * height * 4) as usize);
    for line in mapped.chunks(row as usize) {
        pixels.extend_from_slice(&line[..(width * 4) as usize]);
    }
    drop(mapped);
    readback.unmap();

    let mut encoder = png::Encoder::new(BufWriter::new(File::create(path)?), width, height);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.write_header()?.write_image_data(&pixels)?;
    println!(
        "wrote {}x{} screenshot to {}",
        width,
        height,
        path.display()
    );
    Ok(())
}
