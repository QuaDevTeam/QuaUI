//! Logical component lifetimes across committed surfaces. Painting is side-effect free.
use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::{Surface, UiIntentProjection as Intent, UiSurfaceNodeProjection as Node};

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct LifecycleBindings {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mount: Option<Intent>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub update: Option<Intent>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unmount: Option<Intent>,
}

impl LifecycleBindings {
    pub fn is_empty(&self) -> bool {
        self.mount.is_none() && self.update.is_none() && self.unmount.is_none()
    }
}

impl crate::author::Element {
    pub fn on_mount(mut self, intent: impl Into<Intent>) -> Self {
        self.node
            .lifecycle
            .get_or_insert_with(Default::default)
            .mount = Some(intent.into());
        self
    }

    pub fn on_update(mut self, intent: impl Into<Intent>) -> Self {
        self.node
            .lifecycle
            .get_or_insert_with(Default::default)
            .update = Some(intent.into());
        self
    }

    pub fn on_unmount(mut self, intent: impl Into<Intent>) -> Self {
        self.node
            .lifecycle
            .get_or_insert_with(Default::default)
            .unmount = Some(intent.into());
        self
    }
}

fn same_component(a: &Node, b: &Node) -> bool {
    a.kind == b.kind
        && a.control.as_ref().map(std::mem::discriminant)
            == b.control.as_ref().map(std::mem::discriminant)
}

fn has_bindings(node: &Node) -> bool {
    node.lifecycle
        .as_ref()
        .is_some_and(|hooks| !hooks.is_empty())
        || node.children.iter().any(has_bindings)
}

fn index<'a>(node: &'a Node, nodes: &mut HashMap<&'a str, &'a Node>) {
    nodes.insert(&node.id, node);
    for child in &node.children {
        index(child, nodes);
    }
}

fn notify(intents: &mut Vec<Intent>, binding: Option<&Intent>, id: &str, phase: &str) {
    if let Some(intent) = binding {
        intents.push(intent.clone().param("nodeId", id).param("phase", phase));
    }
}

fn unmount(node: &Node, next: &HashMap<&str, &Node>, intents: &mut Vec<Intent>) {
    for child in &node.children {
        unmount(child, next, intents);
    }
    if !next
        .get(node.id.as_str())
        .is_some_and(|n| same_component(node, n))
    {
        notify(
            intents,
            node.lifecycle.as_ref().and_then(|h| h.unmount.as_ref()),
            &node.id,
            "unmount",
        );
    }
}

fn commit(node: &Node, old: &HashMap<&str, &Node>, intents: &mut Vec<Intent>) {
    if let Some(hooks) = &node.lifecycle {
        match old
            .get(node.id.as_str())
            .filter(|n| same_component(node, n))
        {
            None => notify(intents, hooks.mount.as_ref(), &node.id, "mount"),
            Some(previous) if hooks.update.is_some() && *previous != node => {
                notify(intents, hooks.update.as_ref(), &node.id, "update")
            }
            _ => {}
        }
    }
    for child in &node.children {
        commit(child, old, intents);
    }
}

impl Surface {
    /// Diff one window's committed logical trees. Retained nodes update when
    /// their resolved subtree changes. An empty next surface tears down the
    /// previous one. Deliver returned intents only after committing the change.
    pub fn lifecycle_intents(&self, previous: &Self) -> Vec<Intent> {
        let mut intents = Vec::new();
        if std::ptr::eq(self, previous) {
            return intents;
        }
        if !previous.root.as_ref().is_some_and(has_bindings)
            && !self.root.as_ref().is_some_and(has_bindings)
        {
            return intents;
        }
        let mut old = HashMap::new();
        let mut next = HashMap::new();
        if let Some(root) = &self.root {
            index(root, &mut next);
        }
        if let Some(root) = &previous.root {
            index(root, &mut old);
            unmount(root, &next, &mut intents);
        }
        if let Some(root) = &self.root {
            commit(root, &old, &mut intents);
        }
        intents
    }
}
