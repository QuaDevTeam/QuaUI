use std::error::Error;

/// Display-free render attachment and reusable readback buffer. Each row
/// returned by read_pixels contains exactly width * 4 bytes in texture order.
pub struct OffscreenTarget {
    texture: wgpu::Texture,
    pub view: wgpu::TextureView,
    readback: wgpu::Buffer,
    stride: u32,
}

impl OffscreenTarget {
    pub fn new(
        device: &wgpu::Device,
        width: u32,
        height: u32,
        format: wgpu::TextureFormat,
    ) -> Result<Self, Box<dyn Error>> {
        if !matches!(
            format,
            wgpu::TextureFormat::Rgba8Unorm | wgpu::TextureFormat::Bgra8Unorm
        ) {
            return Err("offscreen readback requires an 8-bit RGBA or BGRA texture".into());
        }
        let limit = device.limits().max_texture_dimension_2d;
        if width == 0 || height == 0 || width > limit || height > limit {
            return Err("unsupported offscreen texture dimensions".into());
        }
        let stride = (width * 4).next_multiple_of(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT);
        let bytes = u64::from(stride) * u64::from(height);
        if bytes > device.limits().max_buffer_size {
            return Err("offscreen image exceeds GPU readback limits".into());
        }
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("QuaUI offscreen window"),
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
        let view = texture.create_view(&Default::default());
        let readback = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("QuaUI window readback"),
            size: bytes,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        Ok(Self {
            texture,
            view,
            readback,
            stride,
        })
    }

    pub fn size(&self) -> (u32, u32) {
        (self.texture.width(), self.texture.height())
    }

    /// Resize both the attachment and its padded readback buffer, keeping the
    /// current target if the requested dimensions cannot be allocated.
    pub fn resize(
        &mut self,
        device: &wgpu::Device,
        width: u32,
        height: u32,
    ) -> Result<(), Box<dyn Error>> {
        if self.size() != (width, height) {
            *self = Self::new(device, width, height, self.texture.format())?;
        }
        Ok(())
    }

    pub fn read_pixels(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
    ) -> Result<Vec<u8>, Box<dyn Error>> {
        let mut encoder = device.create_command_encoder(&Default::default());
        encoder.copy_texture_to_buffer(
            self.texture.as_image_copy(),
            wgpu::TexelCopyBufferInfo {
                buffer: &self.readback,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(self.stride),
                    rows_per_image: None,
                },
            },
            self.texture.size(),
        );
        queue.submit([encoder.finish()]);
        let (send, recv) = std::sync::mpsc::channel();
        self.readback
            .map_async(wgpu::MapMode::Read, .., move |result| {
                let _ = send.send(result);
            });
        device.poll(wgpu::PollType::wait_indefinitely())?;
        recv.recv()??;
        let (width, height) = self.size();
        let pixels = self.readback.get_mapped_range(..).map(|mapped| {
            let mut pixels = Vec::with_capacity(width as usize * height as usize * 4);
            for line in mapped.chunks_exact(self.stride as usize) {
                pixels.extend_from_slice(&line[..width as usize * 4]);
            }
            pixels
        });
        self.readback.unmap();
        Ok(pixels?)
    }
}
