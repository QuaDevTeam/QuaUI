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

/// The order tasks are listed in. They are kept in the order the user gave them.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Sort {
    #[default]
    Manual,
    Newest,
    Open,
}

impl Sort {
    pub const ALL: [(Sort, &'static str, &'static str); 3] = [
        (Sort::Manual, "manual", "My order"),
        (Sort::Newest, "newest", "Newest first"),
        (Sort::Open, "open", "Open first"),
    ];

    fn parse(key: &str) -> Option<Self> {
        let mut all = Self::ALL.into_iter();
        all.find(|(_, name, _)| *name == key).map(|(sort, ..)| sort)
    }

    fn apply(self, todos: &mut [&Todo]) {
        match self {
            Sort::Manual => {}
            Sort::Newest => todos.sort_by_key(|todo| std::cmp::Reverse(todo.id)),
            Sort::Open => todos.sort_by_key(|todo| todo.done),
        }
    }
}

/// The task whose context menu is open, and where on the stage it opened.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Menu {
    pub id: u64,
    pub x: f64,
    pub y: f64,
}

/// The task being dragged, and the one it would take the place of.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Lifted {
    pub id: u64,
    pub over: Option<u64>,
}

/// Application state. Hosts keep focus, caret and scroll positions themselves.
#[derive(Clone, Debug)]
pub struct Todos {
    pub items: Vec<Todo>,
    pub draft: String,
    pub filter: Filter,
    pub sort: Sort,
    pub menu: Option<Menu>,
    pub drag: Option<Lifted>,
    next_id: u64,
}

impl Default for Todos {
    fn default() -> Self {
        Self {
            items: Vec::new(),
            draft: String::new(),
            filter: Filter::All,
            sort: Sort::Manual,
            menu: None,
            drag: None,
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

    /// The tasks to list, filtered and in order.
    fn listed(&self) -> Vec<&Todo> {
        let mut visible: Vec<_> = self
            .items
            .iter()
            .filter(|todo| self.filter.admits(todo))
            .collect();
        self.sort.apply(&mut visible);
        visible
    }

    /// Put a task where another one is, which moves the ones between them.
    fn place(&mut self, id: u64, target: Option<u64>) {
        let at = |id| self.items.iter().position(|todo| todo.id == id);
        if let (Some(from), Some(to)) = (at(id), target.and_then(at)) {
            let todo = self.items.remove(from);
            self.items.insert(to, todo);
        }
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
                self.menu = None;
                if let Some(todo) = self.items.iter_mut().find(|todo| Some(todo.id) == id) {
                    // A checkbox reports the state it asks for; other hosts may just flip it.
                    let checked = intent.metadata.get("checked").and_then(Value::as_bool);
                    todo.done = checked.unwrap_or(!todo.done);
                }
            }
            Some("remove") => {
                self.menu = None;
                self.items.retain(|todo| Some(todo.id) != id);
            }
            Some("menu") => {
                self.menu = id
                    .zip(intent.stage_point())
                    .map(|(id, (x, y))| Menu { id, x, y });
            }
            Some("close-menu") => self.menu = None,
            Some("menu-key") => {
                if intent.key() == Some("Escape") {
                    self.menu = None;
                }
            }
            // Up or down past the next task that is listed.
            Some("shift") => {
                self.menu = None;
                let by = intent.metadata.get("by").and_then(Value::as_i64);
                let visible = self.listed();
                let at = visible.iter().position(|todo| Some(todo.id) == id);
                let neighbor = at
                    .zip(by)
                    .and_then(|(at, by)| at.checked_add_signed(by as isize))
                    .and_then(|index| visible.get(index))
                    .map(|todo| todo.id);
                if let Some(id) = id {
                    self.place(id, neighbor);
                }
            }
            Some("lift") => self.drag = id.map(|id| Lifted { id, over: None }),
            Some("over") => {
                if let Some(drag) = &mut self.drag {
                    drag.over = id;
                }
            }
            Some("out") => {
                if let Some(drag) = &mut self.drag {
                    drag.over = None;
                }
            }
            Some("drop") => {
                if let Some(dragged) = intent.drag_data().and_then(|data| data.parse().ok()) {
                    self.place(dragged, id);
                }
            }
            Some("put-down") => self.drag = None,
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
        // Keep one full task and both list insets visible at minimum height.
        let short = height < 296.0;
        let padding_y = if short { 8.0 } else { padding };
        let gap = if short {
            4.0
        } else if height < 480.0 {
            8.0
        } else {
            16.0
        };
        let header_height = if short { 36.0 } else { HEADER };
        let entry_height = if short { 36.0 } else { ENTRY };
        let content = width - 2.0 * padding;
        let filter_width = ((content - 16.0) / 3.0).floor().min(84.0);
        let sort_room = content - 3.0 * filter_width - 24.0;
        let add_width = if width < 360.0 { 64.0 } else { 96.0 };
        let field_width = content - add_width - 8.0;
        let clear_width = if width < 360.0 { 128.0 } else { 150.0 };
        let list = height
            - 2.0 * padding_y
            - header_height
            - entry_height
            - FILTERS
            - FOOTER
            - PROGRESS
            - 5.0 * gap;
        let empty_draft = self.draft.trim().is_empty();
        let done = self.items.len() - self.remaining();
        let toggle_all = if self.all_done() {
            "Reopen all"
        } else {
            "Complete all"
        };

        let header = row()
            .id("header")
            .size(content, header_height)
            .justify_between()
            .items_center()
            .child(
                text("Todos")
                    .id("title")
                    .size(content - 128.0, header_height)
                    .class(type_face)
                    .text_size(if content < 240.0 { 24 } else { 28 })
                    .font_bold()
                    .line_height(header_height)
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
            .size(content, entry_height)
            .gap(8)
            .child(
                text_field(self.draft.as_str())
                    .id("draft")
                    .size(field_width, entry_height)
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
                    .size(add_width, entry_height)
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

        let visible = self.listed();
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
                .text_size(if filtered && content < 264.0 { 12 } else { 15 })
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
                        .map(|todo| self.item(todo, inner - 2.0 * ITEM_INSET)),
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
                    .span(if remaining == 1 {
                        " item left"
                    } else {
                        " items left"
                    })
                    .id("remaining")
                    .size(content - clear_width, FOOTER)
                    .class(type_face)
                    .text_size(if width < 360.0 { 12 } else { 14 })
                    .line_height(FOOTER)
                    .text_color(rgb(MUTED)),
            )
            .child(
                button("Clear completed")
                    .id("clear-done")
                    .w(clear_width)
                    .class(chip)
                    .when(width < 360.0, |e| e.text_xs())
                    .text_color(rgb(ACCENT))
                    .disabled(done == 0)
                    .when(done == 0, |e| e.opacity(0.45))
                    .on_click("clear-done"),
            );

        column()
            .id("todo-app")
            .size(width, height)
            .border_box()
            .px(padding)
            .py(padding_y)
            .gap(gap)
            .bg(rgb(PAPER))
            .children([header, entry, filters, completion, items, footer])
            .children(self.task_menu(width, height))
    }

    /// What can be done with a task, where the pointer asked for it. It also
    /// reorders tasks from the keyboard.
    fn task_menu(&self, width: f32, height: f32) -> Option<Element> {
        let menu = self.menu?;
        let visible = self.listed();
        let index = visible.iter().position(|todo| todo.id == menu.id)?;
        let todo = visible[index];
        let fixed = self.sort != Sort::Manual;
        let toggle = if todo.done { "Reopen" } else { "Complete" };
        let act = |name: &str| action(name).param("id", todo.id);
        let entries = [
            ("menu-toggle", toggle, act("toggle").param("checked", !todo.done), false),
            ("menu-up", "Move up", act("shift").param("by", -1), fixed || index == 0),
            ("menu-down", "Move down", act("shift").param("by", 1), fixed || index == visible.len() - 1),
            ("menu-remove", "Delete", act("remove"), false),
        ];
        // Keep it on the stage when it opens near an edge.
        let tall = entries.len() as f32 * MENU_ROW + 2.0 * MENU_PADDING;
        let x = menu.x.min(f64::from(width - MENU - 8.0)).max(0.0);
        let y = menu.y.min(f64::from(height - tall - 8.0)).max(0.0);
        let items = entries.into_iter().enumerate();
        let items = items.map(|(index, (id, name, intent, disabled))| {
            button(name)
                .id(id)
                .role("menuitem")
                .size(MENU, MENU_ROW)
                .border_box()
                .px(14)
                .class(type_face)
                .text_sm()
                .text_left()
                .text_color(rgb(INK))
                .hover(|s| s.bg(rgb(CHIP)))
                .focus_visible(|s| s.bg(rgb(CHIP_HOVER)))
                .disabled(disabled)
                .when(disabled, |e| e.opacity(0.45))
                .auto_focus(index == 0)
                .on_click(intent)
        });
        let list = column()
            .id("menu")
            .role("menu")
            .label(todo.title.as_str())
            .at(x, y)
            .size(MENU, tall)
            .border_box()
            .py(MENU_PADDING)
            .rounded(10)
            .bg(rgb(CARD))
            .shadow(0, 6, 20, rgb(INK).alpha(0.25))
            .children(items);
        Some(
            stack()
                .id("menu-layer")
                .modal(true)
                .on_key_down("menu-key")
                .at(0, 0)
                .size(width, height)
                .child(
                    backdrop()
                        .id("menu-backdrop")
                        .size(width, height)
                        .on_click("close-menu")
                        .on_context_menu("close-menu"),
                )
                .child(list),
        )
    }

    fn item(&self, todo: &Todo, width: f32) -> Element {
        let id = todo.id;
        // Only the user's own order can be changed by dragging.
        let movable = self.sort == Sort::Manual;
        let lifted = self.drag.is_some_and(|drag| drag.id == id);
        let over = !lifted && self.drag.is_some_and(|drag| drag.over == Some(id));
        let act = |name: &str| action(name).param("id", id);
        row()
            .id(format!("task-{id}"))
            .size(width, ROW)
            .border_box()
            .px(12)
            .gap(12)
            .items_center()
            .rounded(10)
            .bg(rgb(if over { CHIP_HOVER } else { ROW_BG }))
            .when(lifted, |e| e.opacity(0.45))
            .on_context_menu(act("menu"))
            .when(movable, |e| {
                e.on_drag_enter(act("over"))
                    .on_drag_leave(act("out"))
                    .on_drop(act("drop"))
                    .child(grip(id))
            })
            .children(task(todo, width - if movable { 28.0 } else { 0.0 }))
    }
}

/// A handle, so that a finger anywhere else still scrolls the list.
fn grip(id: u64) -> Element {
    text("≡")
        .id(format!("grip-{id}"))
        .size(16, ROW)
        .class(type_face)
        .text_base()
        .line_height(ROW)
        .text_center()
        .text_color(rgb(FAINT))
        .cursor(Cursor::Grab)
        .active(|s| s.text_color(rgb(ACCENT)).cursor(Cursor::Grabbing))
        .drag(Drag::new().data(id.to_string()))
        .on_drag_start(action("lift").param("id", id))
        .on_drag_end("put-down")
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

/// The checkbox, title and remove button of a task.
fn task(todo: &Todo, width: f32) -> [Element; 3] {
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

    [check, title, remove]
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
const MENU: f32 = 160.0;
const MENU_ROW: f32 = 36.0;
const MENU_PADDING: f32 = 6.0;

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
