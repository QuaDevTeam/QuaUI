//! A todo list authored entirely with QuaUI's Rust API.
//!
//! The application owns its state and applies each intent the host reports.
//! [`Todos::view`] describes the next frame with ordinary modifiers. The TSX
//! version in `examples/todo/web` resolves to the same surface, which the
//! parity test checks against a shared fixture.
use quaui::prelude::*;
use serde_json::Value;

/// The stage the TSX version and the parity fixture use, in logical pixels.
pub const WIDTH: f32 = 480.0;
pub const HEIGHT: f32 = 640.0;
/// The window never lays out narrower or shorter than this.
pub const MIN_WIDTH: f32 = 240.0;
pub const MIN_HEIGHT: f32 = 256.0;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Todo {
    pub id: u64,
    pub title: String,
    pub done: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Filter {
    #[default]
    All,
    Active,
    Done,
}

impl Filter {
    pub const ALL: [(Filter, &'static str); 3] = [
        (Filter::All, "All"),
        (Filter::Active, "Active"),
        (Filter::Done, "Done"),
    ];

    pub fn key(self) -> &'static str {
        match self {
            Filter::All => "all",
            Filter::Active => "active",
            Filter::Done => "done",
        }
    }

    fn parse(key: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .map(|(filter, _)| filter)
            .find(|filter| filter.key() == key)
    }

    fn admits(self, todo: &Todo) -> bool {
        match self {
            Filter::All => true,
            Filter::Active => !todo.done,
            Filter::Done => todo.done,
        }
    }
}

/// The order tasks are listed in. They are kept in the order they were added.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Sort {
    #[default]
    Oldest,
    Newest,
    Open,
}

impl Sort {
    pub const ALL: [(Sort, &'static str, &'static str); 3] = [
        (Sort::Oldest, "oldest", "Oldest first"),
        (Sort::Newest, "newest", "Newest first"),
        (Sort::Open, "open", "Open first"),
    ];

    fn parse(key: &str) -> Option<Self> {
        let mut all = Self::ALL.into_iter();
        all.find(|(_, name, _)| *name == key).map(|(sort, ..)| sort)
    }

    fn apply(self, todos: &mut [&Todo]) {
        match self {
            Sort::Oldest => {}
            Sort::Newest => todos.reverse(),
            Sort::Open => todos.sort_by_key(|todo| todo.done),
        }
    }
}

/// Application state. Hosts keep focus, caret and scroll positions themselves.
#[derive(Clone, Debug)]
pub struct Todos {
    pub items: Vec<Todo>,
    pub draft: String,
    pub filter: Filter,
    pub sort: Sort,
    next_id: u64,
}

impl Default for Todos {
    fn default() -> Self {
        Self {
            items: Vec::new(),
            draft: String::new(),
            filter: Filter::All,
            sort: Sort::Oldest,
            next_id: 1,
        }
    }
}

/// The longest task title, in Unicode scalar values.
pub const MAX_TITLE: u32 = 120;

impl Todos {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn remaining(&self) -> usize {
        self.items.iter().filter(|todo| !todo.done).count()
    }

    fn all_done(&self) -> bool {
        !self.items.is_empty() && self.items.iter().all(|todo| todo.done)
    }

    /// Apply one intent reported by a host. Returns false for an unknown action.
    pub fn update(&mut self, intent: &Intent) -> bool {
        let id = intent.metadata.get("id").and_then(Value::as_u64);
        match intent.action.as_deref() {
            Some("draft") => self.draft = intent.value().unwrap_or_default().to_owned(),
            // Enter reports the field's text; the Add button uses the current draft.
            Some("add") => {
                let title = intent.value().unwrap_or(&self.draft).trim().to_owned();
                if !title.is_empty() {
                    self.items.push(Todo {
                        id: self.next_id,
                        title,
                        done: false,
                    });
                    self.next_id += 1;
                }
                self.draft.clear();
            }
            Some("toggle") => {
                if let Some(todo) = self.items.iter_mut().find(|todo| Some(todo.id) == id) {
                    // A checkbox reports the state it asks for; other hosts may just flip it.
                    let checked = intent.metadata.get("checked").and_then(Value::as_bool);
                    todo.done = checked.unwrap_or(!todo.done);
                }
            }
            Some("remove") => self.items.retain(|todo| Some(todo.id) != id),
            Some("filter") => {
                let key = intent.metadata.get("filter").and_then(Value::as_str);
                if let Some(filter) = key.and_then(Filter::parse) {
                    self.filter = filter;
                }
            }
            Some("sort") => {
                let key = intent.metadata.get("sort").and_then(Value::as_str);
                if let Some(sort) = key.and_then(Sort::parse) {
                    self.sort = sort;
                }
            }
            Some("toggle-all") => {
                let done = !self.all_done();
                self.items.iter_mut().for_each(|todo| todo.done = done);
            }
            Some("clear-done") => self.items.retain(|todo| !todo.done),
            _ => return false,
        }
        true
    }

    /// Resolve the next frame for a stage of the given logical size.
    pub fn surface(&self, width: f32, height: f32) -> Surface {
        self.view(width, height)
            .compile()
            .expect("the todo layout uses only definite sizes")
    }

    /// Describe the app. Every box has a definite size, so the Rust layout and
    /// the TSX compiler resolve identical geometry.
    pub fn view(&self, width: f32, height: f32) -> Element {
        let (width, height) = (width.max(MIN_WIDTH), height.max(MIN_HEIGHT));
        let padding = if width < 360.0 || height < 480.0 {
            12.0
        } else {
            24.0
        };
        let gap = if height < 480.0 { 8.0 } else { 16.0 };
        let content = width - 2.0 * padding;
        let filter_width = ((content - 16.0) / 3.0).floor().min(84.0);
        let sort_room = content - 3.0 * filter_width - 24.0;
        let add_width = if width < 360.0 { 64.0 } else { 96.0 };
        let field_width = content - add_width - 8.0;
        let clear_width = if width < 360.0 { 128.0 } else { 150.0 };
        let list =
            height - 2.0 * padding - HEADER - ENTRY - FILTERS - FOOTER - PROGRESS - 5.0 * gap;
        let empty_draft = self.draft.trim().is_empty();
        let done = self.items.len() - self.remaining();
        let toggle_all = if self.all_done() {
            "Reopen all"
        } else {
            "Complete all"
        };

        let header = row()
            .id("header")
            .size(content, HEADER)
            .justify_between()
            .items_center()
            .child(
                text("Todos")
                    .id("title")
                    .size(content - 128.0, HEADER)
                    .class(type_face)
                    .text_size(28)
                    .font_bold()
                    .line_height(HEADER)
                    .text_color(rgb(INK)),
            )
            .child(
                button(toggle_all)
                    .id("toggle-all")
                    .w(128)
                    .class(chip)
                    .text_color(rgb(ACCENT))
                    .disabled(self.items.is_empty())
                    .when(self.items.is_empty(), |e| e.opacity(0.45))
                    .on_click("toggle-all"),
            );

        let entry = row()
            .id("entry")
            .size(content, ENTRY)
            .gap(8)
            .child(
                text_field(self.draft.as_str())
                    .id("draft")
                    .size(field_width, ENTRY)
                    .border_box()
                    .px(14)
                    .border(1)
                    .border_color(rgb(LINE))
                    .rounded(10)
                    .bg(rgb(CARD))
                    .class(type_face)
                    .text_base()
                    .text_color(rgb(INK))
                    .focus(|s| s.border_color(rgb(ACCENT)))
                    .placeholder(if field_width < 214.0 {
                        "New task"
                    } else {
                        "What needs to be done?"
                    })
                    .max_length(MAX_TITLE)
                    .on_change("draft")
                    .on_submit("add"),
            )
            .child(
                button("Add")
                    .id("add")
                    .size(add_width, ENTRY)
                    .rounded(10)
                    .bg(rgb(ACCENT))
                    .text_color(white())
                    .class(type_face)
                    .text_base()
                    .font_semibold()
                    .text_center()
                    .hover(|s| s.bg(rgb(ACCENT_HOVER)))
                    .active(|s| s.bg(rgb(ACCENT_ACTIVE)))
                    .focus_visible(|s| s.bg(rgb(ACCENT_FOCUS)))
                    .class(eased)
                    .disabled(empty_draft)
                    .when(empty_draft, |e| e.opacity(0.45))
                    .on_click("add"),
            );

        let filters = row()
            .id("filters")
            .size(content, FILTERS)
            .gap(8)
            .children(Filter::ALL.map(|(filter, label)| {
                let selected = filter == self.filter;
                button(label)
                    .id(format!("filter-{}", filter.key()))
                    .w(filter_width)
                    .class(chip)
                    .when(selected, |e| {
                        e.bg(rgb(INK))
                            .text_color(white())
                            .hover(|s| s.bg(rgb(INK)))
                            .focus_visible(|s| s.bg(rgb(ACCENT_FOCUS)))
                    })
                    .when(!selected, |e| e.text_color(rgb(MUTED)))
                    .pressed(selected)
                    .on_click(action("filter").param("filter", filter.key()))
            }))
            // Narrow stages have no room for the order.
            .when(sort_room >= SORT, |e| {
                e.child(sort_by(self.sort, sort_room - SORT))
            });

        let mut visible: Vec<_> = self
            .items
            .iter()
            .filter(|todo| self.filter.admits(todo))
            .collect();
        self.sort.apply(&mut visible);
        let inner = content - 2.0;
        let body = if visible.is_empty() {
            // Say how to get back when the filter is what hides the tasks.
            let filtered = self.filter != Filter::All && !self.items.is_empty();
            let message = match (self.filter, self.items.is_empty()) {
                (Filter::Done, _) => "No completed tasks yet.",
                (Filter::Active, false) => "All caught up.",
                _ if content < 264.0 => "Nothing to do yet.",
                _ => "Nothing to do yet. Add a task above.",
            };
            text(message)
                .when(filtered, |e| {
                    e.span(" ").span(
                        span("Show all")
                            .id("show-all")
                            .on_click(action("filter").param("filter", "all"))
                            .font_semibold()
                            .underline()
                            .text_color(rgb(ACCENT))
                            .hover(|s| s.text_color(rgb(ACCENT_HOVER))),
                    )
                })
                .id("empty")
                .absolute()
                .left(0)
                .top(0)
                .size(inner, list - 2.0)
                .class(type_face)
                .text_size(15)
                .line_height(list - 2.0)
                .text_center()
                .text_color(rgb(FAINT))
        } else {
            let rows = visible.len() as f32;
            column()
                .id("items")
                .absolute()
                .left(ITEM_INSET)
                .top(ITEM_INSET)
                .size(
                    inner - 2.0 * ITEM_INSET,
                    rows * ROW + (rows - 1.0) * ROW_GAP + ITEM_INSET,
                )
                .gap(ROW_GAP)
                .children(
                    visible
                        .iter()
                        .map(|todo| item(todo, inner - 2.0 * ITEM_INSET)),
                )
        };
        let total = self.items.len();
        let completion = progress(done as f64, total.max(1) as f64)
            .id("progress")
            .size(content, PROGRESS)
            .rounded(3)
            .bg(rgb(CHIP))
            .text_color(rgb(ACCENT))
            .label(format!("{done} of {total} done"));

        let items = scroll()
            .id("list")
            .size(content, list)
            .border_box()
            .border(1)
            .border_color(rgb(LINE))
            .rounded(14)
            .bg(rgb(CARD))
            .child(body);

        let remaining = self.remaining();
        let footer = row()
            .id("footer")
            .size(content, FOOTER)
            .justify_between()
            .items_center()
            .child(
                text("")
                .span(span(remaining.to_string()).font_bold().text_color(rgb(INK)))
                .span(if remaining == 1 { " item left" } else { " items left" })
                .id("remaining")
                .size(content - clear_width, FOOTER)
                .class(type_face)
                .text_sm()
                .line_height(FOOTER)
                .text_color(rgb(MUTED)),
            )
            .child(
                button("Clear completed")
                    .id("clear-done")
                    .w(clear_width)
                    .class(chip)
                    .text_color(rgb(ACCENT))
                    .disabled(done == 0)
                    .when(done == 0, |e| e.opacity(0.45))
                    .on_click("clear-done"),
            );

        column()
            .id("todo-app")
            .size(width, height)
            .border_box()
            .p(padding)
            .gap(gap)
            .bg(rgb(PAPER))
            .children([header, entry, filters, completion, items, footer])
    }
}

/// The order as a drop-down. A host that draws it opens its own list; browsers
/// use a `<select>` styled after the value.
fn sort_by(sort: Sort, space: f32) -> Element {
    let selected = Sort::ALL.iter().position(|(order, ..)| *order == sort);
    let selected = selected.unwrap_or_default();
    select(
        selected,
        Sort::ALL.map(|(_, key, label)| (label, action("sort").param("sort", key))),
    )
    .id("sort")
    .part("value", "sort-value")
    .part("chevron", "sort-chevron")
    .label("Order")
    .ml(space)
    .size(SORT, FILTERS)
    .rounded(18)
    .bg(rgb(CHIP))
    .hover(|s| s.bg(rgb(CHIP_HOVER)))
    .focus_visible(|s| s.bg(rgb(CHIP_HOVER)))
    .class(eased)
    .child(
        text(Sort::ALL[selected].2)
            .id("sort-value")
            .absolute()
            .left(16)
            .top(0)
            .size(SORT - 40.0, FILTERS)
            .class(type_face)
            .text_sm()
            .font_semibold()
            .line_height(FILTERS)
            .text_color(rgb(MUTED)),
    )
    .child(
        text("▾")
            .id("sort-chevron")
            .absolute()
            .left(SORT - 26.0)
            .top(0)
            .size(14, FILTERS)
            .class(type_face)
            .text_sm()
            .line_height(FILTERS)
            .text_center()
            .text_color(rgb(MUTED)),
    )
}

fn item(todo: &Todo, width: f32) -> Element {
    // A round checkbox: the padding sizes the check, painted in the text color.
    let toggle = format!("toggle-{}", todo.id);
    let check = checkbox(todo.done)
        .id(toggle.as_str())
        .size(28, 28)
        .border_box()
        .p(6)
        .border(2)
        .border_color(rgb(CHECK))
        .rounded(14)
        .bg(rgb(CARD))
        .text_color(white())
        .checked(|s| s.bg(rgb(ACCENT)).border_color(rgb(ACCENT)))
        .hover(|s| s.border_color(rgb(ACCENT)))
        .focus_visible(|s| s.border_color(rgb(ACCENT_FOCUS)))
        .class(eased)
        .on_change(action("toggle").param("id", todo.id));

    // Clicking the title toggles the task, and names the checkbox for assistive technology.
    let title = label(todo.title.as_str())
        .id(format!("title-{}", todo.id))
        .for_id(toggle)
        .size(width - 24.0 - 28.0 - 28.0 - 24.0, ROW)
        .class(type_face)
        .text_base()
        .line_height(ROW)
        .truncate()
        .text_color(rgb(if todo.done { DONE } else { INK }))
        .when(todo.done, |e| e.line_through());

    let remove = button("✕")
        .id(format!("remove-{}", todo.id))
        .size(28, 28)
        .rounded(8)
        .class(type_face)
        .text_sm()
        .text_center()
        .text_color(rgb(FAINT))
        .hover(|s| s.bg(rgb(DANGER)).text_color(rgb(ACCENT)))
        .focus_visible(|s| s.bg(rgb(DANGER)).text_color(rgb(ACCENT)))
        .class(eased)
        .label(format!("Delete {}", todo.title))
        .on_click(action("remove").param("id", todo.id));

    row()
        .key(todo.id)
        .size(width, ROW)
        .border_box()
        .px(12)
        .gap(12)
        .items_center()
        .rounded(10)
        .bg(rgb(ROW_BG))
        .children([check, title, remove])
}

/// The font stack every text element uses. Surface paint is not inherited.
fn type_face(e: Element) -> Element {
    e.font_family(["Avenir Next", "Segoe UI", "Helvetica Neue", "Arial"])
}

/// A pill-shaped secondary button.
fn chip(e: Element) -> Element {
    e.h(36)
        .rounded(18)
        .bg(rgb(CHIP))
        .class(type_face)
        .text_sm()
        .font_semibold()
        .text_center()
        .hover(|s| s.bg(rgb(CHIP_HOVER)))
        .focus_visible(|s| s.bg(rgb(CHIP_HOVER)))
        .class(eased)
}

/// Fade between interaction states and between checked and unchecked.
fn eased(e: Element) -> Element {
    e.transition(TransitionProperty::BackgroundColor, 120, Easing::EaseOut)
        .transition(TransitionProperty::BorderColor, 120, Easing::EaseOut)
}

const HEADER: f32 = 40.0;
const ENTRY: f32 = 44.0;
const FILTERS: f32 = 36.0;
const FOOTER: f32 = 36.0;
const PROGRESS: f32 = 6.0;
const ROW: f32 = 52.0;
const ROW_GAP: f32 = 6.0;
const ITEM_INSET: f32 = 8.0;
const SORT: f32 = 136.0;

pub const PAPER: u32 = 0xf6f1ec;
const CARD: u32 = 0xffffff;
const ROW_BG: u32 = 0xfaf6f8;
const INK: u32 = 0x3b2a33;
const MUTED: u32 = 0x8a7480;
const FAINT: u32 = 0xb3a1aa;
const DONE: u32 = 0xa8979f;
const LINE: u32 = 0xeadfe4;
const CHECK: u32 = 0xcdbcc4;
const CHIP: u32 = 0xefe6ea;
const CHIP_HOVER: u32 = 0xe6d9df;
const DANGER: u32 = 0xf6e8ee;
const ACCENT: u32 = 0xa34161;
const ACCENT_HOVER: u32 = 0x85344f;
const ACCENT_ACTIVE: u32 = 0x69223a;
const ACCENT_FOCUS: u32 = 0x573361;
