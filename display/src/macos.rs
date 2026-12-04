use super::{DisplayRefresh, MonitorHandle};
use objc2::{rc::Retained, MainThreadMarker};
use objc2_app_kit::NSScreen;
use winit::platform::macos::MonitorHandleExtMacOS;

pub(super) fn probe(monitor: &MonitorHandle, result: &mut DisplayRefresh) {
    if !objc2::available!(macos = 12.0) || MainThreadMarker::new().is_none() {
        return;
    }
    let Some(ptr) = monitor.ns_screen() else {
        return;
    };
    // SAFETY: winit supplies a live NSScreen on the checked AppKit thread.
    let Some(screen) = (unsafe { Retained::<NSScreen>::retain(ptr.cast()) }) else {
        return;
    };
    if let Some(range) = refresh_range(
        screen.minimumRefreshInterval(),
        screen.maximumRefreshInterval(),
    ) {
        result.range_millihertz = Some(range);
        result.variable_refresh_enabled = Some(range.0 < range.1);
        // CoreGraphics can report a rounded mode such as 144 Hz for a fixed
        // 143.963 Hz output, or zero for a variable mode. AppKit's shortest
        // interval gives the cadence ceiling in either case.
        result.nominal_millihertz = Some(range.1);
    }
}

fn refresh_range(shortest: f64, longest: f64) -> Option<(u32, u32)> {
    if !(shortest.is_finite() && longest.is_finite() && shortest > 0.0 && longest >= shortest) {
        return None;
    }
    let min = (1000.0 / longest).round();
    let max = (1000.0 / shortest).round();
    (min >= 1.0 && max <= f64::from(u32::MAX)).then_some((min as u32, max as u32))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn appkit_fixed_variable_and_unavailable_intervals() {
        assert_eq!(refresh_range(1. / 144., 1. / 48.), Some((48_000, 144_000)));
        assert_eq!(
            refresh_range(1. / 143.963, 1. / 143.963),
            Some((143_963, 143_963))
        );
        assert_eq!(
            refresh_range(1. / 59.94, 1. / 59.94),
            Some((59_940, 59_940))
        );
        assert_eq!(refresh_range(0., 0.), None);
        assert_eq!(refresh_range(0.01, f64::NAN), None);
        assert_eq!(refresh_range(0.02, 0.01), None);
    }
}
