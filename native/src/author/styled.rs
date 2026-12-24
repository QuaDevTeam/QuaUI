//! Paint modifiers shared by elements and their `hover`, `active` and `focus` overrides.
use crate::{
    FontFamilyProjection, FontWeightProjection, UiSurfaceBackdropFilterProjection,
    UiSurfaceBackgroundPositionProjection as Position,
    UiSurfaceBackgroundRepeatProjection as BackgroundRepeat, UiSurfaceBorderImageProjection,
    UiSurfaceBorderStyleProjection as BorderStyle, UiSurfaceCursor, UiSurfaceFilterFunction as Filter,
    UiSurfaceFontStyleProjection as FontStyle, UiSurfaceGradientProjection,
    UiSurfaceImageProjection, UiSurfaceObjectFitProjection as ObjectFit,
    UiSurfaceResolvedStyle as Paint, UiSurfaceShadowProjection,
    UiSurfaceTextAlignProjection as TextAlign, UiSurfaceTextDecorationProjection as TextDecoration,
    UiSurfaceTextOverflowProjection as TextOverflow,
    UiSurfaceTextTransformProjection as TextTransform, UiSurfaceWhiteSpaceProjection as WhiteSpace,
};

/// QSS accepts filter amounts from 0 to 8 (`150%` is `1.5`).
fn filter_amount(amount: impl Into<f64>) -> f64 {
    amount.into().clamp(0.0, 8.0)
}

/// A CSS filter function appended to the ones already there.
fn filter(paint: &mut Paint, function: Filter) {
    paint.filter.get_or_insert_with(Vec::new).push(function);
}

fn shadow(x: f64, y: f64, blur: f64, color: String) -> UiSurfaceShadowProjection {
    UiSurfaceShadowProjection {
        offset_x: x,
        offset_y: y,
        blur_radius: blur.max(0.0),
        spread_radius: 0.0,
        color,
        inset: false,
    }
}

/// Paint properties. Colors accept [`rgb`](super::rgb), [`Color`](super::Color) or a CSS
/// color string. Lengths are logical pixels.
///
/// Layout properties such as size, padding and border width live on
/// [`Element`](super::Element), since state overrides only repaint.
pub trait Styled: Sized {
    fn paint_mut(&mut self) -> &mut Paint;

    fn bg(mut self, color: impl Into<String>) -> Self {
        self.paint_mut().background_color = Some(color.into());
        self
    }

    fn text_color(mut self, color: impl Into<String>) -> Self {
        self.paint_mut().color = Some(color.into());
        self
    }

    /// The pointer shape over this box and everything in it, as CSS `cursor`.
    fn cursor(mut self, cursor: UiSurfaceCursor) -> Self {
        self.paint_mut().cursor = Some(cursor);
        self
    }

    fn cursor_default(self) -> Self {
        self.cursor(UiSurfaceCursor::Default)
    }

    fn cursor_pointer(self) -> Self {
        self.cursor(UiSurfaceCursor::Pointer)
    }

    fn cursor_text(self) -> Self {
        self.cursor(UiSurfaceCursor::Text)
    }

    fn cursor_grab(self) -> Self {
        self.cursor(UiSurfaceCursor::Grab)
    }

    fn cursor_grabbing(self) -> Self {
        self.cursor(UiSurfaceCursor::Grabbing)
    }

    fn cursor_move(self) -> Self {
        self.cursor(UiSurfaceCursor::Move)
    }

    fn cursor_col_resize(self) -> Self {
        self.cursor(UiSurfaceCursor::ColResize)
    }

    fn cursor_row_resize(self) -> Self {
        self.cursor(UiSurfaceCursor::RowResize)
    }

    fn cursor_not_allowed(self) -> Self {
        self.cursor(UiSurfaceCursor::NotAllowed)
    }

    fn border_color(mut self, color: impl Into<String>) -> Self {
        self.paint_mut().border_color = Some(color.into());
        self
    }

    fn border_dashed(mut self) -> Self {
        self.paint_mut().border_style = Some(BorderStyle::Dashed);
        self
    }

    /// Corner radius in logical pixels.
    fn rounded(mut self, radius: impl Into<f64>) -> Self {
        self.paint_mut().border_radius = Some(radius.into());
        self
    }

    fn opacity(mut self, opacity: f32) -> Self {
        self.paint_mut().opacity = Some(opacity.clamp(0.0, 1.0));
        self
    }

    /// An outer shadow, as in CSS `box-shadow: x y blur color`.
    fn shadow(
        mut self,
        x: impl Into<f64>,
        y: impl Into<f64>,
        blur: impl Into<f64>,
        color: impl Into<String>,
    ) -> Self {
        self.paint_mut().box_shadow = Some(UiSurfaceShadowProjection {
            offset_x: x.into(),
            offset_y: y.into(),
            blur_radius: blur.into(),
            spread_radius: 0.0,
            color: color.into(),
            inset: false,
        });
        self
    }

    /// One family, or a fallback list such as `["Nunito", "Arial"]`.
    fn font_family(mut self, family: impl Into<FontFamilyProjection>) -> Self {
        self.paint_mut().font_family = Some(family.into());
        self
    }

    /// A numeric weight from 1 to 1000, such as `600`.
    fn font_weight(mut self, weight: u16) -> Self {
        self.paint_mut().font_weight = Some(FontWeightProjection::Number(weight));
        self
    }

    fn font_medium(self) -> Self {
        self.font_weight(500)
    }

    fn font_semibold(self) -> Self {
        self.font_weight(600)
    }

    fn font_bold(self) -> Self {
        self.font_weight(700)
    }

    fn italic(mut self) -> Self {
        self.paint_mut().font_style = Some(FontStyle::Italic);
        self
    }

    /// Font size in logical pixels.
    fn text_size(mut self, size: impl Into<f64>) -> Self {
        self.paint_mut().font_size = Some(size.into());
        self
    }

    /// 12 px.
    fn text_xs(self) -> Self {
        self.text_size(12)
    }

    /// 14 px.
    fn text_sm(self) -> Self {
        self.text_size(14)
    }

    /// 16 px.
    fn text_base(self) -> Self {
        self.text_size(16)
    }

    /// 18 px.
    fn text_lg(self) -> Self {
        self.text_size(18)
    }

    /// 20 px.
    fn text_xl(self) -> Self {
        self.text_size(20)
    }

    /// 24 px.
    fn text_2xl(self) -> Self {
        self.text_size(24)
    }

    /// 30 px.
    fn text_3xl(self) -> Self {
        self.text_size(30)
    }

    /// Line box height in logical pixels.
    fn line_height(mut self, height: impl Into<f64>) -> Self {
        self.paint_mut().line_height = Some(height.into());
        self
    }

    fn letter_spacing(mut self, spacing: impl Into<f64>) -> Self {
        self.paint_mut().letter_spacing = Some(spacing.into());
        self
    }

    fn text_left(mut self) -> Self {
        self.paint_mut().text_align = Some(TextAlign::Left);
        self
    }

    fn text_center(mut self) -> Self {
        self.paint_mut().text_align = Some(TextAlign::Center);
        self
    }

    fn text_right(mut self) -> Self {
        self.paint_mut().text_align = Some(TextAlign::Right);
        self
    }

    fn underline(mut self) -> Self {
        self.paint_mut().text_decoration = Some(TextDecoration::Underline);
        self
    }

    fn line_through(mut self) -> Self {
        self.paint_mut().text_decoration = Some(TextDecoration::LineThrough);
        self
    }

    fn uppercase(mut self) -> Self {
        self.paint_mut().text_transform = Some(TextTransform::Uppercase);
        self
    }

    fn whitespace_nowrap(mut self) -> Self {
        self.paint_mut().white_space = Some(WhiteSpace::Nowrap);
        self
    }

    /// Keep text on one line and end overflow with an ellipsis.
    fn truncate(mut self) -> Self {
        self.paint_mut().text_overflow = Some(TextOverflow::Ellipsis);
        self.whitespace_nowrap()
    }

    // Borders

    /// CSS `border-top-color`; overrides `border_color` on that edge.
    fn border_t_color(mut self, color: impl Into<String>) -> Self {
        self.paint_mut().border_top_color = Some(color.into());
        self
    }

    /// CSS `border-right-color`.
    fn border_r_color(mut self, color: impl Into<String>) -> Self {
        self.paint_mut().border_right_color = Some(color.into());
        self
    }

    /// CSS `border-bottom-color`.
    fn border_b_color(mut self, color: impl Into<String>) -> Self {
        self.paint_mut().border_bottom_color = Some(color.into());
        self
    }

    /// CSS `border-left-color`.
    fn border_l_color(mut self, color: impl Into<String>) -> Self {
        self.paint_mut().border_left_color = Some(color.into());
        self
    }

    /// CSS `border-style: solid`. Without a width, the border is CSS `medium` (3 px).
    fn border_solid(mut self) -> Self {
        self.paint_mut().border_style = Some(BorderStyle::Solid);
        self
    }

    /// CSS `border-style: none`: no border is painted or laid out, whatever its width.
    fn border_none(mut self) -> Self {
        self.paint_mut().border_style = Some(BorderStyle::None);
        self
    }

    /// CSS `border-top-left-radius` in logical pixels.
    fn rounded_tl(mut self, radius: impl Into<f64>) -> Self {
        self.paint_mut().border_top_left_radius = Some(radius.into());
        self
    }

    /// CSS `border-top-right-radius` in logical pixels.
    fn rounded_tr(mut self, radius: impl Into<f64>) -> Self {
        self.paint_mut().border_top_right_radius = Some(radius.into());
        self
    }

    /// CSS `border-bottom-right-radius` in logical pixels.
    fn rounded_br(mut self, radius: impl Into<f64>) -> Self {
        self.paint_mut().border_bottom_right_radius = Some(radius.into());
        self
    }

    /// CSS `border-bottom-left-radius` in logical pixels.
    fn rounded_bl(mut self, radius: impl Into<f64>) -> Self {
        self.paint_mut().border_bottom_left_radius = Some(radius.into());
        self
    }

    /// A nine-slice border image, as the CSS `border-image-*` properties.
    fn border_image(mut self, image: UiSurfaceBorderImageProjection) -> Self {
        self.paint_mut().border_image = Some(image);
        self
    }

    // Shadows

    /// The spread of the shadow set by [`shadow`](Self::shadow), as the fourth
    /// CSS `box-shadow` length. Negative values shrink it. Does nothing without a shadow.
    fn shadow_spread(mut self, spread: impl Into<f64>) -> Self {
        if let Some(shadow) = self.paint_mut().box_shadow.as_mut() {
            shadow.spread_radius = spread.into();
        }
        self
    }

    /// Paint the shadow set by [`shadow`](Self::shadow) inside the border, as
    /// CSS `box-shadow: inset ...`. Does nothing without a shadow.
    fn shadow_inset(mut self) -> Self {
        if let Some(shadow) = self.paint_mut().box_shadow.as_mut() {
            shadow.inset = true;
        }
        self
    }

    /// CSS `text-shadow: x y blur color`.
    fn text_shadow(
        mut self,
        x: impl Into<f64>,
        y: impl Into<f64>,
        blur: impl Into<f64>,
        color: impl Into<String>,
    ) -> Self {
        self.paint_mut().text_shadow = Some(shadow(x.into(), y.into(), blur.into(), color.into()));
        self
    }

    // Text

    fn text_justify(mut self) -> Self {
        self.paint_mut().text_align = Some(TextAlign::Justify);
        self
    }

    /// CSS `font-style: normal`.
    fn not_italic(mut self) -> Self {
        self.paint_mut().font_style = Some(FontStyle::Normal);
        self
    }

    /// CSS `text-decoration: none`.
    fn no_underline(mut self) -> Self {
        self.paint_mut().text_decoration = Some(TextDecoration::None);
        self
    }

    fn lowercase(mut self) -> Self {
        self.paint_mut().text_transform = Some(TextTransform::Lowercase);
        self
    }

    fn capitalize(mut self) -> Self {
        self.paint_mut().text_transform = Some(TextTransform::Capitalize);
        self
    }

    /// CSS `text-transform: none`.
    fn normal_case(mut self) -> Self {
        self.paint_mut().text_transform = Some(TextTransform::None);
        self
    }

    fn whitespace_normal(mut self) -> Self {
        self.paint_mut().white_space = Some(WhiteSpace::Normal);
        self
    }

    fn whitespace_pre(mut self) -> Self {
        self.paint_mut().white_space = Some(WhiteSpace::Pre);
        self
    }

    fn whitespace_pre_wrap(mut self) -> Self {
        self.paint_mut().white_space = Some(WhiteSpace::PreWrap);
        self
    }

    fn whitespace_pre_line(mut self) -> Self {
        self.paint_mut().white_space = Some(WhiteSpace::PreLine);
        self
    }

    /// CSS `text-overflow: ellipsis`. See also [`truncate`](Self::truncate).
    fn text_ellipsis(mut self) -> Self {
        self.paint_mut().text_overflow = Some(TextOverflow::Ellipsis);
        self
    }

    /// CSS `text-overflow: clip`.
    fn text_clip(mut self) -> Self {
        self.paint_mut().text_overflow = Some(TextOverflow::Clip);
        self
    }

    // Filters. Each call adds one function to the end of the element's CSS
    // `filter`, so `.blur(4).grayscale(1.0)` is `filter: blur(4px) grayscale(1)`.
    // They apply in that order, up to 8. A state override replaces the whole
    // filter, as in CSS.

    /// CSS `filter: none`. Functions added after it start a new filter.
    fn filter_none(mut self) -> Self {
        self.paint_mut().filter = Some(Vec::new());
        self
    }

    /// CSS `blur()` radius in logical pixels, up to 256.
    fn blur(mut self, radius: impl Into<f64>) -> Self {
        filter(self.paint_mut(), Filter::Blur(radius.into().clamp(0.0, 256.0)));
        self
    }

    /// CSS `brightness()`, where `1.0` is unchanged.
    fn brightness(mut self, amount: impl Into<f64>) -> Self {
        filter(self.paint_mut(), Filter::Brightness(filter_amount(amount)));
        self
    }

    /// CSS `saturate()`, where `1.0` is unchanged.
    fn saturate(mut self, amount: impl Into<f64>) -> Self {
        filter(self.paint_mut(), Filter::Saturate(filter_amount(amount)));
        self
    }

    /// CSS `contrast()`, where `1.0` is unchanged.
    fn contrast(mut self, amount: impl Into<f64>) -> Self {
        filter(self.paint_mut(), Filter::Contrast(filter_amount(amount)));
        self
    }

    /// CSS `grayscale()`, from `0.0` (unchanged) to `1.0`.
    fn grayscale(mut self, amount: impl Into<f64>) -> Self {
        filter(self.paint_mut(), Filter::Grayscale(filter_amount(amount).min(1.0)));
        self
    }

    /// CSS `sepia()`, from `0.0` (unchanged) to `1.0`.
    fn sepia(mut self, amount: impl Into<f64>) -> Self {
        filter(self.paint_mut(), Filter::Sepia(filter_amount(amount).min(1.0)));
        self
    }

    /// CSS `hue-rotate()` in degrees.
    fn hue_rotate(mut self, degrees: impl Into<f64>) -> Self {
        filter(self.paint_mut(), Filter::HueRotate(degrees.into() % 360.0));
        self
    }

    /// CSS `invert()`, from `0.0` (unchanged) to `1.0`.
    fn invert(mut self, amount: impl Into<f64>) -> Self {
        filter(self.paint_mut(), Filter::Invert(filter_amount(amount).min(1.0)));
        self
    }

    /// CSS `backdrop-filter: blur(Npx)` over the content behind the element.
    /// `backdrop_blur(0)` is `backdrop-filter: none`.
    fn backdrop_blur(mut self, radius: impl Into<f64>) -> Self {
        self.paint_mut().backdrop_filter = Some(UiSurfaceBackdropFilterProjection {
            blur_radius: radius.into().max(0.0),
        });
        self
    }

    // Images

    /// A host-resolved background image, as QSS `background-image: asset("name")`.
    /// A name uses the `images` asset type; pass a [`UiSurfaceImageProjection`]
    /// for another type.
    fn bg_image(mut self, image: impl Into<UiSurfaceImageProjection>) -> Self {
        let paint = self.paint_mut();
        paint.background_image = Some(image.into());
        paint.background_gradient = None;
        self
    }

    /// A gradient background, as QSS `background-image: linear-gradient(...)`.
    fn bg_gradient(mut self, gradient: UiSurfaceGradientProjection) -> Self {
        let paint = self.paint_mut();
        paint.background_gradient = Some(gradient);
        paint.background_image = None;
        self
    }

    /// CSS `background-size` as a fitting mode: `ObjectFit::Cover` is `cover`
    /// and `ObjectFit::Fill` is `100% 100%`. The image keeps its natural size
    /// by default.
    fn bg_size(mut self, fit: ObjectFit) -> Self {
        self.paint_mut().background_size = Some(fit);
        self
    }

    /// CSS `background-position` as fractions of the free space: `(0.0, 1.0)`
    /// is `left bottom` and `(0.5, 0.5)` is `center`. The default is `left top`.
    fn bg_position(mut self, x: impl Into<f64>, y: impl Into<f64>) -> Self {
        self.paint_mut().background_position = Some(Position {
            x: x.into(),
            y: y.into(),
        });
        self
    }

    /// CSS `background-repeat` tiling mode (`Repeat`, `NoRepeat`, `RepeatX`,
    /// `RepeatY`). An image that does not fill the box repeats by default.
    fn bg_repeat(mut self, repeat: BackgroundRepeat) -> Self {
        self.paint_mut().background_repeat = Some(repeat);
        self
    }

    /// CSS `object-fit` for images and video.
    fn object_fit(mut self, fit: ObjectFit) -> Self {
        self.paint_mut().object_fit = Some(fit);
        self
    }

    /// CSS `object-position` as fractions, like [`bg_position`](Self::bg_position).
    fn object_position(mut self, x: impl Into<f64>, y: impl Into<f64>) -> Self {
        self.paint_mut().object_position = Some(Position {
            x: x.into(),
            y: y.into(),
        });
        self
    }

    // Transforms

    /// CSS `transform: rotate(Ndeg)`, with the node's descendants, about its
    /// [`origin`](super::Transformable::origin), by default the center. On an
    /// element this also creates a stacking context, as any CSS transform does.
    fn rotate(mut self, degrees: impl Into<f64>) -> Self {
        self.paint_mut().rotate_deg = Some(degrees.into());
        self
    }
}

impl Styled for Paint {
    fn paint_mut(&mut self) -> &mut Paint {
        self
    }
}

impl Styled for super::Element {
    fn paint_mut(&mut self) -> &mut Paint {
        &mut self.node.style
    }

    fn rotate(mut self, degrees: impl Into<f64>) -> Self {
        self.node.style.rotate_deg = Some(degrees.into());
        self.node.stacking_context = true;
        self
    }
}
