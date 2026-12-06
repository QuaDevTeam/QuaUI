//! Win32 fallback for a borderless window when DXGI cannot present to a visual.
//! UpdateLayeredWindow consumes the same premultiplied BGRA pixels as DirectComposition.
use std::{error::Error, ffi::c_void, io, mem::size_of, ptr};
use windows_sys::Win32::{
    Foundation::{SetLastError, HWND, POINT, SIZE},
    Graphics::Gdi::{
        CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, SelectObject, AC_SRC_ALPHA,
        AC_SRC_OVER, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, BLENDFUNCTION, DIB_RGB_COLORS, HBITMAP,
        HDC, HGDIOBJ,
    },
    UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, UpdateLayeredWindow, GWL_EXSTYLE, ULW_ALPHA,
        WS_EX_LAYERED, WS_EX_NOREDIRECTIONBITMAP,
    },
};
use winit::{
    raw_window_handle::{HasWindowHandle, RawWindowHandle},
    window::Window,
};

pub(super) struct LayeredPresenter {
    hwnd: HWND,
    original_composition: isize,
    bitmap: Option<Bitmap>,
}

impl LayeredPresenter {
    pub fn new(window: &Window) -> Result<Self, Box<dyn Error>> {
        let RawWindowHandle::Win32(handle) = window.window_handle()?.as_raw() else {
            return Err("expected a Win32 window handle".into());
        };
        let hwnd = handle.hwnd.get() as HWND;
        // WindowSurface retains the winit window and calls us on its UI thread.
        let original_composition =
            unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) } & COMPOSITION_BITS;
        set_composition(hwnd, WS_EX_LAYERED as isize)?;
        Ok(Self {
            hwnd,
            original_composition,
            bitmap: None,
        })
    }

    pub fn write(&mut self, size: (u32, u32), pixels: Vec<u8>) -> Result<(), Box<dyn Error>> {
        // winit can reapply its window styles after a change to the chrome or level.
        set_composition(self.hwnd, WS_EX_LAYERED as isize)?;
        if self.bitmap.as_ref().is_none_or(|b| b.size != size) {
            self.bitmap = Some(Bitmap::new(size)?);
        }
        let bitmap = self.bitmap.as_ref().unwrap();
        let extent = SIZE {
            cx: size.0 as i32,
            cy: size.1 as i32,
        };
        let source = POINT { x: 0, y: 0 };
        let blend = BLENDFUNCTION {
            BlendOp: AC_SRC_OVER as u8,
            BlendFlags: 0,
            SourceConstantAlpha: 255,
            AlphaFormat: AC_SRC_ALPHA as u8,
        };
        if pixels.len() != bitmap.bytes {
            return Err("unexpected Win32 bitmap size".into());
        }
        // A top-down DIB at 32 bpp has exactly four contiguous bytes per pixel.
        unsafe {
            ptr::copy_nonoverlapping(pixels.as_ptr(), bitmap.bits, bitmap.bytes);
            if UpdateLayeredWindow(
                self.hwnd,
                ptr::null_mut(),
                ptr::null(),
                &extent,
                bitmap.dc,
                &source,
                0,
                &blend,
                ULW_ALPHA,
            ) == 0
            {
                return Err(io::Error::last_os_error().into());
            }
        }
        Ok(())
    }
}

const COMPOSITION_BITS: isize = (WS_EX_LAYERED | WS_EX_NOREDIRECTIONBITMAP) as isize;

fn set_composition(hwnd: HWND, bits: isize) -> io::Result<()> {
    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        if style & COMPOSITION_BITS != bits {
            SetLastError(0);
            if SetWindowLongPtrW(hwnd, GWL_EXSTYLE, (style & !COMPOSITION_BITS) | bits) == 0 {
                let error = io::Error::last_os_error();
                if error.raw_os_error() != Some(0) {
                    return Err(error);
                }
            }
        }
    }
    Ok(())
}

impl Drop for LayeredPresenter {
    fn drop(&mut self) {
        let _ = set_composition(self.hwnd, self.original_composition);
    }
}

struct Bitmap {
    size: (u32, u32),
    bytes: usize,
    dc: HDC,
    bitmap: HBITMAP,
    previous: HGDIOBJ,
    bits: *mut u8,
}

impl Bitmap {
    fn new(size: (u32, u32)) -> Result<Self, Box<dyn Error>> {
        let width = i32::try_from(size.0)?;
        let height = i32::try_from(size.1)?;
        let bytes = usize::try_from(u64::from(size.0) * u64::from(size.1) * 4)?;
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits: *mut c_void = ptr::null_mut();
        unsafe {
            let dc = CreateCompatibleDC(ptr::null_mut());
            if dc.is_null() {
                return Err(io::Error::last_os_error().into());
            }
            let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, ptr::null_mut(), 0);
            if bitmap.is_null() {
                let error = io::Error::last_os_error();
                DeleteDC(dc);
                return Err(error.into());
            }
            let previous = SelectObject(dc, bitmap);
            if previous.is_null() {
                let error = io::Error::last_os_error();
                DeleteObject(bitmap);
                DeleteDC(dc);
                return Err(error.into());
            }
            Ok(Self {
                size,
                bytes,
                dc,
                bitmap,
                previous,
                bits: bits.cast(),
            })
        }
    }
}

impl Drop for Bitmap {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.dc, self.previous);
            DeleteObject(self.bitmap);
            DeleteDC(self.dc);
        }
    }
}
