//! Modal layers built out of ordinary elements, as in src/jsx/overlays.ts.
use super::{backdrop, panel, stack, Element, IntoElement, Rect, Styled};
use crate::UiIntentProjection;

/// The stage edge a drawer occupies.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DrawerSide {
    Left,
    Right,
    Top,
    Bottom,
}

/// A modal stack with a backdrop and a panel. Mount after the page, outside
/// scroll viewports. The application removes it on the dismissal intent.
#[must_use]
pub struct Overlay {
    layer: Element,
    backdrop: Element,
    panel: Element,
    dismiss: UiIntentProjection,
    container: Option<Box<Element>>,
    header: Option<Box<Element>>,
    close_button: Option<Box<Element>>,
    footer: Option<Box<Element>>,
}

impl IntoElement for Overlay {
    fn into_element(mut self) -> Element {
        // Resolve slots here so builder call order never changes the tab order.
        let children = &mut self.panel.children;
        if let Some(mut close) = self.close_button {
            if close.node.intent.is_none() {
                close.node.intent = Some(self.dismiss);
            }
            children.insert(0, *close);
        }
        if let Some(header) = self.header {
            children.insert(0, *header);
        }
        if let Some(footer) = self.footer {
            children.push(*footer);
        }
        if let Some(mut container) = self.container {
            container.children.append(children);
            children.push(*container);
        }
        self.layer.child(self.backdrop).child(self.panel)
    }
}

impl Overlay {
    /// Use a custom layout inside the hit-tested panel. The slots follow
    /// the container's own children in header, close button, body, footer order.
    pub fn container(mut self, container: Element) -> Self {
        self.container = Some(Box::new(container));
        self
    }

    /// Place a header before the close button and body.
    pub fn header(mut self, header: impl IntoElement) -> Self {
        self.header = Some(Box::new(header.into_element()));
        self
    }

    /// Supply a button or icon. Its own click intent takes precedence over dismiss.
    pub fn close_button(mut self, button: impl IntoElement) -> Self {
        self.close_button = Some(Box::new(button.into_element()));
        self
    }

    /// Place a footer after the body.
    pub fn footer(mut self, footer: impl IntoElement) -> Self {
        self.footer = Some(Box::new(footer.into_element()));
        self
    }

    /// Add content inside the panel.
    pub fn child(mut self, child: impl IntoElement) -> Self {
        self.panel = self.panel.child(child);
        self
    }

    /// Append body elements in iteration order, between the close button and footer.
    pub fn children<I>(mut self, children: I) -> Self
    where
        I: IntoIterator,
        I::Item: IntoElement,
    {
        self.panel = self.panel.children(children);
        self
    }

    /// Customize the modal stack, including its lifecycle and input bindings.
    pub fn layer(mut self, apply: impl FnOnce(Element) -> Element) -> Self {
        self.layer = apply(self.layer);
        self
    }

    /// Style the panel, or add multiple children to it.
    pub fn panel(mut self, apply: impl FnOnce(Element) -> Element) -> Self {
        self.panel = apply(self.panel);
        self
    }

    /// Customize the scrim. Its click intent also handles default Escape,
    /// independently of the close button's intent.
    pub fn backdrop(mut self, apply: impl FnOnce(Element) -> Element) -> Self {
        self.backdrop = apply(self.backdrop);
        self
    }

    /// The accessible name of the dialog.
    pub fn label(mut self, name: impl Into<String>) -> Self {
        self.layer = self.layer.label(name);
        self
    }
}

fn length(n: impl Into<f64>) -> f64 {
    let n = n.into();
    if n.is_finite() {
        n.max(0.)
    } else {
        0.
    }
}

fn overlay(
    id: impl Into<String>,
    stage: (impl Into<f64>, impl Into<f64>),
    dismiss: impl Into<UiIntentProjection>,
    place: impl FnOnce(f64, f64) -> (f64, f64, f64, f64),
) -> Overlay {
    let id = id.into();
    let dismiss = dismiss.into();
    let (w, h) = (length(stage.0), length(stage.1));
    let (x, y, width, height) = place(w, h);
    Overlay {
        backdrop: backdrop()
            .id(format!("{id}-backdrop"))
            .at(0, 0)
            .size(w, h)
            .cursor_default()
            .on_click(dismiss.clone()),
        dismiss,
        panel: panel()
            .id(format!("{id}-panel"))
            .at(x, y)
            .size(width, height)
            .border_box()
            .overflow_hidden()
            .z_index(0),
        container: None,
        header: None,
        close_button: None,
        footer: None,
        layer: stack()
            .id(id)
            .at(0, 0)
            .size(w, h)
            .z_index(1)
            .role("dialog")
            .modal(true),
    }
}

/// Center a modal dialog, limiting its border box to the stage.
///
/// ```
/// use quaui::prelude::*;
/// let view = stack().size(600, 400).child(
///     dialog("settings", (600, 400), (320, 180), "close")
///         .label("Settings")
///         .panel(|p| p.p(16))
///         .close_button(button("Close").auto_focus(true)),
/// );
/// assert_eq!(view.compile()?.rect("settings-panel").unwrap().x, 140.0);
/// # Ok::<(), LayoutError>(())
/// ```
pub fn dialog(
    id: impl Into<String>,
    stage: (impl Into<f64>, impl Into<f64>),
    size: (impl Into<f64>, impl Into<f64>),
    dismiss: impl Into<UiIntentProjection>,
) -> Overlay {
    overlay(id, stage, dismiss, |w, h| {
        let (width, height) = (length(size.0).min(w), length(size.1).min(h));
        ((w - width) / 2., (h - height) / 2., width, height)
    })
}

/// Pin a modal drawer to a stage edge. Size is its width or, at the top or bottom, height.
pub fn drawer(
    id: impl Into<String>,
    stage: (impl Into<f64>, impl Into<f64>),
    side: DrawerSide,
    size: impl Into<f64>,
    dismiss: impl Into<UiIntentProjection>,
) -> Overlay {
    overlay(id, stage, dismiss, |w, h| {
        let size = length(size);
        match side {
            DrawerSide::Left => (0., 0., size.min(w), h),
            DrawerSide::Right => (w - size.min(w), 0., size.min(w), h),
            DrawerSide::Top => (0., 0., w, size.min(h)),
            DrawerSide::Bottom => (0., h - size.min(h), w, size.min(h)),
        }
    })
}

/// Open below an anchor from [`Surface::client_rect`](crate::Surface::client_rect),
/// flipping above if there is more room, then clamping to the stage. A zero-size
/// anchor opens a context menu at a point.
pub fn popup(
    id: impl Into<String>,
    stage: (impl Into<f64>, impl Into<f64>),
    anchor: Rect,
    size: (impl Into<f64>, impl Into<f64>),
    dismiss: impl Into<UiIntentProjection>,
) -> Overlay {
    overlay(id, stage, dismiss, |w, h| {
        let (width, height) = (length(size.0).min(w), length(size.1).min(h));
        let x = length(anchor.x).min(w - width);
        let top = if anchor.y.is_finite() { anchor.y } else { 0. };
        let below = top + length(anchor.height);
        let y = if below + height <= h || h - below >= top {
            below
        } else {
            top - height
        };
        (x, y.clamp(0., h - height), width, height)
    })
}
