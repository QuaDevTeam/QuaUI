//! Element constructors and modifiers for the most common authoring operations.
use super::{Element, Kind};
use crate::{
    Actions, LayerShader, UiIntentProjection, UiSurfaceBorderStyleProjection,
    UiSurfaceImageProjection, UiSurfaceMedia,
};
use taffy::prelude::*;

/// A plain block box.
pub fn div(id: impl Into<String>) -> Element {
    Element::new(id, Kind::Box)
}

pub fn panel(id: impl Into<String>) -> Element {
    Element::new(id, Kind::Panel)
}

pub fn row(id: impl Into<String>) -> Element {
    Element::new(id, Kind::Row)
}

pub fn column(id: impl Into<String>) -> Element {
    Element::new(id, Kind::Column)
}

pub fn grid(id: impl Into<String>) -> Element {
    Element::new(id, Kind::Grid)
}

pub fn text(id: impl Into<String>, value: impl Into<String>) -> Element {
    let mut element = Element::new(id, Kind::Text);
    element.node.text = Some(value.into());
    element
}

pub fn button(id: impl Into<String>, label: impl Into<String>) -> Element {
    let mut element = Element::new(id, Kind::Button);
    element.node.text = Some(label.into());
    element
}

pub fn image(id: impl Into<String>, asset: impl Into<String>) -> Element {
    let mut element = Element::new(id, Kind::Image);
    element.node.image = Some(UiSurfaceImageProjection::new(asset));
    element
}

/// A simple asset name, or a playback request with host-specific options and asset type.
pub trait MediaSource {
    fn into_media(self, default_asset_type: &str) -> UiSurfaceMedia;
}

impl<T: Into<String>> MediaSource for T {
    fn into_media(self, default_asset_type: &str) -> UiSurfaceMedia {
        UiSurfaceMedia::new(default_asset_type, self)
    }
}

impl MediaSource for UiSurfaceMedia {
    fn into_media(self, _: &str) -> UiSurfaceMedia {
        self
    }
}

pub fn audio(id: impl Into<String>, source: impl MediaSource) -> Element {
    let mut element = Element::new(id, Kind::Audio);
    element.node.audio = Some(source.into_media("audio"));
    element
}

pub fn video(id: impl Into<String>, source: impl MediaSource) -> Element {
    let mut element = Element::new(id, Kind::Video);
    element.node.video = Some(source.into_media("video"));
    element
}

impl Element {
    pub fn child(mut self, child: Element) -> Self {
        self.children.push(child);
        self
    }

    /// Append elements in iteration order, including any children already added.
    pub fn children(mut self, children: impl IntoIterator<Item = Element>) -> Self {
        self.children.extend(children);
        self
    }

    pub fn width(mut self, width: f32) -> Self {
        self.layout.size.width = length(width);
        self
    }

    pub fn height(mut self, height: f32) -> Self {
        self.layout.size.height = length(height);
        self
    }

    /// Width and height in logical pixels, using CSS content-box sizing by default.
    pub fn size(self, width: f32, height: f32) -> Self {
        self.width(width).height(height)
    }

    pub fn border_box(mut self) -> Self {
        self.layout.box_sizing = BoxSizing::BorderBox;
        self
    }

    pub fn padding(mut self, inset: f32) -> Self {
        self.layout.padding = length(inset);
        self
    }

    pub fn gap(mut self, gap: f32) -> Self {
        self.layout.gap = length(gap);
        self
    }

    /// Center the children on both axes of a flex container.
    pub fn center(mut self) -> Self {
        self.layout.justify_content = Some(JustifyContent::Center);
        self.layout.align_items = Some(AlignItems::Center);
        self
    }

    /// Position the top left corner relative to the containing padding box.
    pub fn absolute(mut self, left: f32, top: f32) -> Self {
        self.layout.position = Position::Absolute;
        self.layout.inset.left = length(left);
        self.layout.inset.top = length(top);
        self
    }

    pub fn bg(mut self, color: impl Into<String>) -> Self {
        self.node.style = self.node.style.bg(color);
        self
    }

    pub fn color(mut self, color: impl Into<String>) -> Self {
        self.node.style = self.node.style.color(color);
        self
    }

    pub fn font_size(mut self, size: f64) -> Self {
        self.node.style = self.node.style.font_size(size);
        self
    }

    pub fn rounded(mut self, radius: f64) -> Self {
        self.node.style = self.node.style.rounded(radius);
        self
    }

    /// Set a solid border on all four edges.
    pub fn border(mut self, width: f32) -> Self {
        self.layout.border = length(width);
        self.node.style.border_style = Some(UiSurfaceBorderStyleProjection::Solid);
        self.node.style.border_width = Some(width.into());
        self
    }

    pub fn border_color(mut self, color: impl Into<String>) -> Self {
        self.node.style = self.node.style.border_color(color);
        self
    }

    pub fn opacity(mut self, opacity: f32) -> Self {
        self.node.style = self.node.style.opacity(opacity);
        self
    }

    pub fn disabled(mut self, disabled: bool) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .disabled = disabled;
        self
    }

    pub fn z_index(mut self, level: i32) -> Self {
        self.node = self.node.with_z_index(level);
        self
    }

    pub fn shader(mut self, shader: LayerShader) -> Self {
        self.node = self.node.with_shader(shader);
        self
    }

    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .label = Some(label.into());
        self
    }

    /// Bind a local callback using the element ID as its action name.
    /// The application owns the binding and dispatches intents after input.
    pub fn on_click_with<'a>(
        mut self,
        actions: &mut Actions<'a>,
        mut handler: impl FnMut() + 'a,
    ) -> Self {
        self.node.intent = Some(actions.bind(self.node.id.as_str(), move |_| handler()));
        self
    }

    /// A string emits a `ui/intent` action. Pass a full intent to include metadata.
    pub fn on_click(mut self, intent: impl Into<UiIntentProjection>) -> Self {
        self.node.intent = Some(intent.into());
        self
    }
}
