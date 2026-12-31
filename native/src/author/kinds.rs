//! Constructors for the structural, text and composite control kinds that
//! match the TSX components of the same name.
use std::ops::RangeInclusive;

use super::{Element, Kind, Node, Rect};
use crate::{
    UiIntentProjection, UiSurfaceControlOptionProjection as ControlOption,
    UiSurfaceControlProjection as Control, UiSurfaceImageProjection,
    UiSurfaceRangeControlPartsProjection, UiSurfaceRangeScaleProjection,
    UiSurfaceSelectControlPartsProjection, UiSurfaceSwitchControlPartsProjection,
};

/// A structural overlay group, as TSX `<Stack>`.
pub fn stack() -> Element {
    Element::new(Kind::Stack)
}

/// A structural z-index group with no paint of its own, as TSX `<Layer>`.
pub fn layer() -> Element {
    Element::new(Kind::Layer)
}

/// A structural container for the host's safe area, as TSX `<SafeArea>`.
pub fn safe_area() -> Element {
    Element::new(Kind::SafeArea)
}

/// Structural spacing with no paint, as TSX `<Spacer>`.
pub fn spacer() -> Element {
    Element::new(Kind::Spacer)
}

/// A visual separator, as TSX `<Divider>`. Size and paint it like any box.
pub fn divider() -> Element {
    Element::new(Kind::Divider)
}

/// An overlay backdrop, as TSX `<Backdrop>`. Its TSX `onDismiss` action is
/// [`on_click`](Element::on_click).
pub fn backdrop() -> Element {
    Element::new(Kind::Backdrop)
}

/// A rich text leaf, as TSX `<RichText>`. Unlike [`text`](super::text), it has
/// no content size, so give it one.
pub fn rich_text(value: impl Into<String>) -> Element {
    let mut element = Element::new(Kind::RichText);
    element.node.text = Some(value.into());
    element
}

/// A labelled choice of a [`slider`], [`switch`] or [`select`]: `("Low", "volume-low")`
/// or `("Low", action("volume").param("level", 0))`.
impl<L: Into<String>, I: Into<UiIntentProjection>> From<(L, I)> for ControlOption {
    fn from((label, intent): (L, I)) -> Self {
        Self {
            label: label.into(),
            intent: intent.into(),
        }
    }
}

/// A plain label for a group of choices using `.on_change(...)`.
impl From<String> for ControlOption {
    fn from(label: String) -> Self {
        Self {
            label,
            intent: UiIntentProjection {
                event: crate::default_ui_intent_event(),
                action: None,
                choice_id: None,
                metadata: Default::default(),
            },
        }
    }
}

impl From<&str> for ControlOption {
    fn from(label: &str) -> Self {
        label.to_owned().into()
    }
}

impl From<&String> for ControlOption {
    fn from(label: &String) -> Self {
        label.clone().into()
    }
}

/// An asset name of the `images` type, as QSS `asset("name")`.
impl From<&str> for UiSurfaceImageProjection {
    fn from(asset_name: &str) -> Self {
        Self::new(asset_name)
    }
}

impl From<String> for UiSurfaceImageProjection {
    fn from(asset_name: String) -> Self {
        Self::new(asset_name)
    }
}

fn composite(
    name: &'static str,
    options: impl IntoIterator<Item = impl Into<ControlOption>>,
    control: impl FnOnce(Vec<ControlOption>) -> Control,
) -> Element {
    let options: Vec<ControlOption> = options.into_iter().map(Into::into).collect();
    // TSX projects a composite as a box and omits a control without options.
    // Fallback ids and keys keep the authored name, such as `Slider:1`.
    let mut element = Element::new(Kind::Box).kind_named(name);
    if !options.is_empty() {
        element.node.control = Some(control(options));
    }
    element
}

/// A stepped range, as TSX `<Slider selectedIndex options>`. The host sends the
/// chosen option's intent. Its painted parts are the elements with the ids
/// `slider-progress`, `slider-thumb` and `slider-value` unless renamed with
/// [`part`](Element::part).
///
/// Give it an [`id`](Element::id): an unnamed composite is numbered `Box:N`,
/// where TSX numbers it `Slider:N`.
pub fn slider(
    selected_index: usize,
    options: impl IntoIterator<Item = impl Into<ControlOption>>,
) -> Element {
    composite("Slider", options, |options| Control::Range {
        options,
        parts: slider_parts(),
        selected_index,
        scale: None,
        change: None,
        commit: None,
    })
}

fn slider_parts() -> UiSurfaceRangeControlPartsProjection {
    UiSurfaceRangeControlPartsProjection {
        progress: "slider-progress".into(),
        thumb: "slider-thumb".into(),
        thumb_halo: None,
        value: "slider-value".into(),
    }
}

/// A slider over numbers, like `<input type="range">` and TSX
/// `<Slider value min max>`: `range(volume, 0..=100).step(5).on_change("volume")`.
/// [`on_change`](Element::on_change) reports each value while it moves and
/// [`on_commit`](Element::on_commit) the one it rests at; read either with
/// [`Intent::number`](UiIntentProjection::number). It moves by 1 unless given a
/// [`step`](Element::step). Its parts are those of a [`slider`].
pub fn range(value: impl Into<f64>, limits: RangeInclusive<impl Into<f64> + Copy>) -> Element {
    let or = |value: f64, fallback| if value.is_finite() { value } else { fallback };
    let min = or((*limits.start()).into(), 0.0);
    let mut element = Element::new(Kind::Box).kind_named("Slider");
    element.node.control = Some(Control::Range {
        options: Vec::new(),
        parts: slider_parts(),
        selected_index: 0,
        scale: Some(UiSurfaceRangeScaleProjection {
            value: or(value.into(), min),
            min,
            max: or((*limits.end()).into(), 100.0),
            step: 1.0,
        }),
        change: None,
        commit: None,
    });
    element
}

/// A two-state switch, as TSX `<Switch selectedIndex options>`, where option
/// `1` is on. Its parts default to `switch-track`, `switch-thumb` and `switch-value`.
pub fn switch(selected_index: usize, options: [impl Into<ControlOption>; 2]) -> Element {
    composite("Switch", options, |options| Control::Switch {
        options,
        parts: UiSurfaceSwitchControlPartsProjection {
            track: "switch-track".into(),
            thumb: "switch-thumb".into(),
            value: "switch-value".into(),
        },
        selected_index,
    })
}

/// A drop-down choice, as TSX `<Select selectedIndex options>`. Without
/// children the compiler draws the selected label and arrow as text. With
/// children the default part IDs are `select-value` and `select-chevron`.
pub fn select(
    selected_index: usize,
    options: impl IntoIterator<Item = impl Into<ControlOption>>,
) -> Element {
    composite("Select", options, |options| Control::Select {
        options,
        parts: UiSurfaceSelectControlPartsProjection {
            chevron: "select-chevron".into(),
            value: "select-value".into(),
        },
        selected_index,
    })
}

/// A childless select gets ordinary Text parts after sizing. Mirrors
/// the TSX compiler without affecting layout or sibling fallback IDs.
pub(super) fn fill_select_parts(node: &mut Node) {
    if !node.children.is_empty() || node.text.is_some() || !node.runs.is_empty() {
        return;
    }
    let Some(Control::Select {
        options,
        parts,
        selected_index,
    }) = &mut node.control
    else {
        return;
    };
    let qualify = |name: &str, requested: &mut String, other: Option<&str>| {
        if requested.is_empty()
            || requested == name
            || *requested == node.id
            || Some(requested.as_str()) == other
        {
            *requested = format!("{}:{name}", node.id);
            if Some(requested.as_str()) == other {
                requested.push_str(":1");
            }
        }
    };
    qualify("select-value", &mut parts.value, None);
    qualify("select-chevron", &mut parts.chevron, Some(&parts.value));

    use crate::{
        UiSurfaceResolvedStyle as Style, UiSurfaceTextAlignProjection as Align,
        UiSurfaceTextOverflowProjection as Overflow, UiSurfaceWhiteSpaceProjection as WhiteSpace,
    };
    let style = &node.style;
    let content = style.content_box(node.bounds.unscaled(style.painted_scale()));
    let size = content
        .width
        .min(content.height)
        .min(crate::text::font_size(style));
    let width = content.width - size;
    let mut part = |id: &str, text: &str, bounds: Rect, label: bool| {
        let mut child = Node::new(id, Kind::Text, bounds);
        child.clip_children = true;
        child.text = (!text.is_empty()).then(|| text.to_owned());
        child.style = Style {
            color: style.color.clone(),
            font_family: style.font_family.clone(),
            font_size: style.font_size,
            font_style: style.font_style,
            font_weight: style.font_weight.clone(),
            letter_spacing: style.letter_spacing,
            text_shadow: style.text_shadow.clone(),
            text_decoration: style.text_decoration,
            text_transform: style.text_transform,
            line_height: (bounds.height > 0.0)
                .then_some(bounds.height)
                .or(style.line_height),
            text_align: if label {
                style.text_align
            } else {
                Some(Align::Center)
            },
            white_space: Some(WhiteSpace::Nowrap),
            text_overflow: Some(if label {
                Overflow::Ellipsis
            } else {
                Overflow::Clip
            }),
            ..Style::default()
        };
        node.children.push(child);
    };
    let label = options
        .get(*selected_index)
        .map_or("", |option| &option.label);
    part(&parts.value, label, Rect { width, ..content }, true);
    part(
        &parts.chevron,
        "▾",
        Rect {
            x: content.x + width,
            width: size,
            ..content
        },
        false,
    );
}

/// Composite control parts.
impl Element {
    /// Rename one painted part of a [`slider`], [`switch`] or [`select`], as
    /// one key of the TSX `parts` prop: `progress`, `thumb`, `thumbHalo` or
    /// `value` for a slider, `track`, `thumb` or `value` for a switch, and
    /// `value` or `chevron` for a select. Other names are ignored.
    pub fn part(mut self, name: &str, id: impl Into<String>) -> Self {
        let id = id.into();
        match (self.node.control.as_mut(), name) {
            (Some(Control::Range { parts, .. }), "progress") => parts.progress = id,
            (Some(Control::Range { parts, .. }), "thumb") => parts.thumb = id,
            (Some(Control::Range { parts, .. }), "thumbHalo") => parts.thumb_halo = Some(id),
            (Some(Control::Range { parts, .. }), "value") => parts.value = id,
            (Some(Control::Switch { parts, .. }), "track") => parts.track = id,
            (Some(Control::Switch { parts, .. }), "thumb") => parts.thumb = id,
            (Some(Control::Switch { parts, .. }), "value") => parts.value = id,
            (Some(Control::Select { parts, .. }), "value") => parts.value = id,
            (Some(Control::Select { parts, .. }), "chevron") => parts.chevron = id,
            _ => {}
        }
        self
    }
}
