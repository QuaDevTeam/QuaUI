use serde::{Deserialize, Serialize};

use super::super::UiIntentProjection;
use crate::is_false;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceControlOptionProjection {
    pub label: String,
    pub intent: UiIntentProjection,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceRangeControlPartsProjection {
    pub progress: String,
    pub thumb: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thumb_halo: Option<String>,
    pub value: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceSelectControlPartsProjection {
    pub chevron: String,
    pub value: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceSwitchControlPartsProjection {
    pub track: String,
    pub thumb: String,
    pub value: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum UiSurfaceControlProjection {
    Range {
        #[serde(default)]
        options: Vec<UiSurfaceControlOptionProjection>,
        parts: UiSurfaceRangeControlPartsProjection,
        selected_index: usize,
    },
    Select {
        #[serde(default)]
        options: Vec<UiSurfaceControlOptionProjection>,
        parts: UiSurfaceSelectControlPartsProjection,
        selected_index: usize,
    },
    Switch {
        #[serde(default)]
        options: Vec<UiSurfaceControlOptionProjection>,
        parts: UiSurfaceSwitchControlPartsProjection,
        selected_index: usize,
    },
    /// Single-line text entry. The application owns `value`. A host sends each
    /// edit as `change` and Enter as `submit`, with `metadata.value` set to the
    /// edited text (see [`UiIntentProjection::value`]). Hosts own focus, caret,
    /// selection and IME composition.
    TextField {
        #[serde(default)]
        value: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        placeholder: Option<String>,
        /// Maximum length in Unicode scalar values.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        max_length: Option<u32>,
        /// A text area: Enter inserts a line break and text wraps from the top.
        #[serde(default, skip_serializing_if = "is_false")]
        multiline: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        change: Option<UiIntentProjection>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        submit: Option<UiIntentProjection>,
    },
    /// A checkbox, like `<input type="checkbox">`. Activation sends `change`
    /// with `metadata.checked` set to the requested state. Hosts paint a check,
    /// or a dash while indeterminate, in the node's `color` (see
    /// [`crate::paint::indicator`]).
    Checkbox {
        #[serde(default)]
        checked: bool,
        #[serde(default, skip_serializing_if = "is_false")]
        indeterminate: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        change: Option<UiIntentProjection>,
    },
    /// A radio button, like `<input type="radio">`. Radios sharing a `name`
    /// form a group that arrow keys move through. Selecting an unchecked radio
    /// sends `change` with `metadata.checked: true`.
    Radio {
        #[serde(default)]
        checked: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        name: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        change: Option<UiIntentProjection>,
    },
    /// A progress bar, like `<progress>`, filling `value / max` of its content
    /// box in `color`. Without a value it is indeterminate.
    Progress {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        value: Option<f64>,
        #[serde(default = "crate::default_one_f64")]
        max: f64,
    },
}

impl UiSurfaceControlProjection {
    /// The choices of a range, select or switch. A text field has none.
    pub fn options(&self) -> &[UiSurfaceControlOptionProjection] {
        match self {
            Self::Range { options, .. }
            | Self::Select { options, .. }
            | Self::Switch { options, .. } => options,
            _ => &[],
        }
    }

    /// The chosen option of a range, select or switch; zero for a text field.
    pub fn selected_index(&self) -> usize {
        match self {
            Self::Range { selected_index, .. }
            | Self::Select { selected_index, .. }
            | Self::Switch { selected_index, .. } => *selected_index,
            _ => 0,
        }
    }

    /// The intent a host sends after editing a text field, carrying the new text.
    pub fn text_field_intent(&self, submit: bool, text: &str) -> Option<UiIntentProjection> {
        let Self::TextField {
            change,
            submit: on_submit,
            ..
        } = self
        else {
            return None;
        };
        let intent = if submit { on_submit } else { change };
        intent.clone().map(|intent| intent.param("value", text))
    }

    /// Whether a checkbox or radio is checked; false for other controls.
    pub fn is_checked(&self) -> bool {
        matches!(
            self,
            Self::Checkbox { checked: true, .. } | Self::Radio { checked: true, .. }
        )
    }

    /// The intent a host sends when a checkbox or radio is activated, with
    /// `metadata.checked` set to the requested state. As in browsers, an
    /// indeterminate checkbox toggles its `checked` value. A checked radio sends nothing.
    pub fn toggle_intent(&self) -> Option<UiIntentProjection> {
        let (change, checked) = match self {
            Self::Checkbox {
                checked, change, ..
            } => (change, !checked),
            Self::Radio {
                checked: false,
                change,
                ..
            } => (change, true),
            _ => return None,
        };
        change
            .clone()
            .map(|intent| intent.param("checked", checked))
    }
}
