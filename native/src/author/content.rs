//! Content slots share a caption or a custom child. See `contentNode` in TSX.
use super::{text, Element, Kind};

/// Content accepted by buttons, labels, file pickers, list items and table cells.
/// Numbers use their display text. Pass a formatted string for custom formatting.
pub trait IntoContent {
    /// Return a text element for an inline caption or a box with custom children.
    fn into_cell(self) -> Element;

    /// Use an authored list item directly, or wrap this content in one.
    fn into_list_item(self) -> Element
    where
        Self: Sized,
    {
        super::list_item(self)
    }
}

impl IntoContent for Element {
    fn into_cell(self) -> Element {
        if self.kind_name() == "Span" {
            text("").span(self)
        } else {
            Element::new(Kind::Box).child(self)
        }
    }

    fn into_list_item(self) -> Element {
        if self.kind_name() == "ListItem" {
            self
        } else {
            super::list_item(self)
        }
    }
}

impl IntoContent for String {
    fn into_cell(self) -> Element {
        text(self)
    }
}

macro_rules! text_cells {
    ($($ty:ty),+) => {$(
        impl IntoContent for $ty {
            fn into_cell(self) -> Element {
                text(self.to_string())
            }
        }
    )+};
}
text_cells!(
    &str,
    &String,
    Box<str>,
    std::borrow::Cow<'_, str>,
    char,
    i8,
    i16,
    i32,
    i64,
    i128,
    isize,
    u8,
    u16,
    u32,
    u64,
    u128,
    usize,
    f32,
    f64
);

/// Captions use the control itself for text layout. Element children remain
/// inside the original box, preserving their identity and custom layout.
pub(super) fn caption(kind: Kind, content: impl IntoContent) -> Element {
    let mut element = content.into_cell();
    element.node.kind = kind;
    element
}
