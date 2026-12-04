//! Per-window presentation policy, independent of the host's wgpu version.
use std::time::{Duration, Instant};
use winit::{
    monitor::MonitorHandle,
    window::{Fullscreen, Window},
};

#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

/// The OS mode and driver setting for the window's current output. Physical
/// scanout timing is not observable through the swapchain.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct DisplayRefresh {
    pub borderless_fullscreen: bool,
    pub nominal_millihertz: Option<u32>,
    pub range_millihertz: Option<(u32, u32)>,
    pub variable_refresh_enabled: Option<bool>,
    /// The DXGI output adapter's LUID (low, high), after checking ALLOW_TEARING.
    dxgi_adapter: Option<(u32, i32)>,
}

impl DisplayRefresh {
    /// The only adapter eligible for immediate presentation on this window.
    /// The host also checks the actual backend and swapchain capabilities.
    pub fn dxgi_vrr_adapter(&self) -> Option<(u32, i32)> {
        self.dxgi_adapter
            .filter(|_| self.borderless_fullscreen && self.variable_refresh_enabled == Some(true))
    }

    /// Call only for an opaque DX12 swapchain. All other targets use FIFO.
    pub fn allows_dxgi_immediate(&self, adapter_luid: (u32, i32), surface_immediate: bool) -> bool {
        surface_immediate && self.dxgi_vrr_adapter() == Some(adapter_luid)
    }

    fn probe(monitor: Option<&MonitorHandle>, borderless_fullscreen: bool) -> Self {
        let mut result = Self {
            borderless_fullscreen,
            ..Self::default()
        };
        if let Some(monitor) = monitor {
            result.nominal_millihertz = monitor.refresh_rate_millihertz().filter(|hz| *hz > 0);
            #[cfg(target_os = "macos")]
            macos::probe(monitor, &mut result);
            #[cfg(windows)]
            windows::probe(monitor, &mut result);
        }
        result
    }
}

/// Sample on the window thread before presenting. Mode and monitor changes
/// invalidate immediately; driver settings are re-read during existing frames.
#[derive(Default)]
pub struct WindowRefresh {
    last_monitor: Option<MonitorHandle>,
    checked: Option<Instant>,
    current: DisplayRefresh,
    #[cfg(windows)]
    worker: Option<windows::ProbeWorker>,
    #[cfg(windows)]
    generation: u64,
    #[cfg(windows)]
    confirmed_at: Option<Instant>,
}

impl WindowRefresh {
    pub fn current(&self) -> DisplayRefresh {
        self.current
    }

    pub fn sample(&mut self, window: &Window) -> DisplayRefresh {
        let borderless = matches!(window.fullscreen(), Some(Fullscreen::Borderless(_)));
        let monitor = window.current_monitor();
        let now = Instant::now();
        let changed =
            self.last_monitor != monitor || self.current.borderless_fullscreen != borderless;
        if changed
            || self
                .checked
                .is_none_or(|time| now.duration_since(time) >= Duration::from_secs(1))
        {
            #[cfg(windows)]
            {
                // Invalidate before presenting on another output. Driver and
                // topology queries run off the render thread even on hotplug.
                if changed {
                    self.generation = self.generation.wrapping_add(1);
                    self.current = DisplayRefresh {
                        nominal_millihertz: monitor
                            .as_ref()
                            .and_then(MonitorHandle::refresh_rate_millihertz)
                            .filter(|&rate| rate > 0),
                        borderless_fullscreen: borderless,
                        ..Default::default()
                    };
                }
                if let Some(monitor) = &monitor {
                    if self.worker.is_none() {
                        self.worker = windows::ProbeWorker::start();
                    }
                    if let Some(worker) = &self.worker {
                        worker.request(self.generation, monitor.clone(), borderless);
                    }
                }
            }
            #[cfg(not(windows))]
            {
                self.current = DisplayRefresh::probe(monitor.as_ref(), borderless);
            }
            self.last_monitor = monitor;
            self.checked = Some(now);
        }
        #[cfg(windows)]
        if let Some(worker) = &self.worker {
            if let Some((time, sample)) = worker.take(self.generation) {
                self.current = sample;
                self.confirmed_at = Some(time);
            }
            // A stalled driver or a long suspension must not retain permission
            // from an older configuration while a new query is pending.
            if self
                .confirmed_at
                .is_some_and(|time| time.elapsed() > Duration::from_secs(3))
            {
                self.current.variable_refresh_enabled = None;
                self.current.range_millihertz = None;
                self.current.dxgi_adapter = None;
            }
        }
        self.current
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_confirmed_fullscreen_output_on_the_rendering_gpu_allows_tearing() {
        let gpu = (0x1002, 0x1234);
        let active = DisplayRefresh {
            nominal_millihertz: Some(144_000),
            borderless_fullscreen: true,
            dxgi_adapter: Some(gpu),
            variable_refresh_enabled: Some(true),
            ..Default::default()
        };
        let choose = |state: DisplayRefresh| state.allows_dxgi_immediate(gpu, true);
        assert!(choose(active));
        assert!(!active.allows_dxgi_immediate(gpu, false));
        assert!(!active.allows_dxgi_immediate((gpu.0, 1), true));
        assert!(!choose(DisplayRefresh {
            borderless_fullscreen: false,
            ..active
        }));
        assert!(!choose(DisplayRefresh {
            dxgi_adapter: None,
            ..active
        }));
        for enabled in [None, Some(false)] {
            assert!(!choose(DisplayRefresh {
                variable_refresh_enabled: enabled,
                ..active
            }));
        }
    }
}
