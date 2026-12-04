use super::{symbol, system_library, DriverSetting, Library};
use std::{
    ffi::{c_int, c_void},
    mem::size_of,
    ptr, slice,
};

// Windows layouts and entry points from the public AMD Display Library SDK.
// strDisplayName identifies a GDI source. The logical display index comes
// from ADL, not from the OS source number or an enumeration ordinal.
#[repr(C)]
#[derive(Clone, Copy)]
struct AdapterInfo {
    size: i32,
    index: i32,
    udid: [u8; 256],
    bus: i32,
    device: i32,
    function: i32,
    vendor: i32,
    adapter_name: [u8; 256],
    display_name: [u8; 256],
    present: i32,
    exists: i32,
    driver_path: [u8; 256],
    driver_path_ext: [u8; 256],
    pnp: [u8; 256],
    os_index: i32,
}

#[repr(C)]
struct DisplayInfo {
    logical_index: i32,
    physical_index: i32,
    logical_adapter: i32,
    physical_adapter: i32,
    controller: i32,
    name: [u8; 256],
    manufacturer: [u8; 256],
    display_type: i32,
    output_type: i32,
    connector: i32,
    mask: i32,
    flags: i32,
}

type Context = *mut c_void;
type Allocate = unsafe extern "system" fn(c_int) -> *mut c_void;
type Create = unsafe extern "C" fn(Allocate, i32, *mut Context) -> i32;
type Destroy = unsafe extern "C" fn(Context) -> i32;
type Count = unsafe extern "C" fn(Context, *mut i32) -> i32;
type Adapters = unsafe extern "C" fn(Context, *mut AdapterInfo, i32) -> i32;
type Displays = unsafe extern "C" fn(Context, i32, *mut i32, *mut *mut DisplayInfo, i32) -> i32;
type FreeSync =
    unsafe extern "C" fn(Context, i32, i32, *mut i32, *mut i32, *mut i32, *mut i32) -> i32;

unsafe extern "system" fn allocate(size: c_int) -> *mut c_void {
    usize::try_from(size).map_or(ptr::null_mut(), |n| unsafe { libc::malloc(n) })
}

struct Adl {
    _library: Library,
    context: Context,
    destroy: Destroy,
    count: Count,
    adapters: Adapters,
    displays: Displays,
    freesync: FreeSync,
}

impl Adl {
    fn open() -> Option<Self> {
        let library = system_library(if cfg!(target_pointer_width = "64") {
            "atiadlxx.dll"
        } else {
            "atiadlxy.dll"
        })?;
        // SAFETY: ADL2 uses a client-owned context and the C signatures above.
        unsafe {
            let create: Create = symbol(&library, c"ADL2_Main_Control_Create")?;
            let destroy = symbol(&library, c"ADL2_Main_Control_Destroy")?;
            let count = symbol(&library, c"ADL2_Adapter_NumberOfAdapters_Get")?;
            let adapters = symbol(&library, c"ADL2_Adapter_AdapterInfo_Get")?;
            let displays = symbol(&library, c"ADL2_Display_DisplayInfo_Get")?;
            let freesync = symbol(&library, c"ADL2_Display_FreeSyncState_Get")?;
            let mut context = ptr::null_mut();
            if create(allocate, 1, &mut context) != 0 || context.is_null() {
                return None;
            }
            Some(Self {
                _library: library,
                context,
                destroy,
                count,
                adapters,
                displays,
                freesync,
            })
        }
    }

    fn setting(&self, name: &str) -> Option<DriverSetting> {
        // SAFETY: ADL fills sized C records and supplies its display array
        // through our malloc callback. Release that array on every outcome.
        unsafe {
            let mut count = 0;
            if (self.count)(self.context, &mut count) != 0 || !(1..=1024).contains(&count) {
                return None;
            }
            let mut blank: AdapterInfo = std::mem::zeroed();
            blank.size = size_of::<AdapterInfo>() as i32;
            let mut adapters = vec![blank; count as usize];
            if (self.adapters)(self.context, adapters.as_mut_ptr(), count * blank.size) != 0 {
                return None;
            }
            let mut matching = adapters.iter().filter(|a| {
                a.present != 0
                    && a.exists != 0
                    && a.display_name
                        .split(|&c| c == 0)
                        .next()
                        .is_some_and(|s| s.eq_ignore_ascii_case(name.as_bytes()))
            });
            let adapter = matching.next()?.index;
            if matching.next().is_some() {
                return None;
            }
            let mut displays = ptr::null_mut();
            let status = (self.displays)(self.context, adapter, &mut count, &mut displays, 0);
            let index = if status == 0 && !displays.is_null() && (1..=1024).contains(&count) {
                let all = slice::from_raw_parts(displays, count as usize);
                // ADL_DISPLAY_DISPLAYINFO_DISPLAYCONNECTED | DISPLAYMAPPED
                let mut active = all
                    .iter()
                    .filter(|d| d.logical_adapter == adapter && d.mask & d.flags & 3 == 3);
                let first = active.next().map(|d| d.logical_index);
                first.filter(|_| active.next().is_none())
            } else {
                None
            };
            libc::free(displays.cast());
            let (mut current, mut default, mut min, mut max) = (0, 0, 0, 0);
            if (self.freesync)(
                self.context,
                adapter,
                index?,
                &mut current,
                &mut default,
                &mut min,
                &mut max,
            ) != 0
            {
                return None;
            }
            Some(gaming_setting(current, min, max))
        }
    }
}

impl Drop for Adl {
    fn drop(&mut self) {
        unsafe {
            (self.destroy)(self.context);
        }
    }
}

pub(super) fn setting(name: &str) -> Option<DriverSetting> {
    thread_local! { static DRIVER: Option<Adl> = Adl::open(); }
    DRIVER.with(|driver| driver.as_ref()?.setting(name))
}

fn gaming_setting(current: i32, min: i32, max: i32) -> DriverSetting {
    DriverSetting {
        // ADL_FREESYNC_USECASE_GAMING; the range is reported in microhertz.
        enabled: current & 4 != 0 && min > 0 && max > min,
        range: (min > 0 && max >= min).then_some((min as u32 / 1000, max as u32 / 1000)),
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_gaming_freesync_with_a_variable_range_qualifies() {
        let setting = super::gaming_setting(7, 48_000_000, 143_975_000);
        assert!(setting.enabled);
        assert_eq!(setting.range, Some((48_000, 143_975)));
        assert!(!super::gaming_setting(2, 48_000_000, 144_000_000).enabled);
        assert!(!super::gaming_setting(4, 60_000_000, 60_000_000).enabled);
        assert!(!super::gaming_setting(4, 0, 144_000_000).enabled);
    }
}
