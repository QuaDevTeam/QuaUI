//! Tables. A table is one grid whose items are its cells, so a column is as
//! wide as its widest cell. Taffy has no `subgrid`: each row is laid out as an
//! empty item behind its cells, which then move into it. Mirrors
//! `src/compiler/projection/table.ts`.
use super::{text, Element, InsertedNode, Kind, Placement};
use crate::UiSurfaceSortProjection;
use taffy::prelude::*;
use taffy::style::{GridTemplateComponent, RepetitionCount};
use taffy::style_helpers::span;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum TablePart {
    Table,
    Row { header: bool },
    Cell,
}

fn part(kind: Kind, name: &'static str, part: TablePart) -> Element {
    let mut element = Element::new(kind).kind_named(name);
    element.placement_mut().table = Some(part);
    element
}

/// A grid of [`table_row`]s, as TSX `<Table>`. Set its columns with
/// [`grid_template_cols`](Element::grid_template_cols). Without enough of them
/// the longest row adds `auto` ones. Children other than rows are dropped.
///
/// ```
/// use quaui::prelude::*;
///
/// let files = table()
///     .grid_template_cols([fr(1), px(90.0).into()])
///     .child(table_row().header().sticky().top(0).child(table_cell("Name")).child(table_cell("Size")))
///     .child(table_row().on_click("open").child(table_cell("a.txt")).child(table_cell("2 KB")));
/// # assert_eq!(files.w(300).compile()?.root.unwrap().children[1].children[1].bounds.x, 210.0);
/// # Ok::<(), LayoutError>(())
/// ```
pub fn table() -> Element {
    part(Kind::Grid, "Table", TablePart::Table).role("table")
}

/// A row of [`table_cell`]s, as TSX `<TableRow>`. It covers its row of the
/// table, so of its size only a height counts, as a minimum. It is dropped
/// outside a [`table`], and so are children other than cells.
pub fn table_row() -> Element {
    part(Kind::Row, "TableRow", TablePart::Row { header: false }).role("row")
}

/// A cell of a [`table_row`], as TSX `<TableCell>`: text, to which
/// [`span`](Element::span) can add, or an element as in a `div()`. It covers
/// more columns with [`col_span`](Element::col_span).
pub fn table_cell(content: impl IntoCell) -> Element {
    let mut cell = content.into_cell().kind_named("TableCell");
    cell.placement_mut().table = Some(TablePart::Cell);
    cell
}

/// What [`table_cell`] accepts.
pub trait IntoCell {
    fn into_cell(self) -> Element;
}

impl IntoCell for Element {
    fn into_cell(self) -> Element {
        Element::new(Kind::Box).child(self)
    }
}

macro_rules! text_cells {
    ($($ty:ty),+) => {$(
        impl IntoCell for $ty {
            fn into_cell(self) -> Element {
                text(self)
            }
        }
    )+};
}
text_cells!(&str, &String, String);

impl Element {
    /// The cells of this [`table_row`] are column headers.
    pub fn header(mut self) -> Self {
        if let Some(TablePart::Row { header }) = &mut self.placement_mut().table {
            *header = true;
        }
        self
    }

    /// How the rows are sorted by this column header, as `aria-sort`.
    pub fn sort(mut self, sort: UiSurfaceSortProjection) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .sort = Some(sort);
        self
    }

    /// The number of rows of a table that shows only some of them, header rows
    /// included, as `aria-rowcount`.
    pub fn row_count(mut self, count: u32) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .row_count = Some(count);
        self
    }

    /// The place of a row among all rows of such a table, from 1, as `aria-rowindex`.
    pub fn row_index(mut self, index: u32) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .row_index = (index > 0).then_some(index);
        self
    }

    pub(super) fn table_part(&self) -> Option<TablePart> {
        self.placement.as_ref()?.table
    }

    /// The columns this cell covers.
    fn columns(&self) -> u16 {
        match self.layout.grid_column.end {
            GridPlacement::Span(count) => count.max(1),
            _ => 1,
        }
    }

    fn place(&mut self, row: i16, column: i16, columns: u16) {
        self.layout.grid_row = Line {
            start: line(row),
            end: span(1),
        };
        self.layout.grid_column = Line {
            start: line(column),
            end: span(columns),
        };
    }
}

/// A row always covers its grid row, so of its own box only a minimum height counts.
fn row_layout(row: &Element) -> Style {
    let own = &row.layout;
    let height = [own.size.height, own.min_size.height]
        .into_iter()
        .filter_map(Dimension::into_option)
        .reduce(f32::max);
    let mut layout = Style {
        display: own.display,
        box_sizing: own.box_sizing,
        padding: own.padding,
        border: own.border,
        align_self: Some(AlignSelf::Stretch),
        justify_self: Some(JustifySelf::Stretch),
        ..Style::default()
    };
    if own.position == Position::Relative {
        layout.inset = own.inset;
    }
    if let Some(height) = height {
        layout.min_size.height = length(height);
    }
    layout
}

/// Insert the rows of a table and their cells as items of its grid. Returns
/// the items and the rows, which own their cells.
pub(super) fn insert_rows(
    grid: &mut Style,
    rows: Vec<Element>,
    mut insert: impl FnMut(Element) -> Result<InsertedNode, taffy::TaffyError>,
) -> Result<(Vec<NodeId>, Vec<InsertedNode>), taffy::TaffyError> {
    let rows: Vec<_> = rows
        .into_iter()
        .filter(|row| matches!(row.table_part(), Some(TablePart::Row { .. })))
        .map(|mut row| {
            row.children
                .retain(|cell| cell.table_part() == Some(TablePart::Cell));
            row
        })
        .collect();
    let authored: usize = grid
        .grid_template_columns
        .iter()
        .map(|track| match track {
            GridTemplateComponent::Single(_) => 1,
            GridTemplateComponent::Repeat(repeat) => match repeat.count {
                RepetitionCount::Count(count) => usize::from(count) * repeat.tracks.len(),
                _ => repeat.tracks.len(),
            },
        })
        .sum();
    let longest = rows
        .iter()
        .map(|row| {
            row.children
                .iter()
                .map(|cell| usize::from(cell.columns()))
                .sum()
        })
        .max()
        .unwrap_or(0);
    let columns = authored.max(longest).max(1);
    grid.grid_template_columns
        .extend((authored..columns).map(|_| auto()));
    grid.grid_template_rows.clear();
    if grid.display != Display::None {
        grid.display = Display::Grid;
    }

    let (mut items, mut inserted) = (Vec::new(), Vec::with_capacity(rows.len()));
    let mut row_line = 1;
    for mut row in rows {
        let hidden = row.layout.display == Display::None;
        let header = row.table_part() == Some(TablePart::Row { header: true });
        let mut cells = Vec::with_capacity(row.children.len());
        let mut column = 1;
        for mut cell in std::mem::take(&mut row.children) {
            let columns = cell.columns();
            cell.place(row_line, column, columns);
            column += columns as i16;
            if hidden {
                cell.layout.display = Display::None;
            }
            if columns > 1 {
                cell.node
                    .accessibility
                    .get_or_insert_with(Default::default)
                    .col_span = Some(columns);
            }
            if cell.node.kind == Kind::Text
                && cell.node.text.as_deref().is_none_or(str::is_empty)
                && cell.spans.is_empty()
            {
                cell.node.kind = Kind::Box;
            }
            cell.node
                .role
                .get_or_insert_with(|| if header { "columnheader" } else { "cell" }.into());
            cells.push(insert(cell)?);
        }
        row.layout = row_layout(&row);
        if let Some(placement) = row.placement.as_deref_mut() {
            placement.fixed = false;
        }
        row.place(row_line, 1, columns as u16);
        let mut row = insert(row)?;
        items.push(row.id);
        items.extend(cells.iter().map(|cell| cell.id));
        row.children = cells;
        inserted.push(row);
        if !hidden {
            row_line += 1;
        }
    }
    Ok((items, inserted))
}

impl Placement {
    pub(super) fn is_table_row(&self) -> bool {
        matches!(self.table, Some(TablePart::Row { .. }))
    }
}
