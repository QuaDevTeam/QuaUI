//! A virtual list written by an application, not shipped by QuaUI. It needs
//! only public primitives, the same ones GPUI's `uniform_list` relies on:
//!
//! - `on_scroll` reports the host's scroll position (GPUI: `ScrollHandle::offset`).
//! - `Surface::scroll_metrics` gives the laid-out viewport (GPUI: `ScrollHandle::bounds`).
//! - A content box sized for every row keeps the scroll range, while only
//!   rows near the viewport are authored, each placed absolutely.
//! - Jumping to an item is arithmetic on its index; for a row that exists,
//!   `Surface::scroll_into_view` computes the offset (GPUI: `scroll_to_item`).
use crate::scenes::*;
use quaui::prelude::*;
use std::ops::Range;

pub struct VirtualList {
    pub count: usize,
    /// The host's offset, from the last scroll intent.
    pub scroll_y: f64,
    /// The viewport height from the last compiled surface.
    pub viewport: f64,
    /// Extra rows above and below the viewport, so fast scrolling does not
    /// show a gap before the next surface arrives.
    pub overscan: usize,
}

impl VirtualList {
    pub fn new(count: usize) -> Self {
        Self {
            count,
            scroll_y: 0.0,
            viewport: 0.0,
            overscan: 3,
        }
    }

    /// The rows that can appear in the viewport, with overscan.
    pub fn range(&self) -> Range<usize> {
        let row = f64::from(ROW);
        let first = (self.scroll_y / row).floor() as usize;
        let last = ((self.scroll_y + self.viewport) / row).ceil() as usize;
        first.saturating_sub(self.overscan).min(self.count)..(last + self.overscan).min(self.count)
    }

    pub fn view(&self) -> Element {
        // The offset is controlled: it always carries the position the app
        // knows. A host moves only when it differs from the previous surface's,
        // so echoing the reported position keeps the user's scroll, and
        // `jump_to` moves it.
        let viewport = scroll()
            .id("list")
            .size(LIST_W, LIST_H)
            .border_box()
            .border(1)
            .border_color(rgb(LINE))
            .rounded(12)
            .bg(rgb(CARD))
            .scroll_y(self.scroll_y)
            .on_scroll("list-scrolled");
        let rows = self
            .range()
            .map(|i| list_row(i).absolute().left(0).top(i as f32 * ROW));
        column()
            .id("app")
            .size(WIDTH, HEIGHT)
            .border_box()
            .p(PAD)
            .gap(GAP)
            .bg(rgb(PAPER))
            .child(
                viewport.child(
                    column()
                        .id("rows")
                        .absolute()
                        .left(0)
                        .top(0)
                        .size(ROW_W, self.count as f32 * ROW)
                        .children(rows),
                ),
            )
    }

    /// Apply an intent from the host. Returns `false` for other intents.
    pub fn update(&mut self, intent: &Intent) -> bool {
        match intent.action.as_deref() {
            Some("list-scrolled") => {
                if let Some((_, y)) = intent.scroll_offset() {
                    self.scroll_y = y;
                }
                true
            }
            _ => false,
        }
    }

    /// Ask the host to show row `index` at the top of the viewport.
    pub fn jump_to(&mut self, index: usize) {
        let max = (self.count as f64 * f64::from(ROW) - self.viewport).max(0.0);
        self.scroll_y = (index as f64 * f64::from(ROW)).min(max);
    }

    /// Compile the view. The first time, the viewport height is unknown, so
    /// read it from the laid-out surface and compile again; later surfaces
    /// reuse it until the viewport resizes.
    pub fn surface(&mut self) -> Surface {
        let surface = self
            .view()
            .compile_in(WIDTH, HEIGHT)
            .expect("virtual list lays out");
        let viewport = surface
            .scroll_metrics("list")
            .expect("list viewport")
            .viewport
            .height;
        if viewport == self.viewport {
            return surface;
        }
        self.viewport = viewport;
        self.view()
            .compile_in(WIDTH, HEIGHT)
            .expect("virtual list lays out")
    }
}
