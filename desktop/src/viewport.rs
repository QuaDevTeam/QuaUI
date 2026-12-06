use crate::WindowSize;
use winit::{dpi::PhysicalSize, window::Window};

/// The backing size and display scale for one window at one instant.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct WindowViewport {
    physical: PhysicalSize<u32>,
    scale_factor: f64,
}

impl WindowViewport {
    /// Sample the client after the OS has applied any pending DPI change.
    /// Hosts can use this with their own graphics device.
    pub fn from_window(window: &Window) -> Self {
        Self::for_window(window, window.inner_size())
    }

    pub(crate) fn for_window(window: &Window, physical: PhysicalSize<u32>) -> Self {
        Self {
            physical,
            scale_factor: window.scale_factor(),
        }
    }

    /// Offscreen targets round once to the nearest physical pixel on each axis.
    pub fn from_logical(size: WindowSize, scale_factor: f64) -> Result<Self, &'static str> {
        if !scale_factor.is_finite() || scale_factor <= 0.0 || !(scale_factor as f32).is_normal() {
            return Err("pixel scale must be positive and finite");
        }
        let pixels = |logical: f64| {
            let physical = (logical * scale_factor).round();
            if !logical.is_finite()
                || logical <= 0.0
                || physical > f64::from(u32::MAX)
                || physical.max(1.0) / scale_factor > f64::from(f32::MAX)
            {
                return Err("unsupported viewport dimensions");
            }
            Ok(physical.max(1.0) as u32)
        };
        let physical = PhysicalSize::new(pixels(size.width)?, pixels(size.height)?);
        Ok(Self {
            physical,
            scale_factor,
        })
    }

    pub fn physical_size(self) -> PhysicalSize<u32> {
        self.physical
    }
    pub fn scale_factor(self) -> f64 {
        self.scale_factor
    }
    pub fn drawable(self) -> bool {
        self.physical.width > 0 && self.physical.height > 0
    }

    pub fn logical_size(self) -> (f32, f32) {
        let logical = self.physical.to_logical(self.scale_factor);
        (logical.width, logical.height)
    }
}
