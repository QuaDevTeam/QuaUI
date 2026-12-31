use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::default_ui_intent_event;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiIntentProjection {
    #[serde(default = "default_ui_intent_event")]
    pub event: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub choice_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub action: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub metadata: BTreeMap<String, Value>,
}

impl From<&str> for UiIntentProjection {
    fn from(action: &str) -> Self {
        Self::new(action)
    }
}

impl From<String> for UiIntentProjection {
    fn from(action: String) -> Self {
        Self::new(action)
    }
}

impl UiIntentProjection {
    pub fn new(action: impl Into<String>) -> Self {
        Self {
            event: "ui/intent".to_string(),
            choice_id: None,
            action: Some(action.into()),
            metadata: BTreeMap::new(),
        }
    }

    /// Add one application parameter using ordinary Rust strings, numbers or booleans.
    pub fn param(self, key: impl Into<String>, value: impl Into<Value>) -> Self {
        self.with_metadata(key, value.into())
    }

    /// The text of a text field's `change` or `submit` intent.
    pub fn value(&self) -> Option<&str> {
        self.metadata.get("value").and_then(Value::as_str)
    }

    /// The zero-based option requested by a select, switch or stepped slider.
    pub fn selected_index(&self) -> Option<usize> {
        self.metadata
            .get("selectedIndex")?
            .as_u64()?
            .try_into()
            .ok()
    }

    /// The number of a numeric slider's `change` or `commit` intent, or the text
    /// of a number field when it is one.
    pub fn number(&self) -> Option<f64> {
        let value = self.metadata.get("value")?;
        value
            .as_f64()
            .or_else(|| crate::controls::field_number(value.as_str()?))
    }

    pub fn with_metadata(mut self, key: impl Into<String>, value: Value) -> Self {
        self.metadata.insert(key.into(), value);
        self
    }
}

/// A named application action. Use a plain string when it has no parameters.
pub fn action(name: impl Into<String>) -> UiIntentProjection {
    UiIntentProjection::new(name)
}

type Handler<'a> = Box<dyn FnMut(&UiIntentProjection) + 'a>;

/// Application-owned bindings for incoming ui/intent actions.
#[derive(Default)]
pub struct Actions<'a> {
    handlers: BTreeMap<String, Handler<'a>>,
    unnamed: usize,
}

impl<'a> Actions<'a> {
    pub fn new() -> Self {
        Self::default()
    }

    /// Register (or replace) a handler. The returned action can be used in on_click.
    pub fn bind(
        &mut self,
        name: impl Into<String>,
        handler: impl FnMut(&UiIntentProjection) + 'a,
    ) -> UiIntentProjection {
        let name = name.into();
        self.handlers.insert(name.clone(), Box::new(handler));
        action(name)
    }

    /// A fresh action name for a callback bound to an element without an id.
    pub(crate) fn next_name(&mut self) -> String {
        self.unnamed += 1;
        format!("action:{}", self.unnamed)
    }

    /// Release a handler when removing a control from a long-lived action table.
    pub fn unbind(&mut self, name: &str) -> bool {
        self.handlers.remove(name).is_some()
    }

    /// Run the matching handler once. False leaves the intent to the caller.
    pub fn dispatch(&mut self, intent: &UiIntentProjection) -> bool {
        if intent.event != "ui/intent" {
            return false;
        }
        let Some(handler) = intent
            .action
            .as_ref()
            .and_then(|name| self.handlers.get_mut(name))
        else {
            return false;
        };
        handler(intent);
        true
    }
}
