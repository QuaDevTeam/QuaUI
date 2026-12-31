//! Lists lower to existing scroll, text and box nodes. See `src/jsx/list.ts`.
use super::{scroll, spacer, Element, IntoContent};

/// An unstyled, scrollable list. Give it a height to bound its viewport.
pub fn list() -> Element {
    scroll().kind_named("List").role("list")
}

/// A list item containing text, a number or a custom element.
pub fn list_item(content: impl IntoContent) -> Element {
    content.into_cell().kind_named("ListItem").role("listitem")
}

impl Element {
    /// One-based position among the items, including those outside the viewport.
    pub fn pos_in_set(mut self, position: u32) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .pos_in_set = (position > 0).then_some(position);
        self
    }

    /// Full item count for assistive technology when only some are mounted.
    pub fn set_size(mut self, count: u32) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .set_size = (count > 0).then_some(count);
        self
    }
}

/// Geometry of an equal-height [`virtual_list`]. All lengths are logical pixels.
#[derive(Clone, Copy, Debug)]
pub struct ListWindow {
    count: usize,
    item_height: f64,
    height: f64,
    scroll_y: f64,
    overscan: usize,
}

fn length(value: f64) -> f64 {
    if value.is_finite() {
        value.max(0.)
    } else {
        0.
    }
}

impl ListWindow {
    /// Supply the full item count, height per item, viewport height and current offset.
    pub fn new(
        count: usize,
        item_height: impl Into<f64>,
        height: impl Into<f64>,
        scroll_y: impl Into<f64>,
    ) -> Self {
        let item_height = length(item_height.into());
        let height = length(height.into());
        let count = count.min(u32::MAX as usize);
        let end = if height > 0. {
            (count as f64 * item_height - height).max(0.)
        } else {
            0.
        };
        Self {
            count,
            item_height,
            height,
            scroll_y: length(scroll_y.into()).min(end),
            overscan: 2,
        }
    }

    /// Extra rows on each side of the visible window. Defaults to two.
    pub fn overscan(mut self, rows: usize) -> Self {
        self.overscan = rows;
        self
    }

    /// Zero-based item indices to mount, including any partially visible rows.
    pub fn range(&self) -> std::ops::Range<usize> {
        if self.height == 0. || self.item_height == 0. {
            return 0..0;
        }
        let first = (self.scroll_y / self.item_height).floor() as usize;
        let end = ((self.scroll_y + self.height) / self.item_height).ceil() as usize;
        first.saturating_sub(self.overscan)..end.saturating_add(self.overscan).min(self.count)
    }
}

/// Build only the visible rows and their neighbors. Return a styled [`list_item`],
/// text, a number or a custom element. Give interactive children stable ids and
/// pass the new scroll offset back to [`ListWindow::new`] after each scroll intent.
///
/// ```
/// use quaui::prelude::*;
/// let rows = virtual_list("feed", ListWindow::new(10_000, 24, 120, 240), |i| {
///     list_item(format!("Row {i}")).px(4)
/// }).w(240).on_scroll("scrolled").compile()?;
/// assert_eq!(rows.scroll_metrics("feed").unwrap().content_height, 240_000.);
/// # Ok::<(), LayoutError>(())
/// ```
pub fn virtual_list<T: IntoContent>(
    id: impl Into<String>,
    window: ListWindow,
    mut render_item: impl FnMut(usize) -> T,
) -> Element {
    let id = id.into();
    let mut view = list().id(&id).h(window.height).scroll_y(window.scroll_y);
    let range = window.range();
    if range.is_empty() {
        return view;
    }
    let space = |side: &str, count: usize| {
        spacer()
            .id(format!("{id}:{side}"))
            .h(count as f64 * window.item_height)
    };
    if range.start > 0 {
        view = view.child(space("before", range.start));
    }
    let remaining = window.count - range.end;
    for i in range {
        let mut item = render_item(i).into_list_item();
        if item.node.id.is_empty() {
            item.node.id = format!("{id}:item:{i}");
        }
        view = view.child(
            item.h(window.item_height)
                .border_box()
                .overflow_hidden()
                .pos_in_set(i as u32 + 1)
                .set_size(window.count as u32),
        );
    }
    if remaining > 0 {
        view = view.child(space("after", remaining));
    }
    view
}

#[cfg(test)]
mod tests {
    use crate::author::{
        list_item, span, table, table_cell, table_row, virtual_list, Kind, ListWindow,
    };

    #[test]
    fn virtual_rows_keep_authored_ids_and_accept_bare_numbers() {
        let window = ListWindow::new(5, 20, 20, 40).overscan(0);
        let numbered = virtual_list("feed", window, |i| i)
            .w(100)
            .compile()
            .unwrap();
        let number = numbered.node("feed:item:2").unwrap();
        assert_eq!(number.kind, Kind::Text);
        assert_eq!(number.text.as_deref(), Some("2"));

        let styled = virtual_list("feed", window, |i| {
            list_item(i).id("row").role("option").on_click("open")
        })
        .w(100)
        .compile()
        .unwrap();
        assert!(styled.node("feed:item:2").is_none());
        let row = styled.node("row").unwrap();
        assert_eq!(row.role.as_deref(), Some("option"));
        assert_eq!(row.accessibility.as_ref().unwrap().pos_in_set, Some(3));
        assert_eq!(styled.pointer_target(5., 5., |_| false).unwrap().id, "row");
    }

    #[test]
    fn cells_use_their_final_text_after_joining_spans() {
        let surface = table()
            .w(200)
            .child(
                table_row()
                    .child(table_cell("").span(span("")).id("empty"))
                    .child(table_cell("").span(span("Title")).id("title"))
                    .child(table_cell(1.25).id("value")),
            )
            .compile()
            .unwrap();
        assert_eq!(surface.node("empty").unwrap().kind, Kind::Box);
        assert_eq!(surface.node("title").unwrap().kind, Kind::Text);
        assert_eq!(surface.node("value").unwrap().text.as_deref(), Some("1.25"));
    }
}
