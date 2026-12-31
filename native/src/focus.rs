//! Which node has keyboard focus, for hosts that own it themselves.
//!
//! [`commit`](Focus::commit) the surface whenever it changes, then report input
//! with [`press`](Focus::press), [`step`](Focus::step), [`focus`](Focus::focus)
//! and [`set_keyboard`](Focus::set_keyboard). Each call returns the `on_focus`
//! and `on_blur` intents to dispatch once the host has adopted the change,
//! after the lifecycle intents of the same commit. Mirrors the TypeScript
//! `SurfaceFocus`.
//!
//! ```
//! use quaui::focus::{Focus, Step};
//! use quaui::prelude::*;
//!
//! let surface = row()
//!     .child(button("Save").id("save").on_click("save").on_focus("saw-save"))
//!     .child(button("Close").id("close").on_click("close"))
//!     .compile()?;
//! let mut focus = Focus::new();
//! focus.commit(&surface);
//! let intents = focus.step(Step::Next);
//! assert_eq!(focus.current(), Some("save"));
//! assert_eq!(intents[0].intent.action.as_deref(), Some("saw-save"));
//! # Ok::<(), LayoutError>(())
//! ```
use std::collections::HashMap;
use std::mem::{discriminant, Discriminant};

use crate::{
    Surface, UiIntentProjection as Intent, UiSurfaceControlProjection as Control,
    UiSurfaceNodeKind as Kind, UiSurfaceNodeProjection as Node,
};

/// A direction to move focus in, as Tab and Shift+Tab do.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    Next,
    Previous,
}

/// An intent and the node that sends it.
#[derive(Clone, Debug, PartialEq)]
pub struct NodeIntent {
    pub id: String,
    pub intent: Intent,
}

/// Kind and control. A node that changes either is a new component.
/// `None` for a link in a text.
type Component = Option<(Kind, Option<Discriminant<Control>>)>;

#[derive(Clone, Debug)]
struct Entry {
    id: String,
    component: Component,
    parent: Option<usize>,
    /// This node and everything around it is visible.
    shown: bool,
    /// Tab stops here.
    focusable: bool,
    /// Content the host mounted, which can take focus on its own terms.
    embed: bool,
    list_viewport: bool,
    modal: bool,
    auto_focus: bool,
    text_field: bool,
    label_for: Option<String>,
    labelable: bool,
    backdrop: Option<Intent>,
    /// Radios with the same group are one stop.
    group: Option<String>,
    checked: bool,
    focus: Option<Intent>,
    blur: Option<Intent>,
    key_down: Option<Intent>,
}

#[derive(Clone, Debug, Default)]
struct Entries {
    list: Vec<Entry>,
    index: HashMap<String, usize>,
}

impl Entries {
    fn add(&mut self, prefix: &str, node: &Node, parent: Option<usize>, visible: bool) {
        let shown = visible && node.visible;
        let enabled = !node.accessibility.as_ref().is_some_and(|a| a.disabled);
        let index = self.list.len();
        let id = format!("{prefix}{}", node.id);
        let (group, checked) = match &node.control {
            Some(Control::Radio { name, checked, .. }) => (
                name.as_deref()
                    .filter(|name| !name.is_empty())
                    .map(|name| format!("{prefix}{name}")),
                *checked,
            ),
            _ => (None, false),
        };
        self.index.insert(id.clone(), index);
        self.list.push(Entry {
            id,
            component: Some((node.kind, node.control.as_ref().map(discriminant))),
            parent,
            shown,
            focusable: shown && is_focusable(node),
            embed: shown && enabled && node.kind == Kind::Embed,
            list_viewport: node.kind == Kind::Scroll && node.role.as_deref() == Some("list"),
            modal: node.modal,
            auto_focus: node.auto_focus,
            text_field: matches!(node.control, Some(Control::TextField { .. })),
            label_for: node
                .label_for
                .as_ref()
                .filter(|_| enabled)
                .map(|target| format!("{prefix}{target}")),
            labelable: node.control.is_some() || node.kind == Kind::Button,
            backdrop: node
                .intent
                .as_ref()
                .filter(|_| shown && enabled && node.kind == Kind::Backdrop)
                .cloned(),
            group,
            checked,
            focus: node.events.focus.clone(),
            blur: node.events.blur.as_ref().filter(|_| enabled).cloned(),
            key_down: node.events.key_down.as_ref().filter(|_| enabled).cloned(),
        });
        // The links in a text follow it.
        for run in &node.runs {
            let (Some(id), Some(_)) = (&run.id, &run.intent) else {
                continue;
            };
            let id = format!("{prefix}{id}");
            self.index.insert(id.clone(), self.list.len());
            self.list.push(Entry {
                id,
                component: None,
                parent: Some(index),
                shown,
                focusable: shown && !run.accessibility.as_ref().is_some_and(|a| a.disabled),
                embed: false,
                list_viewport: false,
                modal: false,
                auto_focus: false,
                text_field: false,
                label_for: None,
                labelable: false,
                backdrop: None,
                group: None,
                checked: false,
                focus: None,
                blur: None,
                key_down: None,
            });
        }
        for child in &node.children {
            self.add(prefix, child, Some(index), shown);
        }
    }

    fn get(&self, id: &str) -> Option<&Entry> {
        self.index.get(id).map(|index| &self.list[*index])
    }

    /// This entry and everything around it, from the inside out.
    fn around(&self, index: usize) -> impl Iterator<Item = &Entry> {
        std::iter::successors(Some(&self.list[index]), |entry| {
            entry.parent.map(|parent| &self.list[parent])
        })
    }
}

fn blur_of(entry: &Entry) -> Option<NodeIntent> {
    Some(NodeIntent {
        id: entry.id.clone(),
        intent: entry.blur.clone()?,
    })
}

fn is_focusable(node: &Node) -> bool {
    if node.modal || node.accessibility.as_ref().is_some_and(|a| a.disabled) {
        return false;
    }
    if let Some(control) = &node.control {
        return !matches!(control, Control::Progress { .. });
    }
    match node.kind {
        Kind::Backdrop => false,
        Kind::Scroll => true,
        Kind::Button if node.drag.is_some() || !node.events.is_empty() => true,
        _ => {
            node.intent.is_some()
                || node.events.key_down.is_some()
                || node.drag.as_ref().is_some_and(|drag| drag.size.is_some())
        }
    }
}

/// The focus of the surfaces a host shows together.
#[derive(Clone, Debug)]
pub struct Focus {
    entries: Entries,
    front: Option<String>,
    /// Last focus in each covered dialog, or on the page for the None key.
    restore: HashMap<Option<String>, String>,
    focused: Option<String>,
    /// The host's focus is in here: on `focused`, or on the open modal's container.
    held: bool,
    visible: bool,
    /// The last input came from a key or a controller. Browsers start this way too.
    keyboard: bool,
}

impl Default for Focus {
    fn default() -> Self {
        Self {
            entries: Entries::default(),
            front: None,
            restore: HashMap::new(),
            focused: None,
            held: false,
            visible: true,
            keyboard: true,
        }
    }
}

impl Focus {
    pub fn new() -> Self {
        Self::default()
    }

    /// The focused node, to paint and to edit text in.
    pub fn current(&self) -> Option<&str> {
        self.focused.as_deref()
    }

    /// The container of the open modal, which limits where focus can go.
    pub fn scope(&self) -> Option<&str> {
        self.front.as_deref()
    }

    /// The node that receives keys: [`current`](Self::current), or the open
    /// modal's container while nothing in it has focus.
    pub fn holder(&self) -> Option<&str> {
        self.current().or(self.scope()).filter(|_| self.held)
    }

    /// Whether `:focus-visible` matches [`current`](Self::current).
    pub fn focus_visible(&self) -> bool {
        self.current().is_some_and(|id| {
            self.visible || self.entries.get(id).is_some_and(|entry| entry.text_field)
        })
    }

    /// Adopt a new surface. Focus follows node ids, opens and closes modals and
    /// applies `auto_focus`.
    pub fn commit(&mut self, surface: &Surface) -> Vec<NodeIntent> {
        self.commit_all(surface.root.iter().map(|root| ("", root)))
    }

    /// Adopt several surfaces that are shown together, in stacking order, each
    /// with a prefix for its node ids. Every id here then has that prefix.
    pub fn commit_all<'a>(
        &mut self,
        surfaces: impl IntoIterator<Item = (impl AsRef<str>, &'a Node)>,
    ) -> Vec<NodeIntent> {
        let mut entries = Entries::default();
        let covered = self.front.take();
        for (prefix, root) in surfaces {
            let prefix = prefix.as_ref();
            let start = entries.list.len();
            entries.add(prefix, root, None, true);
            let mut modals = entries.list[start..].iter().filter(|e| e.modal && e.shown);
            if let Some(first) = modals.next() {
                // Layers can be reordered without remounting any of the dialogs.
                let front = if let Some(second) = modals.next() {
                    let ranks = crate::stacking::PaintOrder::new(root);
                    [first, second]
                        .into_iter()
                        .chain(modals)
                        .max_by_key(|entry| ranks.span(&entry.id[prefix.len()..]).start)
                        .unwrap()
                } else {
                    first
                };
                self.front = Some(front.id.clone());
            }
        }
        let before = std::mem::replace(&mut self.entries, entries);
        let previous = |entry: &Entry| {
            before
                .get(&entry.id)
                .filter(|old| old.component == entry.component)
        };
        let was_shown = |entry: &Entry| previous(entry).is_some_and(|old| old.shown);
        let retained = |id: &str| {
            self.entries
                .get(id)
                .filter(|entry| entry.shown && was_shown(entry))
        };
        let opened = self
            .scope()
            .is_some_and(|id| !retained(id).and_then(previous).is_some_and(|old| old.modal));
        let changed = covered != self.front || opened;
        if changed {
            if let Some(id) = &self.focused {
                self.restore.insert(covered, id.clone());
            }
        }
        self.restore.retain(|scope, id| {
            scope
                .as_deref()
                .is_none_or(|name| retained(name).is_some_and(|entry| entry.modal))
                && retained(id).is_some_and(|entry| entry.focusable || entry.embed)
        });
        let restore = self.restore.remove(&self.front);
        let survivor = self.focused.as_deref().and_then(|id| {
            let old = before.get(id)?;
            self.entries
                .get(id)
                .filter(|entry| entry.component == old.component)
        });
        // A dialog can lose its modal flag while its controls remain mounted.
        let restored = restore
            .as_deref()
            .and_then(|id| self.entries.get(id))
            .filter(|entry| changed && self.held && self.accepts(entry));
        let next = self
            .entries
            .list
            .iter()
            .find(|entry| {
                entry.auto_focus && entry.focusable && !was_shown(entry) && self.accepts(entry)
            })
            .or(restored)
            .or(survivor.filter(|entry| self.accepts(entry)))
            .or_else(|| {
                // A disappearing row leaves keyboard navigation on its nearest surviving list.
                if survivor.is_some() || !self.held || changed {
                    return None;
                }
                let parent = before.get(self.current()?)?.parent?;
                before
                    .around(parent)
                    .take_while(|ancestor| !ancestor.modal)
                    .filter(|ancestor| ancestor.list_viewport)
                    .filter_map(|ancestor| retained(&ancestor.id))
                    .find(|list| list.list_viewport && self.accepts(list))
            });
        let next = next.map(|entry| entry.id.clone());
        let blur = survivor.and_then(blur_of);
        self.held = next.is_some() || opened || (self.held && self.front.is_some());
        if survivor.is_none() {
            self.focused = None;
        }
        self.shift(next, blur)
    }

    /// Focus a node, or drop focus to the open modal's container with `None`.
    /// A node that cannot take focus changes nothing.
    pub fn focus(&mut self, id: Option<&str>) -> Vec<NodeIntent> {
        let id = id.filter(|id| self.scope() != Some(id));
        if let Some(id) = id {
            if !self
                .entries
                .get(id)
                .is_some_and(|entry| self.accepts(entry))
            {
                return Vec::new();
            }
        }
        self.held = id.is_some() || self.front.is_some();
        self.shift_from_current(id.map(str::to_owned))
    }

    /// Focus a label's enabled control or the nearest focusable node around
    /// a press. `None` is a press beside the surface.
    pub fn press(&mut self, id: Option<&str>) -> Vec<NodeIntent> {
        let inside = id.and_then(|id| self.entries.index.get(id).copied());
        if self.front.is_some() && !inside.is_some_and(|index| self.contains(index)) {
            return Vec::new();
        }
        let target = inside.and_then(|index| {
            self.entries.around(index).find_map(|entry| {
                let target = entry
                    .label_for
                    .as_deref()
                    .and_then(|id| self.entries.get(id));
                if let Some(target) =
                    target.filter(|e| e.labelable && e.focusable && self.accepts(e))
                {
                    return Some(target.id.clone());
                }
                (entry.focusable || self.scope() == Some(&entry.id)).then(|| entry.id.clone())
            })
        });
        self.set_keyboard(false);
        // Pressing the focused node keeps its ring, as in browsers.
        if self.held && target == self.focused {
            return Vec::new();
        }
        self.focus(target.as_deref())
    }

    /// Move to the next or previous stop as Tab does, wrapping around.
    pub fn step(&mut self, step: Step) -> Vec<NodeIntent> {
        self.step_through(step, |_| true)
    }

    /// [`step`](Self::step) over the stops the host can reach now.
    pub fn step_through(&mut self, step: Step, accept: impl Fn(&str) -> bool) -> Vec<NodeIntent> {
        self.set_keyboard(true);
        let order = self.order(accept);
        let Some(&first) = order.first() else {
            return Vec::new();
        };
        let at = self
            .current()
            .and_then(|id| order.iter().position(|stop| *stop == id));
        let next = if let Some(at) = at {
            order[match step {
                Step::Next => at + 1,
                Step::Previous => at + order.len() - 1,
            } % order.len()]
        } else {
            // Not a stop itself, such as an unselected radio or the modal's container.
            let from = self.holder().map(|id| self.entries.index[id]);
            let group = from.and_then(|from| self.entries.list[from].group.as_ref());
            let stops: Vec<&str> = order
                .iter()
                .copied()
                .filter(|id| {
                    group.is_none() || self.entries.get(id).and_then(|e| e.group.as_ref()) != group
                })
                .collect();
            let index = |id: &str| self.entries.index[id];
            match step {
                Step::Next => from
                    .and_then(|from| stops.iter().find(|id| index(id) > from))
                    .or(stops.first()),
                Step::Previous => from
                    .and_then(|from| stops.iter().rfind(|id| index(id) < from))
                    .or(stops.last()),
            }
            .copied()
            .unwrap_or(first)
        }
        .to_owned();
        self.focus(Some(&next))
    }

    /// The nodes that can take focus now, in document order: those within the
    /// open modal, or all. A controller moves through these.
    pub fn focusable(&self) -> impl Iterator<Item = &str> {
        self.entries
            .list
            .iter()
            .filter(|entry| entry.focusable && self.accepts(entry))
            .map(|entry| entry.id.as_str())
    }

    /// The nodes Tab stops at: [`focusable`](Self::focusable) with one radio
    /// per group. `accept` leaves out nodes the host cannot reach now.
    pub fn order(&self, accept: impl Fn(&str) -> bool) -> Vec<&str> {
        let stops: Vec<&Entry> = self
            .entries
            .list
            .iter()
            .filter(|entry| entry.focusable && self.accepts(entry) && accept(&entry.id))
            .collect();
        let mut radios: HashMap<&str, &str> = HashMap::new();
        for entry in &stops {
            if let Some(group) = &entry.group {
                if entry.checked || !radios.contains_key(group.as_str()) {
                    radios.insert(group, &entry.id);
                }
            }
        }
        stops
            .into_iter()
            .filter(|entry| {
                entry
                    .group
                    .as_ref()
                    .is_none_or(|group| radios[group.as_str()] == entry.id)
            })
            .map(|entry| entry.id.as_str())
            .collect()
    }

    /// Whether the last input came from a key or a controller. Then focus shows
    /// its ring; otherwise the next node to gain focus does not.
    /// [`press`](Self::press) and [`step`](Self::step) set this themselves.
    pub fn set_keyboard(&mut self, keyboard: bool) {
        self.keyboard = keyboard;
        self.visible |= keyboard;
    }

    /// The node and `on_key_down` intent that receive keys now: the innermost
    /// binding at or around [`holder`](Self::holder).
    pub fn key_binding(&self) -> Option<(&str, &Intent)> {
        let index = self.entries.index[self.holder()?];
        for entry in self.entries.around(index) {
            if let Some(intent) = &entry.key_down {
                return Some((&entry.id, intent));
            }
            if self.scope() == Some(&entry.id) {
                break;
            }
        }
        None
    }

    /// Default Escape action for a modal with a direct backdrop and no key
    /// handler between the focused node and the modal itself.
    pub fn dismiss(&self) -> Option<(&str, &Intent)> {
        let scope = self.entries.index[self.scope()?];
        self.holder()?;
        if self.key_binding().is_some() {
            return None;
        }
        self.entries.list[scope + 1..]
            .iter()
            .rev()
            .find_map(|entry| {
                if entry.parent != Some(scope) {
                    return None;
                }
                Some((entry.id.as_str(), entry.backdrop.as_ref()?))
            })
    }

    /// Focus went to something outside these surfaces, even from an open modal.
    pub fn release(&mut self) -> Vec<NodeIntent> {
        self.held = false;
        self.shift_from_current(None)
    }

    fn contains(&self, index: usize) -> bool {
        self.scope().is_none_or(|scope| {
            self.entries
                .around(index)
                .any(|entry| entry.id.as_str() == scope)
        })
    }

    fn accepts(&self, entry: &Entry) -> bool {
        (entry.focusable || entry.embed) && self.contains(self.entries.index[&entry.id])
    }

    fn shift_from_current(&mut self, next: Option<String>) -> Vec<NodeIntent> {
        let blur = self.current().and_then(|id| blur_of(self.entries.get(id)?));
        self.shift(next, blur)
    }

    fn shift(&mut self, next: Option<String>, blur: Option<NodeIntent>) -> Vec<NodeIntent> {
        if next == self.focused {
            return Vec::new();
        }
        self.focused = next;
        self.visible = self.keyboard;
        let focus = self
            .current()
            .and_then(|id| Some((id, self.entries.get(id)?.focus.clone()?)))
            .map(|(id, intent)| NodeIntent {
                id: id.to_owned(),
                intent: intent.with_focus_visible(self.focus_visible()),
            });
        blur.into_iter().chain(focus).collect()
    }
}
