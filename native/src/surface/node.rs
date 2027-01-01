use std::borrow::Cow;
use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::common::PackageProvenance;
use crate::{default_one_f32, default_true};

use super::UiSurfaceControlProjection;
use super::{
    UiSurfaceAnimationProjection, UiSurfaceResolvedStyle, UiSurfaceTextRunStyle,
    UiSurfaceTransitionProjection,
};
use crate::{default_image_asset_type, is_false, is_zero_f64, UiIntentProjection};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "PascalCase")]
pub enum UiSurfaceNodeKind {
    #[default]
    Box,
    Audio,
    Video,
    Backdrop,
    Button,
    Canvas,
    Column,
    Divider,
    Embed,
    Fragment,
    Grid,
    Layer,
    Row,
    SafeArea,
    Spacer,
    Stack,
    Text,
    TextField,
    TextArea,
    Checkbox,
    Radio,
    Progress,
    Label,
    RichText,
    Image,
    Panel,
    Scroll,
}

impl UiSurfaceNodeKind {
    /// The wire and TSX component name, such as `"Button"`.
    pub fn name(self) -> &'static str {
        match self {
            Self::Box => "Box",
            Self::Audio => "Audio",
            Self::Video => "Video",
            Self::Backdrop => "Backdrop",
            Self::Button => "Button",
            Self::Canvas => "Canvas",
            Self::Column => "Column",
            Self::Divider => "Divider",
            Self::Fragment => "Fragment",
            Self::Grid => "Grid",
            Self::Layer => "Layer",
            Self::Row => "Row",
            Self::SafeArea => "SafeArea",
            Self::Spacer => "Spacer",
            Self::Stack => "Stack",
            Self::Text => "Text",
            Self::TextField => "TextField",
            Self::TextArea => "TextArea",
            Self::Checkbox => "Checkbox",
            Self::Radio => "Radio",
            Self::Progress => "Progress",
            Self::Label => "Label",
            Self::RichText => "RichText",
            Self::Image => "Image",
            Self::Panel => "Panel",
            Self::Scroll => "Scroll",
            Self::Embed => "Embed",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceNodeRect {
    #[serde(default)]
    pub x: f64,
    #[serde(default)]
    pub y: f64,
    #[serde(default)]
    pub width: f64,
    #[serde(default)]
    pub height: f64,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceImageProjection {
    #[serde(default = "default_image_asset_type")]
    pub asset_type: String,
    pub asset_name: String,
}

/// The HTML `img` loading policy. Only the foreground image uses this hint.
#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ImageLoading {
    Lazy,
    #[default]
    #[serde(other)]
    Eager,
}

/// A host-resolved playback request. The host owns the decoder and its lifetime.
#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceMedia {
    pub asset_type: String,
    pub asset_name: String,
    #[serde(default, skip_serializing_if = "is_false")]
    pub autoplay: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub looped: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub muted: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub volume: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playback_rate: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub object_fit: Option<super::UiSurfaceObjectFitProjection>,
}

impl UiSurfaceMedia {
    pub fn new(asset_type: impl Into<String>, asset_name: impl Into<String>) -> Self {
        Self {
            asset_type: asset_type.into(),
            asset_name: asset_name.into(),
            autoplay: false,
            looped: false,
            muted: false,
            volume: None,
            playback_rate: None,
            object_fit: None,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum UiSurfacePseudoStateProjection {
    Active,
    Focus,
    FocusVisible,
    Hover,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceNodeStateProjection {
    pub bounds: UiSurfaceNodeRect,
    #[serde(default)]
    pub style: UiSurfaceResolvedStyle,
    /// Replaces the node's `animations` in this state. Entries that keep their
    /// name keep running. `None` leaves the node's own list.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub animations: Option<Vec<UiSurfaceAnimationProjection>>,
}

/// Return whether an asset reference path points to an SVG or compressed SVGZ file,
/// ignoring any trailing `?query` or `#fragment` suffix.
pub fn is_svg_asset_name(asset_name: &str) -> bool {
    let bytes = asset_name
        .split(['?', '#'])
        .next()
        .unwrap_or(asset_name)
        .trim()
        .as_bytes();
    (bytes.len() >= 4 && bytes[bytes.len() - 4..].eq_ignore_ascii_case(b".svg"))
        || (bytes.len() >= 5 && bytes[bytes.len() - 5..].eq_ignore_ascii_case(b".svgz"))
}

impl UiSurfaceImageProjection {
    pub fn new(asset_name: impl Into<String>) -> Self {
        Self {
            asset_type: "images".to_string(),
            asset_name: asset_name.into(),
        }
    }

    /// Whether this image reference targets an `.svg` or `.svgz` vector asset.
    pub fn is_svg(&self) -> bool {
        is_svg_asset_name(&self.asset_name)
    }
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceEmbedProjection {
    #[serde(rename = "type", default, skip_serializing_if = "Option::is_none")]
    pub embed_type: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub src: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub props: BTreeMap<String, serde_json::Value>,
}

impl UiSurfaceEmbedProjection {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn typed(embed_type: impl Into<String>) -> Self {
        Self {
            embed_type: Some(embed_type.into()),
            ..Self::default()
        }
    }

    pub fn with_type(mut self, embed_type: impl Into<String>) -> Self {
        self.embed_type = Some(embed_type.into());
        self
    }

    pub fn with_src(mut self, src: impl Into<String>) -> Self {
        self.src = Some(src.into());
        self
    }

    pub fn prop(mut self, key: impl Into<String>, value: impl Into<serde_json::Value>) -> Self {
        self.props.insert(key.into(), value.into());
        self
    }
}

/// How the rows of a table are sorted by a column.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum UiSurfaceSortProjection {
    Ascending,
    Descending,
    Other,
}

/// How a `position: sticky` node follows its viewport, the nearest `Scroll`
/// around it. `bounds` stays its place in the layout. See
/// [`sticky_shift`](crate::sticky_shift).
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceStickyProjection {
    /// The least distance of `bounds` from this edge of the viewport's content
    /// box, in pixels.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub top: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub right: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bottom: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub left: Option<f64>,
    /// Where the box may move, in the coordinates of `bounds`.
    pub within: UiSurfaceNodeRect,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceAccessibilityProjection {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pressed: Option<bool>,
    /// Whether what this node opens, such as a menu, is shown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expanded: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selected: Option<bool>,
    /// A heading's level. Headings without one are level 2.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level: Option<u32>,
    /// How a table is sorted by this column header.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sort: Option<UiSurfaceSortProjection>,
    /// All rows of a table that shows only some of them, header rows included.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub row_count: Option<u32>,
    /// The place of a row among them, from 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub row_index: Option<u32>,
    /// One-based position in a partially mounted list.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pos_in_set: Option<u32>,
    /// Total number of items including unmounted items.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub set_size: Option<u32>,
    /// The columns a table cell covers, when more than one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub col_span: Option<u16>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub disabled: bool,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceNodeProjection {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accessibility: Option<UiSurfaceAccessibilityProjection>,
    #[serde(default)]
    pub kind: UiSurfaceNodeKind,
    #[serde(default = "default_true")]
    pub visible: bool,
    #[serde(default, skip_serializing_if = "is_false")]
    pub clip_children: bool,
    #[serde(default)]
    pub bounds: UiSurfaceNodeRect,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sticky: Option<Box<UiSurfaceStickyProjection>>,
    #[serde(default, skip_serializing_if = "is_zero_index")]
    pub z_index: i32,
    #[serde(default, skip_serializing_if = "is_false")]
    pub stacking_context: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub shaders: Vec<crate::LayerShader>,
    #[serde(default = "default_one_f32")]
    pub opacity: f32,
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub scroll_offset_x: f64,
    #[serde(default, skip_serializing_if = "is_zero_f64")]
    pub scroll_offset_y: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// The parts of `text` when they differ in style or are links. Joined
    /// together they are `text`. See [`text_layout`](Self::text_layout).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub runs: Vec<UiSurfaceTextRunProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image: Option<UiSurfaceImageProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub image_loading: Option<ImageLoading>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub audio: Option<UiSurfaceMedia>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub video: Option<UiSurfaceMedia>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub intent: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lifecycle: Option<Box<crate::lifecycle::LifecycleBindings>>,
    /// Keyboard, pointer, scroll and focus intents beyond activation.
    #[serde(
        default,
        skip_serializing_if = "super::UiSurfaceEventsProjection::is_empty"
    )]
    pub events: super::UiSurfaceEventsProjection,
    /// How the node is dragged. See [`crate::pointer`].
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub drag: Option<Box<super::UiSurfaceDragProjection>>,
    /// Omit this node from pointer hit testing. Children keep their own targets.
    #[serde(default, skip_serializing_if = "is_false")]
    pub pointer_events_none: bool,
    /// Take focus when the node is first shown. See [`crate::focus`].
    #[serde(default, skip_serializing_if = "is_false")]
    pub auto_focus: bool,
    /// Keep focus inside this container while it is shown. See [`crate::focus`].
    #[serde(default, skip_serializing_if = "is_false")]
    pub modal: bool,
    /// A label's target, like `<label for>`. Activating the label activates or
    /// focuses the node with this id.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label_for: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub control: Option<UiSurfaceControlProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub canvas: Option<super::UiSurfaceCanvasProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub embed: Option<UiSurfaceEmbedProjection>,
    /// An ARIA role, or a `ui-*` paint hint that only the host reads.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(default)]
    pub style: UiSurfaceResolvedStyle,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub state_styles: BTreeMap<UiSurfacePseudoStateProjection, UiSurfaceNodeStateProjection>,
    /// Run by the host's clock. See [`crate::motion`].
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub animations: Vec<UiSurfaceAnimationProjection>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub transitions: Vec<UiSurfaceTransitionProjection>,
    #[serde(default, skip_serializing_if = "PackageProvenance::is_empty")]
    pub provenance: PackageProvenance,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub children: Vec<UiSurfaceNodeProjection>,
}

/// A part of a paragraph. A run with an `intent` is a link: hosts give it focus
/// after its node and send the intent on a click or Enter.
#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiSurfaceTextRunProjection {
    pub text: String,
    /// What the span sets. Everything else comes from the node's style.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub style: Option<UiSurfaceTextRunStyle>,
    /// Unique among the nodes and runs of the surface. Present on links and on
    /// spans the author named.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    /// `button` for a link that acts like one. A run with an intent is
    /// otherwise a `link`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub intent: Option<UiIntentProjection>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub accessibility: Option<UiSurfaceAccessibilityProjection>,
    /// Colors and decoration laid over `style`, which never change the layout.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub state_styles: BTreeMap<UiSurfacePseudoStateProjection, UiSurfaceTextRunStyle>,
}

impl UiSurfaceTextRunProjection {
    pub fn new(text: impl Into<String>) -> Self {
        Self {
            text: text.into(),
            ..Self::default()
        }
    }

    /// Whether this run is only text, painted like the text around it.
    pub(crate) fn is_plain(&self) -> bool {
        self.style.is_none()
            && self.id.is_none()
            && self.role.is_none()
            && self.intent.is_none()
            && self.accessibility.is_none()
            && self.state_styles.is_empty()
    }
}

impl UiSurfaceNodeRect {
    pub fn inset(self, left: f64, top: f64, right: f64, bottom: f64) -> Self {
        Self {
            x: self.x + left,
            y: self.y + top,
            width: (self.width - left - right).max(0.0),
            height: (self.height - top - bottom).max(0.0),
        }
    }
}

fn is_zero_index(value: &i32) -> bool {
    *value == 0
}

impl UiSurfaceNodeProjection {
    pub fn new(id: impl Into<String>, kind: UiSurfaceNodeKind, bounds: UiSurfaceNodeRect) -> Self {
        Self {
            id: id.into(),
            accessibility: None,
            kind,
            visible: true,
            clip_children: false,
            bounds,
            sticky: None,
            z_index: 0,
            stacking_context: false,
            shaders: Vec::new(),
            opacity: 1.0,
            scroll_offset_x: 0.0,
            scroll_offset_y: 0.0,
            text: None,
            runs: Vec::new(),
            image: None,
            image_loading: None,
            video: None,
            audio: None,
            intent: None,
            lifecycle: None,
            events: Default::default(),
            drag: None,
            pointer_events_none: false,
            auto_focus: false,
            modal: false,
            label_for: None,
            control: None,
            canvas: None,
            embed: None,
            role: None,
            style: UiSurfaceResolvedStyle::default(),
            state_styles: BTreeMap::new(),
            animations: Vec::new(),
            transitions: Vec::new(),
            provenance: PackageProvenance::default(),
            children: Vec::new(),
        }
    }

    /// The border box before `scale`, in the coordinates of the children's
    /// `bounds`. It shares its top-left corner with `bounds`.
    pub fn layout_box(&self) -> UiSurfaceNodeRect {
        self.bounds.unscaled(self.style.painted_scale())
    }

    /// The padding edge clips overflow and establishes the containing block.
    /// Like the children's `bounds`, it is before this node's `scale`.
    pub fn padding_box(&self) -> UiSurfaceNodeRect {
        self.style.padding_box(self.layout_box())
    }

    /// Where text and media go, in the same coordinates as [`padding_box`](Self::padding_box).
    pub fn content_box(&self) -> UiSurfaceNodeRect {
        self.style.content_box(self.layout_box())
    }

    /// The text a host paints for this node and whether it is a text field's
    /// placeholder, which hosts paint in a muted color. An empty field shows
    /// its placeholder and a password hides its text; the host draws the caret.
    pub fn painted_text(&self) -> Option<(Cow<'_, str>, bool)> {
        let text = match &self.control {
            Some(UiSurfaceControlProjection::TextField {
                value, placeholder, ..
            }) if value.is_empty() => return placeholder.as_deref().map(|p| (p.into(), true)),
            Some(field @ UiSurfaceControlProjection::TextField { value, .. }) => {
                field.field_text(value)
            }
            _ => self.text.as_deref()?.into(),
        };
        (!text.is_empty()).then_some((text, false))
    }

    pub fn with_shader(mut self, shader: crate::LayerShader) -> Self {
        self.shaders.push(shader);
        self
    }

    pub fn with_z_index(mut self, z_index: i32) -> Self {
        self.z_index = z_index;
        self.stacking_context = z_index == 0;
        self
    }

    pub fn audio(id: impl Into<String>, media: UiSurfaceMedia) -> Self {
        Self {
            audio: Some(media),
            ..Self::new(id, UiSurfaceNodeKind::Audio, Default::default())
        }
    }

    pub fn video(id: impl Into<String>, bounds: UiSurfaceNodeRect, media: UiSurfaceMedia) -> Self {
        Self {
            video: Some(media),
            ..Self::new(id, UiSurfaceNodeKind::Video, bounds)
        }
    }

    pub fn with_text(mut self, text: impl Into<String>) -> Self {
        self.text = Some(text.into());
        self
    }

    pub fn with_image(mut self, image: UiSurfaceImageProjection) -> Self {
        self.image = Some(image);
        self
    }

    pub fn with_canvas(mut self, canvas: super::UiSurfaceCanvasProjection) -> Self {
        self.canvas = Some(canvas);
        self
    }

    pub fn with_embed(mut self, embed: UiSurfaceEmbedProjection) -> Self {
        self.embed = Some(embed);
        self
    }

    pub fn with_intent(mut self, intent: UiIntentProjection) -> Self {
        self.intent = Some(intent);
        self
    }

    pub fn with_style(mut self, style: UiSurfaceResolvedStyle) -> Self {
        self.style = style;
        self
    }

    pub fn with_children(mut self, children: Vec<UiSurfaceNodeProjection>) -> Self {
        self.children = children;
        self
    }
}
