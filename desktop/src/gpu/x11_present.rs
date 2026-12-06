//! Software Vulkan on X11 can advertise alpha modes while presenting
//! only root-depth pixels. Copy the same GPU paint into the ARGB drawable.
use std::error::Error;
use winit::window::Window;
use x11rb::{
    connection::{Connection, RequestConnection},
    protocol::xproto::{ConnectionExt, CreateGCAux, ImageFormat, ImageOrder},
    rust_connection::RustConnection,
};

pub(super) struct X11Presenter {
    connection: RustConnection,
    window: u32,
    gc: u32,
}

impl X11Presenter {
    pub fn new(window: &Window) -> Result<Option<Self>, Box<dyn Error>> {
        let Some(id) = crate::x11::window_id(window)? else {
            return Ok(None);
        };
        let (connection, screen) = x11rb::connect(None)?;
        let visual = connection.get_window_attributes(id)?.reply()?.visual;
        let setup = connection.setup();
        let argb = setup.roots[screen]
            .allowed_depths
            .iter()
            .filter(|d| d.depth == 32)
            .flat_map(|d| &d.visuals)
            .any(|v| {
                v.visual_id == visual
                    && v.red_mask == 0xff0000
                    && v.green_mask == 0xff00
                    && v.blue_mask == 0xff
            });
        if !argb {
            return Err("an X11 ARGB32 visual is required for a transparent window".into());
        }
        let gc = connection.generate_id()?;
        connection.create_gc(gc, id, &CreateGCAux::new())?.check()?;
        Ok(Some(Self {
            connection,
            window: id,
            gc,
        }))
    }

    pub fn write(&mut self, size: (u32, u32), mut pixels: Vec<u8>) -> Result<(), Box<dyn Error>> {
        if self.connection.setup().image_byte_order == ImageOrder::MSB_FIRST {
            for pixel in pixels.chunks_exact_mut(4) {
                pixel.reverse();
            }
        }
        let (width, _) = size;
        let stride = width as usize * 4;
        let rows = (self.connection.maximum_request_bytes().saturating_sub(32) / stride).max(1);
        for (i, band) in pixels.chunks(rows * stride).enumerate() {
            self.connection
                .put_image(
                    ImageFormat::Z_PIXMAP,
                    self.window,
                    self.gc,
                    width.try_into()?,
                    (band.len() / stride).try_into()?,
                    0,
                    (i * rows).try_into()?,
                    0,
                    32,
                    band,
                )?
                .check()?;
        }
        Ok(())
    }
}
