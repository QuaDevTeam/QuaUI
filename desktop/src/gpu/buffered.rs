use super::OffscreenTarget;
use std::error::Error;

#[cfg(target_os = "windows")]
use super::win32_present::LayeredPresenter as NativeBlit;
#[cfg(target_os = "linux")]
use super::x11_present::X11Presenter as NativeBlit;

/// Reuse the GPU target when a window needs native per-pixel presentation.
pub(super) struct BufferedPresenter {
    native: NativeBlit,
    target: Option<OffscreenTarget>,
}

impl BufferedPresenter {
    pub fn new(native: NativeBlit) -> Self {
        Self {
            native,
            target: None,
        }
    }

    pub fn view(
        &mut self,
        device: &wgpu::Device,
        size: (u32, u32),
    ) -> Result<wgpu::TextureView, Box<dyn Error>> {
        if self.target.as_ref().is_none_or(|t| t.size() != size) {
            self.target = Some(OffscreenTarget::new(
                device,
                size.0,
                size.1,
                wgpu::TextureFormat::Bgra8Unorm,
            )?);
        }
        Ok(self.target.as_ref().unwrap().view.clone())
    }

    pub fn present(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
    ) -> Result<(), Box<dyn Error>> {
        let target = self
            .target
            .as_mut()
            .expect("view initialized the readback target");
        self.native
            .write(target.size(), target.read_pixels(device, queue)?)
    }
}
