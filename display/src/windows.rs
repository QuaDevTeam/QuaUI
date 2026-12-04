use super::{DisplayRefresh, MonitorHandle};
use ::windows::core::BOOL;
use ::windows::Win32::{
    Devices::Display::*,
    Foundation::ERROR_SUCCESS,
    Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory5, DXGI_FEATURE_PRESENT_ALLOW_TEARING},
};
use libloading::os::windows::{Library, LOAD_LIBRARY_SEARCH_SYSTEM32};
use std::{ffi::CStr, mem::size_of_val};
use winit::platform::windows::MonitorHandleExtWindows;

mod amd;
mod nvidia;

use std::sync::mpsc::{self, Receiver, SyncSender};

pub(super) struct ProbeWorker {
    requests: SyncSender<(u64, MonitorHandle, bool)>,
    samples: Receiver<(u64, std::time::Instant, DisplayRefresh)>,
}

impl ProbeWorker {
    pub(super) fn start() -> Option<Self> {
        let (requests, jobs) = mpsc::sync_channel::<(u64, MonitorHandle, bool)>(1);
        let (results, samples) = mpsc::channel();
        std::thread::Builder::new()
            .name("display-refresh".into())
            .spawn(move || {
                for (generation, monitor, fullscreen) in jobs {
                    let started = std::time::Instant::now();
                    let sample = DisplayRefresh::probe(Some(&monitor), fullscreen);
                    if results.send((generation, started, sample)).is_err() {
                        break;
                    }
                }
            })
            .ok()?;
        Some(Self { requests, samples })
    }

    pub(super) fn request(&self, generation: u64, monitor: MonitorHandle, fullscreen: bool) {
        let _ = self.requests.try_send((generation, monitor, fullscreen));
    }

    pub(super) fn take(&self, generation: u64) -> Option<(std::time::Instant, DisplayRefresh)> {
        self.samples
            .try_iter()
            .filter(|(id, _, _)| *id == generation)
            .map(|(_, time, sample)| (time, sample))
            .last()
    }
}

pub(super) struct DriverSetting {
    enabled: bool,
    range: Option<(u32, u32)>,
}

pub(super) fn probe(monitor: &MonitorHandle, result: &mut DisplayRefresh) {
    // A new factory sees output topology changes. Match the window's HMONITOR
    // before reading either vendor's per-display setting.
    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory5>() }) else {
        return;
    };
    let mut tearing = BOOL::default();
    let supports_tearing = unsafe {
        factory.CheckFeatureSupport(
            DXGI_FEATURE_PRESENT_ALLOW_TEARING,
            (&raw mut tearing).cast(),
            size_of_val(&tearing) as u32,
        )
    }
    .is_ok()
        && tearing.as_bool();

    for index in 0.. {
        let Ok(adapter) = (unsafe { factory.EnumAdapters1(index) }) else {
            break;
        };
        let Ok(gpu) = (unsafe { adapter.GetDesc1() }) else {
            continue;
        };
        for index in 0.. {
            let Ok(output) = (unsafe { adapter.EnumOutputs(index) }) else {
                break;
            };
            let Ok(desc) = (unsafe { output.GetDesc() }) else {
                continue;
            };
            if desc.Monitor.0 as isize != monitor.hmonitor() {
                continue;
            }
            let Some(rate) = single_target(&desc.DeviceName) else {
                return;
            };
            result.nominal_millihertz = rate.or(result.nominal_millihertz);
            let name = String::from_utf16_lossy(
                desc.DeviceName
                    .split(|&c| c == 0)
                    .next()
                    .unwrap_or_default(),
            );
            let setting = match gpu.VendorId {
                0x10de => nvidia::setting(&name),
                0x1002 => amd::setting(&name),
                _ => None,
            };
            if let Some(setting) = setting {
                result.variable_refresh_enabled = Some(setting.enabled);
                result.range_millihertz = setting.range;
                if supports_tearing {
                    result.dxgi_adapter = Some((gpu.AdapterLuid.LowPart, gpu.AdapterLuid.HighPart));
                }
            }
            return;
        }
    }
}

// A GDI source can feed multiple physical targets in clone mode. A vendor
// result for just one of them cannot authorize immediate presentation.
fn single_target(name: &[u16; 32]) -> Option<Option<u32>> {
    let (mut path_count, mut mode_count) = (0, 0);
    // SAFETY: the CCD functions receive initialized records of the published
    // size. If a hotplug invalidates the counts, the next sample retries.
    unsafe {
        if GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut path_count, &mut mode_count)
            != ERROR_SUCCESS
        {
            return None;
        }
        let mut paths = vec![DISPLAYCONFIG_PATH_INFO::default(); path_count as usize];
        let mut modes = vec![DISPLAYCONFIG_MODE_INFO::default(); mode_count as usize];
        if QueryDisplayConfig(
            QDC_ONLY_ACTIVE_PATHS,
            &mut path_count,
            paths.as_mut_ptr(),
            &mut mode_count,
            modes.as_mut_ptr(),
            None,
        ) != ERROR_SUCCESS
        {
            return None;
        }
        let mut result = None;
        for path in &paths[..path_count as usize] {
            let mut source = DISPLAYCONFIG_SOURCE_DEVICE_NAME::default();
            source.header = DISPLAYCONFIG_DEVICE_INFO_HEADER {
                r#type: DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
                size: size_of_val(&source) as u32,
                adapterId: path.sourceInfo.adapterId,
                id: path.sourceInfo.id,
            };
            if DisplayConfigGetDeviceInfo(&mut source.header) != 0 {
                return None;
            }
            if source.viewGdiDeviceName.split(|&c| c == 0).next() == name.split(|&c| c == 0).next()
            {
                if result.is_some() {
                    return None;
                }
                let hz = path.targetInfo.refreshRate;
                let mhz = (u64::from(hz.Numerator) * 1000 + u64::from(hz.Denominator) / 2)
                    .checked_div(u64::from(hz.Denominator))
                    .and_then(|rate| u32::try_from(rate).ok())
                    .filter(|&rate| rate > 0);
                result = Some(mhz);
            }
        }
        result
    }
}

fn system_library(name: &str) -> Option<Library> {
    // SAFETY: load only installed system driver libraries, never a game-local DLL.
    unsafe { Library::load_with_flags(name, LOAD_LIBRARY_SEARCH_SYSTEM32).ok() }
}

/// The caller supplies the exact signature from the vendor's public ABI and
/// keeps the library alive for as long as the function is used.
unsafe fn symbol<T: Copy>(library: &Library, name: &CStr) -> Option<T> {
    unsafe { library.get::<T>(name.to_bytes_with_nul()).ok().map(|f| *f) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_late_driver_reply_from_the_previous_monitor_cannot_enable_immediate() {
        let (requests, _jobs) = mpsc::sync_channel(1);
        let (results, samples) = mpsc::channel();
        let worker = ProbeWorker { requests, samples };
        let time = std::time::Instant::now();
        let active = DisplayRefresh {
            borderless_fullscreen: true,
            variable_refresh_enabled: Some(true),
            dxgi_adapter: Some((1, 2)),
            ..Default::default()
        };
        results.send((1, time, active)).unwrap();
        assert!(worker.take(2).is_none());
        results.send((2, time, active)).unwrap();
        results.send((2, time, DisplayRefresh::default())).unwrap();
        results.send((1, time, active)).unwrap();
        assert!(worker.take(2).unwrap().1.dxgi_vrr_adapter().is_none());
    }
}
