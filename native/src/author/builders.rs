//! Element constructors and layout, identity and interaction modifiers.
use super::{
    content::caption, DefiniteLength, Element, GridTrack, IntoContent, IntoElement, Kind, Length,
    Pixels,
};
use crate::{
    Actions, ImageLoading, LayerShader, UiIntentProjection, UiSurfaceBorderStyleProjection,
    UiSurfaceControlProjection, UiSurfaceEmbedProjection, UiSurfaceImageProjection, UiSurfaceMedia,
    UiSurfaceTextFieldType,
};
use taffy::prelude::*;
use taffy::style::{CheapCloneStr, RepetitionCount};
use taffy::style_helpers::evenly_sized_tracks;

// Signed 16-bit grid lines start at one. Also used by Table and the TSX compiler.
pub(super) const MAX_GRID_TRACKS: u16 = i16::MAX as u16 - 1;

fn append_track<S: CheapCloneStr>(
    tracks: &mut Vec<GridTemplateComponent<S>>,
    track: impl Into<GridTrack>,
) {
    // grid_cols/grid_rows create one repeat, subsequent appends are singles.
    let mut count = tracks.len();
    if let Some(GridTemplateComponent::Repeat(repeat)) = tracks.first() {
        if let RepetitionCount::Count(n) = repeat.count {
            count = count - 1 + usize::from(n);
        }
    }
    if count < usize::from(MAX_GRID_TRACKS) {
        tracks.push(track.into().0.into());
    }
}

/// A plain block box. Call `flex`, `flex_row` or `flex_col` to lay out its children.
pub fn div() -> Element {
    Element::new(Kind::Box)
}

pub fn panel() -> Element {
    Element::new(Kind::Panel)
}

/// A horizontal flex container.
pub fn row() -> Element {
    Element::new(Kind::Row)
}

/// A vertical flex container.
pub fn column() -> Element {
    Element::new(Kind::Column)
}

/// A clipping viewport whose host owns the scroll position. Place content
/// with `absolute()` and set an initial offset with `scroll_y`.
pub fn scroll() -> Element {
    Element::new(Kind::Scroll)
}

/// A grid container. Set its tracks with `grid_cols` and `grid_rows`.
pub fn grid() -> Element {
    Element::new(Kind::Grid)
}

pub fn text(value: impl Into<String>) -> Element {
    let mut element = Element::new(Kind::Text);
    element.node.text = Some(value.into());
    element
}

/// Part of a sentence with its own style, as TSX `<Span>`. Add it to a text with
/// [`Element::span`]. With [`on_click`](Element::on_click) it is a link.
///
/// ```
/// use quaui::prelude::*;
/// let saved = text("Saved to ").span(span("Desktop").underline().on_click("open-folder")).span(".");
/// ```
///
/// A span takes a font, color, background, letter spacing, line height and
/// decoration from [`Styled`](super::Styled). Its box properties are ignored.
pub fn span(value: impl Into<String>) -> Element {
    text(value).kind_named("Span")
}

/// A button with a text caption or a custom element such as `button(image("save.png"))`.
pub fn button(content: impl IntoContent) -> Element {
    caption(Kind::Button, content)
}

/// A file chooser styled like any other button. Give icon buttons an accessible name.
pub fn file_picker(content: impl IntoContent) -> Element {
    let mut element = button(content).kind_named("FilePicker");
    element.node.control = Some(UiSurfaceControlProjection::File {
        accept: None,
        multiple: false,
        change: None,
        cancel: None,
    });
    element
}

impl Element {
    /// Comma-separated extension or MIME hints for a [file picker](file_picker).
    pub fn accept(mut self, types: impl AsRef<str>) -> Self {
        if let Some(UiSurfaceControlProjection::File { accept, .. }) = &mut self.node.control {
            let types = types.as_ref().trim();
            *accept = (!types.is_empty()).then(|| types.to_owned());
        }
        self
    }

    /// Let the user choose more than one file at a time.
    pub fn multiple(mut self, enabled: bool) -> Self {
        if let Some(UiSurfaceControlProjection::File { multiple, .. }) = &mut self.node.control {
            *multiple = enabled;
        }
        self
    }

    /// Report cancellation without changing the previous selection.
    pub fn on_cancel(mut self, intent: impl Into<UiIntentProjection>) -> Self {
        if let Some(UiSurfaceControlProjection::File { cancel, .. }) = &mut self.node.control {
            *cancel = Some(intent.into());
        }
        self
    }
}

/// A single-line text entry showing `value` from application state. Update
/// the state from [`on_change`](Element::on_change), whose intent carries the
/// edited text in [`Intent::value`](crate::UiIntentProjection::value).
pub fn text_field(value: impl Into<String>) -> Element {
    text_entry(Kind::TextField, value.into(), false)
}

/// A multi-line text entry, like `<textarea>`. Enter inserts a line break and
/// [`on_change`](Element::on_change) reports each edit.
pub fn text_area(value: impl Into<String>) -> Element {
    text_entry(Kind::TextArea, value.into(), true)
}

fn text_entry(kind: Kind, value: String, multiline: bool) -> Element {
    let mut element = Element::new(kind);
    element.node.control = Some(UiSurfaceControlProjection::TextField {
        value,
        placeholder: None,
        input_type: UiSurfaceTextFieldType::Text,
        read_only: false,
        min: None,
        max: None,
        step: None,
        max_length: None,
        multiline,
        change: None,
        submit: None,
    });
    element
}

/// A checkbox showing `checked` from application state, like
/// `<input type="checkbox">`. Style it as any box: the check mark is painted in
/// `text_color` inside the content box, so padding sizes it, and
/// [`checked`](Element::checked) restyles the checked state.
pub fn checkbox(checked: bool) -> Element {
    let mut element = Element::new(Kind::Checkbox);
    element.node.control = Some(UiSurfaceControlProjection::Checkbox {
        checked,
        indeterminate: false,
        change: None,
    });
    element
}

/// A radio button showing `checked` from application state, like
/// `<input type="radio">`. Group radios with [`name`](Element::name). A checked
/// radio paints a dot in `text_color` filling its content box.
pub fn radio(checked: bool) -> Element {
    let mut element = Element::new(Kind::Radio);
    element.node.control = Some(UiSurfaceControlProjection::Radio {
        checked,
        name: None,
        change: None,
    });
    element
}

/// A progress bar, like `<progress>`, filling `value / max` of its content box
/// in `text_color`. Use [`indeterminate`](Element::indeterminate) when the
/// amount is unknown.
pub fn progress(value: impl Into<f64>, max: impl Into<f64>) -> Element {
    let max = Some(max.into()).filter(|max| *max > 0.0 && max.is_finite());
    let mut element = Element::new(Kind::Progress);
    element.node.control = Some(UiSurfaceControlProjection::Progress {
        value: Some(value.into()).filter(|value| value.is_finite()),
        max: max.unwrap_or(1.0),
    });
    element
}

/// Text or custom content that activates or focuses the control named by
/// [`for_id`](Element::for_id).
pub fn label(content: impl IntoContent) -> Element {
    caption(Kind::Label, content)
}

/// An image resolved by the host from its asset name.
pub fn image(asset: impl Into<String>) -> Element {
    let mut element = Element::new(Kind::Image);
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

/// A host-owned audio player. Give it an `id` so the host keeps the same player across updates.
pub fn audio(source: impl MediaSource) -> Element {
    let mut element = Element::new(Kind::Audio);
    element.node.audio = Some(source.into_media("audio"));
    element
}

/// A host-owned video player. Give it an `id` so the host keeps the same player across updates.
pub fn video(source: impl MediaSource) -> Element {
    let mut element = Element::new(Kind::Video);
    element.node.video = Some(source.into_media("video"));
    element
}

/// An embedded surface box backed by any host target, texture, or presenter bound by `id`, `src`, or `type`.
pub fn embed() -> Element {
    let mut element = Element::new(Kind::Embed);
    element.node.embed = Some(UiSurfaceEmbedProjection::new());
    element
}

/// Identity, structure and interaction.
impl Element {
    /// Set the loading policy of an image, like `<img loading="lazy">`.
    pub fn loading(mut self, loading: ImageLoading) -> Self {
        if self.node.kind == Kind::Image {
            self.node.image_loading = Some(loading);
        }
        self
    }

    /// A stable id, unique within the surface. Hosts keep focus, players and
    /// other transient state for an id across updates.
    pub fn id(mut self, id: impl Into<String>) -> Self {
        self.node.id = id.into();
        self
    }

    /// Identify one item of a list as `Kind:key`, like a JSX `key`.
    pub fn key(self, key: impl std::fmt::Display) -> Self {
        let id = format!("{}:{key}", self.kind_name());
        self.id(id)
    }

    /// Continue the sentence of a text, button or label with a [`span`] or a
    /// plain string. A button or label is one target, so its spans have no
    /// click of their own.
    pub fn span(mut self, span: impl IntoElement) -> Self {
        self.spans.push(span.into_element());
        self
    }

    /// Append an element or a string, which becomes a text element.
    pub fn child(mut self, child: impl IntoElement) -> Self {
        self.children.push(child.into_element());
        self
    }

    /// Append elements or strings in iteration order.
    pub fn children<I>(mut self, children: I) -> Self
    where
        I: IntoIterator,
        I::Item: IntoElement,
    {
        self.children
            .extend(children.into_iter().map(IntoElement::into_element));
        self
    }

    /// A string emits a `ui/intent` action. Pass `action(name).param(..)` to add parameters.
    pub fn on_click(mut self, intent: impl Into<UiIntentProjection>) -> Self {
        self.node.intent = Some(intent.into());
        self
    }

    /// Bind a local callback, named by the element id. An element without an id
    /// receives one from `actions`. The application dispatches intents after input.
    pub fn on_click_with<'a>(
        mut self,
        actions: &mut Actions<'a>,
        mut handler: impl FnMut() + 'a,
    ) -> Self {
        if self.node.id.is_empty() {
            self.node.id = actions.next_name();
        }
        self.node.intent = Some(actions.bind(self.node.id.as_str(), move |_| handler()));
        self
    }

    /// Report a toggle button's state to assistive technology, as `aria-pressed`.
    pub fn pressed(mut self, pressed: bool) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .pressed = Some(pressed);
        self
    }

    /// Whether what this element opens, such as a menu, is shown, as `aria-expanded`.
    pub fn expanded(mut self, expanded: bool) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .expanded = Some(expanded);
        self
    }

    /// Whether this tab, option, row or cell is the selected one, as `aria-selected`.
    pub fn selected(mut self, selected: bool) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .selected = Some(selected);
        self
    }

    /// The level of a `heading` role, from 1, as `aria-level`. Defaults to 2.
    pub fn level(mut self, level: u32) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .level = (level > 0).then_some(level);
        self
    }

    /// Keep the layout but skip activation and interactive styles.
    pub fn disabled(mut self, disabled: bool) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .disabled = disabled;
        self
    }

    /// The accessible name, such as the alternative text of an image.
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.node
            .accessibility
            .get_or_insert_with(Default::default)
            .label = Some(label.into());
        self
    }

    /// The vertical scroll offset a host applies to a [`scroll`] viewport.
    pub fn scroll_y(mut self, offset: impl Into<f64>) -> Self {
        self.node.scroll_offset_y = offset.into();
        self
    }

    /// The horizontal scroll offset a host applies to a [`scroll`] viewport.
    pub fn scroll_x(mut self, offset: impl Into<f64>) -> Self {
        self.node.scroll_offset_x = offset.into();
        self
    }

    /// A CSS stack level. `z_index(0)` explicitly creates a stacking context.
    pub fn z_index(mut self, level: i32) -> Self {
        self.node = self.node.with_z_index(level);
        self
    }

    pub fn shader(mut self, shader: LayerShader) -> Self {
        self.node = self.node.with_shader(shader);
        self
    }

    /// Set the presenter type on an `Embed` element's projection payload.
    pub fn embed_type(mut self, embed_type: impl Into<String>) -> Self {
        self.node
            .embed
            .get_or_insert_with(UiSurfaceEmbedProjection::new)
            .embed_type = Some(embed_type.into());
        self
    }

    /// Set the asset or target source on an `Embed` element's projection payload.
    pub fn embed_src(mut self, src: impl Into<String>) -> Self {
        self.node
            .embed
            .get_or_insert_with(UiSurfaceEmbedProjection::new)
            .src = Some(src.into());
        self
    }

    /// Attach or update a JSON property on an `Embed` element's projection payload.
    pub fn embed_prop(
        mut self,
        key: impl Into<String>,
        value: impl Into<serde_json::Value>,
    ) -> Self {
        let embed = self
            .node
            .embed
            .get_or_insert_with(UiSurfaceEmbedProjection::new);
        embed.props.insert(key.into(), value.into());
        self
    }
}

/// Box layout. Numbers are logical pixels; `relative(0.5)` is 50% and `auto()` is CSS `auto`.
impl Element {
    pub fn w(mut self, width: impl Into<Length>) -> Self {
        self.layout.size.width = width.into().into();
        self
    }

    pub fn h(mut self, height: impl Into<Length>) -> Self {
        self.layout.size.height = height.into().into();
        self
    }

    pub fn size(self, width: impl Into<Length>, height: impl Into<Length>) -> Self {
        self.w(width).h(height)
    }

    pub fn w_full(self) -> Self {
        self.w(super::relative(1.0))
    }

    pub fn h_full(self) -> Self {
        self.h(super::relative(1.0))
    }

    pub fn size_full(self) -> Self {
        self.w_full().h_full()
    }

    pub fn min_w(mut self, width: impl Into<Length>) -> Self {
        self.layout.min_size.width = width.into().into();
        self
    }

    pub fn min_h(mut self, height: impl Into<Length>) -> Self {
        self.layout.min_size.height = height.into().into();
        self
    }

    pub fn max_w(mut self, width: impl Into<Length>) -> Self {
        self.layout.max_size.width = width.into().into();
        self
    }

    pub fn max_h(mut self, height: impl Into<Length>) -> Self {
        self.layout.max_size.height = height.into().into();
        self
    }

    /// Include padding and border in `w` and `h`. Elements use CSS content-box sizing by default.
    pub fn border_box(mut self) -> Self {
        self.layout.box_sizing = BoxSizing::BorderBox;
        self
    }

    /// Padding on all four edges (logical pixels or `relative(f)` percentage of parent width).
    pub fn p(self, inset: impl Into<DefiniteLength>) -> Self {
        let inset = inset.into();
        self.px(inset).py(inset)
    }

    /// Left and right padding.
    pub fn px(self, inset: impl Into<DefiniteLength>) -> Self {
        let inset = inset.into();
        self.pl(inset).pr(inset)
    }

    /// Top and bottom padding.
    pub fn py(self, inset: impl Into<DefiniteLength>) -> Self {
        let inset = inset.into();
        self.pt(inset).pb(inset)
    }

    pub fn pt(mut self, inset: impl Into<DefiniteLength>) -> Self {
        self.layout.padding.top = inset.into().into();
        self
    }

    pub fn pr(mut self, inset: impl Into<DefiniteLength>) -> Self {
        self.layout.padding.right = inset.into().into();
        self
    }

    pub fn pb(mut self, inset: impl Into<DefiniteLength>) -> Self {
        self.layout.padding.bottom = inset.into().into();
        self
    }

    pub fn pl(mut self, inset: impl Into<DefiniteLength>) -> Self {
        self.layout.padding.left = inset.into().into();
        self
    }

    /// Margin on all four edges. `mx(auto())` centers a sized block horizontally.
    pub fn m(self, margin: impl Into<Length>) -> Self {
        let margin = margin.into();
        self.mx(margin).my(margin)
    }

    pub fn mx(self, margin: impl Into<Length>) -> Self {
        let margin = margin.into();
        self.ml(margin).mr(margin)
    }

    pub fn my(self, margin: impl Into<Length>) -> Self {
        let margin = margin.into();
        self.mt(margin).mb(margin)
    }

    pub fn mt(mut self, margin: impl Into<Length>) -> Self {
        self.layout.margin.top = margin.into().into();
        self
    }

    pub fn mr(mut self, margin: impl Into<Length>) -> Self {
        self.layout.margin.right = margin.into().into();
        self
    }

    pub fn mb(mut self, margin: impl Into<Length>) -> Self {
        self.layout.margin.bottom = margin.into().into();
        self
    }

    pub fn ml(mut self, margin: impl Into<Length>) -> Self {
        self.layout.margin.left = margin.into().into();
        self
    }

    /// A solid border of the same width on all four edges.
    pub fn border(mut self, width: impl Into<f64>) -> Self {
        let width = width.into();
        self.layout.border = length(width as f32);
        self.node.style.border_style = Some(UiSurfaceBorderStyleProjection::Solid);
        self.node.style.border_width = Some(width);
        self
    }

    /// Space between adjacent flex items or grid tracks on both axes.
    pub fn gap(self, gap: impl Into<Pixels>) -> Self {
        let gap = gap.into();
        self.gap_x(gap).gap_y(gap)
    }

    /// Space between columns.
    pub fn gap_x(mut self, gap: impl Into<Pixels>) -> Self {
        self.layout.gap.width = gap.into().into();
        self
    }

    /// Space between rows.
    pub fn gap_y(mut self, gap: impl Into<Pixels>) -> Self {
        self.layout.gap.height = gap.into().into();
        self
    }
}

/// Flex, grid and positioning.
impl Element {
    /// Lay out children vertically as CSS blocks (`display: block`).
    pub fn block(mut self) -> Self {
        self.layout.display = Display::Block;
        self
    }

    /// Lay out children with CSS Grid (`display: grid`).
    pub fn grid_display(mut self) -> Self {
        self.layout.display = Display::Grid;
        self
    }

    /// Preferred width-to-height ratio (`width / height`), as CSS `aspect-ratio`.
    pub fn aspect_ratio(mut self, ratio: impl Into<f64>) -> Self {
        let r = ratio.into();
        if r.is_finite() && r > 0.0 {
            self.layout.aspect_ratio = Some(r as f32);
        }
        self
    }

    /// Lay out children with flexbox, in a row unless `flex_col` is set.
    pub fn flex(mut self) -> Self {
        self.layout.display = Display::Flex;
        self
    }

    pub fn flex_row(mut self) -> Self {
        self.layout.flex_direction = FlexDirection::Row;
        self.flex()
    }

    pub fn flex_row_reverse(mut self) -> Self {
        self.layout.flex_direction = FlexDirection::RowReverse;
        self.flex()
    }

    pub fn flex_col(mut self) -> Self {
        self.layout.flex_direction = FlexDirection::Column;
        self.flex()
    }

    pub fn flex_col_reverse(mut self) -> Self {
        self.layout.flex_direction = FlexDirection::ColumnReverse;
        self.flex()
    }

    pub fn flex_nowrap(mut self) -> Self {
        self.layout.flex_wrap = FlexWrap::NoWrap;
        self
    }

    pub fn flex_wrap(mut self) -> Self {
        self.layout.flex_wrap = FlexWrap::Wrap;
        self
    }

    pub fn flex_wrap_reverse(mut self) -> Self {
        self.layout.flex_wrap = FlexWrap::WrapReverse;
        self
    }

    /// Grow and shrink from a zero basis, sharing the free space with other `flex_1` items.
    pub fn flex_1(mut self) -> Self {
        self.layout.flex_grow = 1.0;
        self.layout.flex_shrink = 1.0;
        self.layout.flex_basis = Dimension::percent(0.0);
        self
    }

    pub fn flex_grow(mut self) -> Self {
        self.layout.flex_grow = 1.0;
        self
    }

    /// CSS `flex-grow: n`: this item's share of free space.
    pub fn grow(mut self, factor: impl Into<f64>) -> Self {
        self.layout.flex_grow = factor.into().max(0.0) as f32;
        self
    }

    /// CSS `flex-shrink: n`: this item's share of overflow. Items shrink by 1 by default.
    pub fn shrink(mut self, factor: impl Into<f64>) -> Self {
        self.layout.flex_shrink = factor.into().max(0.0) as f32;
        self
    }

    /// CSS `flex: auto`: grow and shrink from the item's own size.
    pub fn flex_auto(mut self) -> Self {
        self.layout.flex_grow = 1.0;
        self.layout.flex_shrink = 1.0;
        self.layout.flex_basis = Dimension::auto();
        self
    }

    /// CSS `flex: none`: keep the item's own size.
    pub fn flex_none(mut self) -> Self {
        self.layout.flex_grow = 0.0;
        self.layout.flex_shrink = 0.0;
        self.layout.flex_basis = Dimension::auto();
        self
    }

    pub fn flex_shrink_0(mut self) -> Self {
        self.layout.flex_shrink = 0.0;
        self
    }

    /// The main-axis size before free space is shared, as CSS `flex-basis`.
    pub fn flex_basis(mut self, basis: impl Into<Length>) -> Self {
        self.layout.flex_basis = basis.into().into();
        self
    }

    /// Align this item to the start of the cross axis, as CSS `align-self`.
    pub fn self_start(mut self) -> Self {
        self.layout.align_self = Some(AlignSelf::FlexStart);
        self
    }

    pub fn self_center(mut self) -> Self {
        self.layout.align_self = Some(AlignSelf::Center);
        self
    }

    pub fn self_end(mut self) -> Self {
        self.layout.align_self = Some(AlignSelf::FlexEnd);
        self
    }

    /// Stretch this item across the cross axis when it has no size there (the default).
    pub fn self_stretch(mut self) -> Self {
        self.layout.align_self = Some(AlignSelf::Stretch);
        self
    }

    pub fn items_start(mut self) -> Self {
        self.layout.align_items = Some(AlignItems::FlexStart);
        self
    }

    pub fn items_center(mut self) -> Self {
        self.layout.align_items = Some(AlignItems::Center);
        self
    }

    pub fn items_end(mut self) -> Self {
        self.layout.align_items = Some(AlignItems::FlexEnd);
        self
    }

    /// Stretch children without a cross-axis size across each line (the default).
    pub fn items_stretch(mut self) -> Self {
        self.layout.align_items = Some(AlignItems::Stretch);
        self
    }

    pub fn justify_start(mut self) -> Self {
        self.layout.justify_content = Some(JustifyContent::FlexStart);
        self
    }

    pub fn justify_center(mut self) -> Self {
        self.layout.justify_content = Some(JustifyContent::Center);
        self
    }

    pub fn justify_end(mut self) -> Self {
        self.layout.justify_content = Some(JustifyContent::FlexEnd);
        self
    }

    pub fn justify_between(mut self) -> Self {
        self.layout.justify_content = Some(JustifyContent::SpaceBetween);
        self
    }

    pub fn justify_around(mut self) -> Self {
        self.layout.justify_content = Some(JustifyContent::SpaceAround);
        self
    }

    pub fn justify_evenly(mut self) -> Self {
        self.layout.justify_content = Some(JustifyContent::SpaceEvenly);
        self
    }

    pub fn content_start(mut self) -> Self {
        self.layout.align_content = Some(AlignContent::FlexStart);
        self
    }

    pub fn content_center(mut self) -> Self {
        self.layout.align_content = Some(AlignContent::Center);
        self
    }

    pub fn content_end(mut self) -> Self {
        self.layout.align_content = Some(AlignContent::FlexEnd);
        self
    }

    pub fn content_between(mut self) -> Self {
        self.layout.align_content = Some(AlignContent::SpaceBetween);
        self
    }

    pub fn content_around(mut self) -> Self {
        self.layout.align_content = Some(AlignContent::SpaceAround);
        self
    }

    pub fn content_evenly(mut self) -> Self {
        self.layout.align_content = Some(AlignContent::SpaceEvenly);
        self
    }

    pub fn content_stretch(mut self) -> Self {
        self.layout.align_content = Some(AlignContent::Stretch);
        self
    }

    pub fn justify_items_start(mut self) -> Self {
        self.layout.justify_items = Some(AlignItems::Start);
        self
    }

    pub fn justify_items_center(mut self) -> Self {
        self.layout.justify_items = Some(AlignItems::Center);
        self
    }

    pub fn justify_items_end(mut self) -> Self {
        self.layout.justify_items = Some(AlignItems::End);
        self
    }

    pub fn justify_items_stretch(mut self) -> Self {
        self.layout.justify_items = Some(AlignItems::Stretch);
        self
    }

    pub fn justify_self_start(mut self) -> Self {
        self.layout.justify_self = Some(AlignSelf::Start);
        self
    }

    pub fn justify_self_center(mut self) -> Self {
        self.layout.justify_self = Some(AlignSelf::Center);
        self
    }

    pub fn justify_self_end(mut self) -> Self {
        self.layout.justify_self = Some(AlignSelf::End);
        self
    }

    pub fn justify_self_stretch(mut self) -> Self {
        self.layout.justify_self = Some(AlignSelf::Stretch);
        self
    }

    /// Equal-width grid columns, up to 32,766 tracks per axis.
    pub fn grid_cols(mut self, count: u16) -> Self {
        self.layout.display = Display::Grid;
        self.layout.grid_template_columns = evenly_sized_tracks(count.min(MAX_GRID_TRACKS));
        self
    }

    /// Equal-height grid rows, up to 32,766 tracks per axis.
    pub fn grid_rows(mut self, count: u16) -> Self {
        self.layout.display = Display::Grid;
        self.layout.grid_template_rows = evenly_sized_tracks(count.min(MAX_GRID_TRACKS));
        self
    }

    /// Explicit CSS `grid-template-columns` track list.
    pub fn grid_template_cols<I, T>(mut self, tracks: I) -> Self
    where
        I: IntoIterator<Item = T>,
        T: Into<GridTrack>,
    {
        self.layout.display = Display::Grid;
        self.layout.grid_template_columns = tracks
            .into_iter()
            .take(usize::from(MAX_GRID_TRACKS))
            .map(|t| t.into().0.into())
            .collect();
        self
    }

    /// Append one column track to `grid-template-columns`.
    pub fn col_track(mut self, track: impl Into<GridTrack>) -> Self {
        self.layout.display = Display::Grid;
        append_track(&mut self.layout.grid_template_columns, track);
        self
    }

    /// Explicit CSS `grid-template-rows` track list.
    pub fn grid_template_rows<I, T>(mut self, tracks: I) -> Self
    where
        I: IntoIterator<Item = T>,
        T: Into<GridTrack>,
    {
        self.layout.display = Display::Grid;
        self.layout.grid_template_rows = tracks
            .into_iter()
            .take(usize::from(MAX_GRID_TRACKS))
            .map(|t| t.into().0.into())
            .collect();
        self
    }

    /// Append one row track to `grid-template-rows`.
    pub fn row_track(mut self, track: impl Into<GridTrack>) -> Self {
        self.layout.display = Display::Grid;
        append_track(&mut self.layout.grid_template_rows, track);
        self
    }

    /// CSS `grid-auto-columns` implicit column track size.
    pub fn grid_auto_cols(mut self, track: impl Into<GridTrack>) -> Self {
        self.layout.grid_auto_columns = vec![track.into().0];
        self
    }

    /// CSS `grid-auto-rows` implicit row track size.
    pub fn grid_auto_rows(mut self, track: impl Into<GridTrack>) -> Self {
        self.layout.grid_auto_rows = vec![track.into().0];
        self
    }

    pub fn grid_flow_row(mut self) -> Self {
        self.layout.grid_auto_flow = GridAutoFlow::Row;
        self
    }

    pub fn grid_flow_col(mut self) -> Self {
        self.layout.grid_auto_flow = GridAutoFlow::Column;
        self
    }

    pub fn grid_flow_row_dense(mut self) -> Self {
        self.layout.grid_auto_flow = GridAutoFlow::RowDense;
        self
    }

    pub fn grid_flow_col_dense(mut self) -> Self {
        self.layout.grid_auto_flow = GridAutoFlow::ColumnDense;
        self
    }

    /// Span `count` grid columns (`grid-column-end: span N`).
    pub fn col_span(mut self, count: u16) -> Self {
        self.layout.grid_column.end = taffy::style_helpers::span(count.min(MAX_GRID_TRACKS));
        self
    }

    /// Span `count` grid rows (`grid-row-end: span N`).
    pub fn row_span(mut self, count: u16) -> Self {
        self.layout.grid_row.end = taffy::style_helpers::span(count.min(MAX_GRID_TRACKS));
        self
    }

    pub fn col_start(mut self, grid_line: i16) -> Self {
        self.layout.grid_column.start = line(grid_line);
        self
    }

    pub fn col_end(mut self, grid_line: i16) -> Self {
        self.layout.grid_column.end = line(grid_line);
        self
    }

    /// CSS `grid-column: start / end` with explicit line numbers (negative counts from the end).
    pub fn grid_col(mut self, start_line: i16, end_line: i16) -> Self {
        self.layout.grid_column = taffy::Line {
            start: line(start_line),
            end: line(end_line),
        };
        self
    }

    pub fn row_start(mut self, grid_line: i16) -> Self {
        self.layout.grid_row.start = line(grid_line);
        self
    }

    pub fn row_end(mut self, grid_line: i16) -> Self {
        self.layout.grid_row.end = line(grid_line);
        self
    }

    /// CSS `grid-row: start / end` with explicit line numbers.
    pub fn grid_row(mut self, start_line: i16, end_line: i16) -> Self {
        self.layout.grid_row = taffy::Line {
            start: line(start_line),
            end: line(end_line),
        };
        self
    }

    pub fn relative(mut self) -> Self {
        self.layout.position = Position::Relative;
        self.unstick()
    }

    /// Remove from flow and place with `top`, `right`, `bottom` and `left`
    /// against the containing padding box.
    pub fn absolute(mut self) -> Self {
        self.layout.position = Position::Absolute;
        self.unstick()
    }

    pub fn top(mut self, offset: impl Into<Length>) -> Self {
        self.layout.inset.top = offset.into().into();
        self
    }

    pub fn right(mut self, offset: impl Into<Length>) -> Self {
        self.layout.inset.right = offset.into().into();
        self
    }

    pub fn bottom(mut self, offset: impl Into<Length>) -> Self {
        self.layout.inset.bottom = offset.into().into();
        self
    }

    pub fn left(mut self, offset: impl Into<Length>) -> Self {
        self.layout.inset.left = offset.into().into();
        self
    }

    /// The same offset on all four edges. `absolute().inset(0)` covers the containing block.
    pub fn inset(self, offset: impl Into<Length>) -> Self {
        let offset = offset.into();
        self.top(offset).right(offset).bottom(offset).left(offset)
    }

    /// Remove from layout and paint, as CSS `display: none`.
    pub fn hidden(mut self) -> Self {
        self.layout.display = Display::None;
        self
    }

    /// Keep the layout space but skip paint, as CSS `visibility: hidden`.
    pub fn invisible(mut self) -> Self {
        self.node.visible = false;
        self
    }

    /// Space this [`scroll`] keeps free at its edges when it brings an element
    /// into view, as CSS `scroll-padding`.
    pub fn scroll_p(self, inset: impl Into<f64>) -> Self {
        let inset = inset.into();
        self.scroll_px(inset).scroll_py(inset)
    }

    pub fn scroll_px(self, inset: impl Into<f64>) -> Self {
        let inset = inset.into();
        self.scroll_pl(inset).scroll_pr(inset)
    }

    pub fn scroll_py(self, inset: impl Into<f64>) -> Self {
        let inset = inset.into();
        self.scroll_pt(inset).scroll_pb(inset)
    }

    /// Space kept free at the top edge, such as the height of a sticky header.
    pub fn scroll_pt(mut self, inset: impl Into<f64>) -> Self {
        let padding = &mut self.node.style.scroll_padding;
        padding.get_or_insert_with(Default::default).top = inset.into();
        self
    }

    pub fn scroll_pr(mut self, inset: impl Into<f64>) -> Self {
        let padding = &mut self.node.style.scroll_padding;
        padding.get_or_insert_with(Default::default).right = inset.into();
        self
    }

    pub fn scroll_pb(mut self, inset: impl Into<f64>) -> Self {
        let padding = &mut self.node.style.scroll_padding;
        padding.get_or_insert_with(Default::default).bottom = inset.into();
        self
    }

    pub fn scroll_pl(mut self, inset: impl Into<f64>) -> Self {
        let padding = &mut self.node.style.scroll_padding;
        padding.get_or_insert_with(Default::default).left = inset.into();
        self
    }

    /// Clip descendants to the padding box.
    pub fn overflow_hidden(mut self) -> Self {
        self.node.clip_children = true;
        self
    }
}

/// Text field content and actions. These apply to elements made by [`text_field`].
impl Element {
    fn field(&mut self) -> Option<&mut UiSurfaceControlProjection> {
        self.node
            .control
            .as_mut()
            .filter(|control| matches!(control, UiSurfaceControlProjection::TextField { .. }))
    }

    /// Text shown while the field is empty.
    pub fn placeholder(mut self, text: impl Into<String>) -> Self {
        if let Some(UiSurfaceControlProjection::TextField { placeholder, .. }) = self.field() {
            *placeholder = Some(text.into());
        }
        self
    }

    /// What a [`text_field`] is for, as the TSX `type` prop: `InputType::Email`
    /// selects a keyboard. A text area ignores it.
    pub fn input_type(mut self, value: UiSurfaceTextFieldType) -> Self {
        if let Some(UiSurfaceControlProjection::TextField {
            input_type,
            multiline: false,
            ..
        }) = self.field()
        {
            *input_type = value;
        }
        self
    }

    /// Hide the text of a [`text_field`].
    pub fn password(self) -> Self {
        self.input_type(UiSurfaceTextFieldType::Password)
    }

    /// Show a [password](Self::password) as plain text while `visible` is true.
    /// Other field types ignore this modifier.
    pub fn password_visible(mut self, visible: bool) -> Self {
        self.password_visible = visible;
        self
    }

    pub(super) fn reveal_password(&mut self) {
        if let Some(UiSurfaceControlProjection::TextField {
            input_type,
            multiline: false,
            ..
        }) = self.field()
        {
            if *input_type == UiSurfaceTextFieldType::Password {
                *input_type = UiSurfaceTextFieldType::Text;
            }
        }
    }

    /// Accept only the characters of a number, stepped with the arrow keys
    /// between [`min`](Self::min) and [`max`](Self::max). The value is still
    /// text, such as `-` while typing; read it with
    /// [`Intent::number`](crate::UiIntentProjection::number).
    pub fn number(self) -> Self {
        self.input_type(UiSurfaceTextFieldType::Number)
    }

    /// Keep a field's text focusable and selectable but not editable.
    pub fn read_only(mut self, value: bool) -> Self {
        if let Some(UiSurfaceControlProjection::TextField { read_only, .. }) = self.field() {
            *read_only = value;
        }
        self
    }

    /// The lowest value the arrow keys reach in a [`number`](Self::number)
    /// field. Check typed values yourself. Call it after `number`.
    pub fn min(mut self, value: impl Into<f64>) -> Self {
        if let Some((min, ..)) = self.number_limits() {
            *min = Some(value.into()).filter(|value| value.is_finite());
        }
        self
    }

    /// The highest value the arrow keys reach in a [`number`](Self::number) field.
    pub fn max(mut self, value: impl Into<f64>) -> Self {
        if let Some((_, max, _)) = self.number_limits() {
            *max = Some(value.into()).filter(|value| value.is_finite());
        }
        self
    }

    /// The distance between the values of a [`range`](super::range) or a
    /// [`number`](Self::number) field, counted from the lowest. Defaults to 1;
    /// 0 allows every value.
    pub fn step(mut self, value: impl Into<f64>) -> Self {
        let value: f64 = value.into();
        let valid = value.is_finite() && value >= 0.0;
        if let Some(UiSurfaceControlProjection::Range {
            scale: Some(scale), ..
        }) = &mut self.node.control
        {
            scale.step = if valid { value } else { 1.0 };
        } else if let Some((_, _, step)) = self.number_limits() {
            *step = valid.then_some(value);
        }
        self
    }

    #[allow(clippy::type_complexity)]
    fn number_limits(&mut self) -> Option<(&mut Option<f64>, &mut Option<f64>, &mut Option<f64>)> {
        match self.field() {
            Some(UiSurfaceControlProjection::TextField {
                input_type: UiSurfaceTextFieldType::Number,
                min,
                max,
                step,
                ..
            }) => Some((min, max, step)),
            _ => None,
        }
    }

    /// The longest accepted value, in Unicode scalar values.
    pub fn max_length(mut self, length: u32) -> Self {
        if let Some(UiSurfaceControlProjection::TextField { max_length, .. }) = self.field() {
            *max_length = Some(length);
        }
        self
    }

    /// Emit an action after each edit. The host adds the edited text as `value`.
    /// For a checkbox or radio, the host adds the requested state as `checked`,
    /// and for a [`range`](super::range) the number it moved to as `value`.
    /// For `select`, `switch` and a stepped `slider`, supply plain labels and
    /// read the requested zero-based index with `intent.selected_index()`.
    /// A file picker reports the first file's `name` and the selection `count`.
    pub fn on_change(mut self, intent: impl Into<UiIntentProjection>) -> Self {
        use UiSurfaceControlProjection::*;
        match self.node.control.as_mut() {
            Some(
                TextField { change, .. }
                | File { change, .. }
                | Checkbox { change, .. }
                | Radio { change, .. }
                | Range {
                    change,
                    scale: Some(_),
                    ..
                },
            ) => {
                *change = Some(intent.into());
            }
            Some(
                Select { options, .. }
                | Switch { options, .. }
                | Range {
                    options,
                    scale: None,
                    ..
                },
            ) => {
                let intent = intent.into();
                for (index, option) in options.iter_mut().enumerate() {
                    option.intent = intent.clone().param("selectedIndex", index);
                }
            }
            _ => {}
        }
        self
    }

    /// Emit an action when a [`range`](super::range) comes to rest: the pointer
    /// is released or a key moved it. The host adds the number as `value`.
    pub fn on_commit(mut self, intent: impl Into<UiIntentProjection>) -> Self {
        if let Some(UiSurfaceControlProjection::Range {
            commit,
            scale: Some(_),
            ..
        }) = self.node.control.as_mut()
        {
            *commit = Some(intent.into());
        }
        self
    }

    /// Bind a local callback that receives each number a [`range`](super::range)
    /// moves to, named `{id}:change`.
    pub fn on_number_with<'a>(
        mut self,
        actions: &mut Actions<'a>,
        mut handler: impl FnMut(f64) + 'a,
    ) -> Self {
        if self.node.id.is_empty() {
            self.node.id = actions.next_name();
        }
        let intent = actions.bind(format!("{}:change", self.node.id), move |intent| {
            if let Some(value) = intent.number() {
                handler(value);
            }
        });
        self.on_change(intent)
    }

    /// Emit an action when Enter is pressed. The host adds the text as `value`.
    pub fn on_submit(mut self, intent: impl Into<UiIntentProjection>) -> Self {
        if let Some(UiSurfaceControlProjection::TextField {
            submit,
            multiline: false,
            ..
        }) = self.field()
        {
            *submit = Some(intent.into());
        }
        self
    }

    /// Bind a local callback that receives each edited value, named `{id}:change`.
    /// An element without an id receives one from `actions`.
    pub fn on_change_with<'a>(
        mut self,
        actions: &mut Actions<'a>,
        handler: impl FnMut(&str) + 'a,
    ) -> Self {
        let intent = self.bind_text(actions, "change", handler);
        self.on_change(intent)
    }

    /// Bind a local callback that receives the value on Enter, named `{id}:submit`.
    pub fn on_submit_with<'a>(
        mut self,
        actions: &mut Actions<'a>,
        handler: impl FnMut(&str) + 'a,
    ) -> Self {
        let intent = self.bind_text(actions, "submit", handler);
        self.on_submit(intent)
    }

    fn bind_text<'a>(
        &mut self,
        actions: &mut Actions<'a>,
        event: &str,
        mut handler: impl FnMut(&str) + 'a,
    ) -> UiIntentProjection {
        if self.node.id.is_empty() {
            self.node.id = actions.next_name();
        }
        actions.bind(format!("{}:{event}", self.node.id), move |intent| {
            handler(intent.value().unwrap_or_default())
        })
    }
}

/// Checkbox, radio, progress and label state.
impl Element {
    /// A checkbox shows a dash instead of its check; a progress bar shows no
    /// fill because its amount is unknown.
    pub fn indeterminate(mut self, indeterminate: bool) -> Self {
        match self.node.control.as_mut() {
            Some(UiSurfaceControlProjection::Checkbox {
                indeterminate: dash,
                ..
            }) => *dash = indeterminate,
            Some(UiSurfaceControlProjection::Progress { value, .. }) if indeterminate => {
                *value = None
            }
            _ => {}
        }
        self
    }

    /// The group of a radio. Arrow keys move between radios with the same name.
    pub fn name(mut self, group: impl Into<String>) -> Self {
        if let Some(UiSurfaceControlProjection::Radio { name, .. }) = self.node.control.as_mut() {
            *name = Some(group.into());
        }
        self
    }

    /// The id of the control a [`label`] activates or focuses.
    pub fn for_id(mut self, target: impl Into<String>) -> Self {
        self.node.label_for = Some(target.into());
        self
    }

    /// Bind a local callback that receives a checkbox's or radio's requested
    /// state, named `{id}:change`. An element without an id receives one from `actions`.
    pub fn on_toggle_with<'a>(
        mut self,
        actions: &mut Actions<'a>,
        mut handler: impl FnMut(bool) + 'a,
    ) -> Self {
        if self.node.id.is_empty() {
            self.node.id = actions.next_name();
        }
        let intent = actions.bind(format!("{}:change", self.node.id), move |intent| {
            let checked = intent.metadata.get("checked").and_then(|v| v.as_bool());
            handler(checked == Some(true))
        });
        self.on_change(intent)
    }
}
