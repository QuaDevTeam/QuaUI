use super::{symbol, system_library, DriverSetting, Library};
use std::ffi::{c_char, c_void, CString};

// IDs and NV_GET_VRR_INFO_V1 layout from NVIDIA's nvapi_interface.h and nvapi.h.
type Query = unsafe extern "C" fn(u32) -> *const c_void;
type Initialize = unsafe extern "C" fn() -> i32;
type DisplayId = unsafe extern "C" fn(*const c_char, *mut u32) -> i32;
type GetVrr = unsafe extern "C" fn(u32, *mut VrrInfo) -> i32;

#[repr(C)]
#[derive(Default)]
struct VrrInfo {
    version: u32,
    flags: u32,
    reserved: [u32; 4],
}

struct NvApi {
    _library: Library,
    display_id: DisplayId,
    get_vrr: GetVrr,
    unload: Initialize,
}

impl NvApi {
    fn open() -> Option<Self> {
        let library = system_library(if cfg!(target_pointer_width = "64") {
            "nvapi64.dll"
        } else {
            "nvapi.dll"
        })?;
        // SAFETY: resolve each published ID with its corresponding C ABI.
        unsafe {
            let query: Query = symbol(&library, c"nvapi_QueryInterface")?;
            let init = std::mem::transmute::<*const c_void, Option<Initialize>>(query(0x0150e828))?;
            let unload =
                std::mem::transmute::<*const c_void, Option<Initialize>>(query(0xd22bdd7e))?;
            let display_id =
                std::mem::transmute::<*const c_void, Option<DisplayId>>(query(0xae457190))?;
            let get_vrr = std::mem::transmute::<*const c_void, Option<GetVrr>>(query(0xdf8fda57))?;
            if init() != 0 {
                return None;
            }
            Some(Self {
                _library: library,
                display_id,
                get_vrr,
                unload,
            })
        }
    }

    fn setting(&self, name: &str) -> Option<DriverSetting> {
        let name = CString::new(name).ok()?;
        let mut display_id = 0;
        let mut info = VrrInfo {
            version: (1 << 16) | std::mem::size_of::<VrrInfo>() as u32,
            ..Default::default()
        };
        // SAFETY: both output buffers and the NUL-terminated source name live through the calls.
        unsafe {
            if (self.display_id)(name.as_ptr(), &mut display_id) != 0
                || (self.get_vrr)(display_id, &mut info) != 0
            {
                return None;
            }
        }
        Some(DriverSetting {
            enabled: requested_for_display(info.flags),
            range: None,
        })
    }
}

fn requested_for_display(flags: u32) -> bool {
    // NV_GET_VRR_INFO_V1: possible and requested. Live scanout can still be
    // inactive before we have created a compatible swapchain.
    flags & 0b110 == 0b110
}

impl Drop for NvApi {
    fn drop(&mut self) {
        unsafe {
            (self.unload)();
        }
    }
}

pub(super) fn setting(name: &str) -> Option<DriverSetting> {
    thread_local! { static DRIVER: Option<NvApi> = NvApi::open(); }
    DRIVER.with(|driver| driver.as_ref()?.setting(name))
}

#[cfg(test)]
mod tests {
    #[test]
    fn driver_request_and_capability_are_both_required() {
        for flags in [0, 1, 2, 4, 8, 16, 2 | 8] {
            assert!(!super::requested_for_display(flags));
        }
        assert!(super::requested_for_display(6));
        assert!(super::requested_for_display(31));
    }
}
