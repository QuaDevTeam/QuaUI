//! Presentation options and in-process messaging for host-owned windows.
//! This module can be used without a display server, event loop or GPU.
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};

use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WindowMode {
    #[default]
    Windowed,
    /// A borderless window on the current monitor using the OS display mode.
    Fullscreen,
    Headless,
}

/// Which rectangle the size and its bounds describe on a desktop.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum WindowSizeBasis {
    #[default]
    Client,
    Outer,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WindowSize {
    pub width: f64,
    pub height: f64,
}

impl WindowSize {
    pub const fn new(width: f64, height: f64) -> Self {
        Self { width, height }
    }

    fn valid(self) -> bool {
        self.width.is_finite() && self.width > 0.0 && self.height.is_finite() && self.height > 0.0
    }

    fn fits(self, limit: Self) -> bool {
        self.width <= limit.width && self.height <= limit.height
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WindowPosition {
    pub x: f64,
    pub y: f64,
}

/// All sizes, the outer position and the client corner radius use logical pixels.
/// An absent bound leaves that side of the size range unconstrained.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct WindowOptions {
    pub title: String,
    pub mode: WindowMode,
    pub size_basis: WindowSizeBasis,
    pub size: WindowSize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min_size: Option<WindowSize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_size: Option<WindowSize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub position: Option<WindowPosition>,
    pub decorations: bool,
    pub transparent: bool,
    pub corner_radius: f64,
    pub always_on_top: bool,
    pub resizable: bool,
    pub maximizable: bool,
    pub minimizable: bool,
    pub closable: bool,
}

impl Default for WindowOptions {
    fn default() -> Self {
        Self {
            title: "QuaUI".into(),
            mode: WindowMode::Windowed,
            size_basis: WindowSizeBasis::Client,
            size: WindowSize::new(800.0, 600.0),
            min_size: None,
            max_size: None,
            position: None,
            decorations: true,
            transparent: false,
            corner_radius: 0.0,
            always_on_top: false,
            resizable: true,
            maximizable: true,
            minimizable: true,
            closable: true,
        }
    }
}

impl WindowOptions {
    /// A standalone palette. It can be the application's only window.
    pub fn floating(size: WindowSize) -> Self {
        Self {
            size,
            always_on_top: true,
            decorations: false,
            resizable: false,
            maximizable: false,
            minimizable: false,
            ..Self::default()
        }
    }

    pub fn needs_alpha(&self) -> bool {
        self.transparent || self.corner_radius > 0.0
    }

    pub fn validate(&self) -> Result<(), &'static str> {
        if !self.size.valid()
            || self.min_size.is_some_and(|s| !s.valid())
            || self.max_size.is_some_and(|s| !s.valid())
        {
            return Err("window dimensions must be positive finite logical pixels");
        }
        if self.min_size.is_some_and(|s| !s.fits(self.size))
            || self.max_size.is_some_and(|s| !self.size.fits(s))
        {
            return Err("window size must be within minSize and maxSize");
        }
        if self
            .position
            .is_some_and(|p| !(p.x.is_finite() && p.y.is_finite()))
        {
            return Err("window position must be finite");
        }
        if !self.corner_radius.is_finite() || self.corner_radius < 0.0 {
            return Err("cornerRadius must be finite and non-negative");
        }
        if self.mode != WindowMode::Headless && self.decorations && self.corner_radius > 0.0 {
            return Err("custom window corners require decorations: false");
        }
        Ok(())
    }
}

/// Process-local address, unique even when a window closes and opens again.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct WindowKey(u64);

pub struct WindowMessage<M> {
    pub from: WindowKey,
    pub payload: M,
}

struct Entry<S, M> {
    state: S,
    inbox: Vec<WindowMessage<M>>,
}

/// Each live window (including offscreen targets) owns its state and FIFO inbox.
/// The application chooses when to wake the recipient and when to exit.
pub struct WindowRegistry<S, M> {
    windows: BTreeMap<WindowKey, Entry<S, M>>,
}

impl<S, M> Default for WindowRegistry<S, M> {
    fn default() -> Self {
        Self {
            windows: BTreeMap::new(),
        }
    }
}

impl<S, M> WindowRegistry<S, M> {
    pub fn open(&mut self, state: S) -> WindowKey {
        static NEXT: AtomicU64 = AtomicU64::new(1);
        let key = WindowKey(NEXT.fetch_add(1, Ordering::Relaxed));
        self.windows.insert(
            key,
            Entry {
                state,
                inbox: Vec::new(),
            },
        );
        key
    }

    pub fn get(&self, key: WindowKey) -> Option<&S> {
        self.windows.get(&key).map(|e| &e.state)
    }

    pub fn get_mut(&mut self, key: WindowKey) -> Option<&mut S> {
        self.windows.get_mut(&key).map(|e| &mut e.state)
    }

    pub fn iter(&self) -> impl Iterator<Item = (WindowKey, &S)> {
        self.windows.iter().map(|(&key, e)| (key, &e.state))
    }

    pub fn is_empty(&self) -> bool {
        self.windows.is_empty()
    }

    pub fn len(&self) -> usize {
        self.windows.len()
    }

    /// Return the payload to the caller if either endpoint has closed.
    pub fn post(&mut self, from: WindowKey, to: WindowKey, payload: M) -> Result<(), M> {
        if self.windows.contains_key(&from) {
            if let Some(recipient) = self.windows.get_mut(&to) {
                recipient.inbox.push(WindowMessage { from, payload });
                return Ok(());
            }
        }
        Err(payload)
    }

    pub fn take_messages(&mut self, key: WindowKey) -> Option<Vec<WindowMessage<M>>> {
        self.windows
            .get_mut(&key)
            .map(|e| std::mem::take(&mut e.inbox))
    }

    pub fn close(&mut self, key: WindowKey) -> Option<S> {
        self.windows.remove(&key).map(|e| e.state)
    }
}
