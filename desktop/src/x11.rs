use std::error::Error;
use winit::raw_window_handle::{HasWindowHandle, RawWindowHandle};
use winit::window::Window;
use x11rb::protocol::xproto::{ConnectionExt, PropMode};
use x11rb::wrapper::ConnectionExt as _;

use super::WindowOptions;

pub(crate) fn window_id(window: &Window) -> Result<Option<u32>, Box<dyn Error>> {
    Ok(match window.window_handle()?.as_raw() {
        RawWindowHandle::Xlib(h) => Some(h.window as u32),
        RawWindowHandle::Xcb(h) => Some(h.window.get()),
        _ => None,
    })
}

/// Winit sets Motif hints for decorations and resizing but its X11 button
/// setter is empty. Preserve those hints when restricting window operations.
pub fn apply_buttons(window: &Window, options: &WindowOptions) -> Result<(), Box<dyn Error>> {
    let Some(id) = window_id(window)? else {
        return Ok(());
    };
    let (connection, _) = x11rb::connect(None)?;
    let atom = connection
        .intern_atom(false, b"_MOTIF_WM_HINTS")?
        .reply()?
        .atom;
    let property = connection
        .get_property(false, id, atom, atom, 0, 5)?
        .reply()?;
    let mut hints = [0; 5];
    if let Some(values) = property.value32() {
        for (dest, value) in hints.iter_mut().zip(values) {
            *dest = value;
        }
    }
    const FUNCTIONS: u32 = 1;
    const RESIZE: u32 = 2;
    const MOVE: u32 = 4;
    const MINIMIZE: u32 = 8;
    const MAXIMIZE: u32 = 16;
    const CLOSE: u32 = 32;
    let mut allowed = MOVE;
    for (enabled, bit) in [
        (options.resizable, RESIZE),
        (options.minimizable, MINIMIZE),
        (options.maximizable, MAXIMIZE),
        (options.closable, CLOSE),
    ] {
        if enabled {
            allowed |= bit;
        }
    }
    hints[0] |= FUNCTIONS;
    hints[1] = allowed;
    connection
        .change_property32(PropMode::REPLACE, id, atom, atom, &hints)?
        .check()?;
    Ok(())
}
