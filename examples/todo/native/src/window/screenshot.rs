//! Renders one frame of a prepared demo state to a PNG without opening a
//! window, so the host's output can be reviewed and compared.
use std::error::Error;
use std::fs::File;
use std::io::BufWriter;
use std::path::Path;

use quaui::{action, UiIntentProjection as Intent};
use quaui_desktop::{
    gpu::{FrameTarget, OffscreenTarget, WindowCompositor},
    WindowOptions, WindowViewport,
};
use quaui_todo::Todos;

use super::input::Host;
use super::render::{DrawStats, Renderer};

#[cfg(test)]
mod quality;

/// Builds the demo through the same intents a user would send.
fn demo(
    options: &WindowOptions,
    viewport: WindowViewport,
    focus: Option<String>,
) -> Result<Host, &'static str> {
    let (width, height) = viewport.logical_size();
    let mut host = Host::new(Todos::new(), width, height, options.transparent)?;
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
    host.settle();
    Ok(host)
}

struct OffscreenRenderer {
    device: wgpu::Device,
    queue: wgpu::Queue,
    output: OffscreenTarget,
    renderer: Renderer,
    compositor: Option<WindowCompositor>,
}

impl OffscreenRenderer {
    fn new(options: &WindowOptions, viewport: WindowViewport) -> Result<Self, Box<dyn Error>> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
        let adapter = pollster::block_on(instance.request_adapter(&Default::default()))?;
        let desc = quaui_desktop::gpu::device_descriptor(&adapter);
        let (device, queue) = pollster::block_on(adapter.request_device(&desc))?;
        let format = wgpu::TextureFormat::Rgba8Unorm;
        let size = viewport.physical_size();
        let output = OffscreenTarget::new(&device, size.width, size.height, format)?;
        let renderer = Renderer::new(&device, &queue, format);
        let compositor = options
            .needs_alpha()
            .then(|| WindowCompositor::new(&device, format));
        Ok(Self {
            device,
            queue,
            output,
            renderer,
            compositor,
        })
    }

    fn draw(
        &mut self,
        host: &mut Host,
        options: &WindowOptions,
        viewport: WindowViewport,
    ) -> Result<DrawStats, Box<dyn Error>> {
        let size = viewport.physical_size();
        self.output.resize(&self.device, size.width, size.height)?;
        let (width, height) = viewport.logical_size();
        host.resize(width, height);
        let size = (size.width, size.height);
        let scale = viewport.scale_factor() as f32;
        let target = match &mut self.compositor {
            Some(c) => c.target(&self.device, size),
            None => &self.output.view,
        };
        let (fonts, scene) = host.frame();
        let stats = self.renderer.render(
            &self.device,
            &self.queue,
            fonts,
            scene,
            FrameTarget {
                view: target,
                size,
                scale,
                clear: if options.transparent {
                    wgpu::Color::TRANSPARENT
                } else {
                    wgpu::Color::WHITE
                },
            },
        )?;
        if let Some(c) = &self.compositor {
            // PNG uses straight alpha. Apply the same physical corner coverage as an OS window.
            c.finish(
                &self.device,
                &self.queue,
                &self.output.view,
                options.corner_radius as f32 * scale,
                wgpu::CompositeAlphaMode::PostMultiplied,
            );
        }
        Ok(stats)
    }
}

pub fn run(
    path: Option<&Path>,
    options: &WindowOptions,
    focus: Option<String>,
    scale: f64,
) -> Result<(), Box<dyn Error>> {
    options.validate()?;
    let viewport = WindowViewport::from_logical(options.size, scale)?;
    let mut renderer = OffscreenRenderer::new(options, viewport)?;
    let mut host = demo(options, viewport, focus)?;
    let stats = renderer.draw(&mut host, options, viewport)?;
    println!(
        "{} UI draws ({} quads, {} glyphs, {} opacity composites), {} window compositor draws",
        stats.draws(),
        stats.quads,
        stats.glyphs,
        stats.layer_draws,
        usize::from(renderer.compositor.is_some())
    );
    let Some(path) = path else {
        renderer.device.poll(wgpu::PollType::wait_indefinitely())?;
        return Ok(());
    };

    let (width, height) = renderer.output.size();
    let pixels = renderer
        .output
        .read_pixels(&renderer.device, &renderer.queue)?;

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
