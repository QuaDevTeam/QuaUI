//! SVG detection, one-time `usvg` parsing, and pre-encoded `vello::Scene` caching.
use std::fmt;
use std::sync::Arc;

use quaui::paint::MediaBox;
use quaui::{
    is_svg_asset_name, UiSurfaceBackgroundPositionProjection, UiSurfaceNodeRect,
    UiSurfaceObjectFitProjection,
};
use vello::kurbo::{Affine, Rect};
use vello::peniko::Fill;
use vello::Scene;
use vello_svg::usvg;

/// Default maximum raw SVG payload accepted by [`SvgLoadOptions`] (8 MiB).
pub const DEFAULT_MAX_SVG_BYTES: usize = 8 * 1024 * 1024;

/// Configuration for parsing SVG and compressed SVGZ assets into [`ParsedSvg`].
#[derive(Clone)]
pub struct SvgLoadOptions {
    /// Reject raw inputs larger than this byte limit before parsing.
    pub max_bytes: usize,
    /// Fallback viewport size in CSS pixels when an SVG omits both `width`/`height`
    /// and `viewBox` (defaults to HTML's `300x150` replaced-element size).
    pub default_size: (f32, f32),
    /// Optional shared font database for `<text>` elements inside SVGs.
    /// Leave `None` for zero startup font-scanning overhead on icon/illustration SVGs.
    pub fontdb: Option<Arc<usvg::fontdb::Database>>,
    /// When `true` (default), unsupported SVG features (such as filters or patterns)
    /// are counted in [`ParsedSvg::unsupported_nodes`] instead of drawing Vello's
    /// red debug placeholder boxes.
    pub ignore_unsupported: bool,
}

impl Default for SvgLoadOptions {
    fn default() -> Self {
        Self {
            max_bytes: DEFAULT_MAX_SVG_BYTES,
            default_size: (300.0, 150.0),
            fontdb: None,
            ignore_unsupported: true,
        }
    }
}

impl fmt::Debug for SvgLoadOptions {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("SvgLoadOptions")
            .field("max_bytes", &self.max_bytes)
            .field("default_size", &self.default_size)
            .field("has_fontdb", &self.fontdb.is_some())
            .field("ignore_unsupported", &self.ignore_unsupported)
            .finish()
    }
}

/// Errors produced when loading or parsing an SVG payload.
#[derive(Debug)]
pub enum SvgError {
    /// Input exceeded [`SvgLoadOptions::max_bytes`].
    PayloadTooLarge { len: usize, max_bytes: usize },
    /// Input could not be parsed by `usvg`.
    Parse(usvg::Error),
}

impl fmt::Display for SvgError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::PayloadTooLarge { len, max_bytes } => {
                write!(f, "SVG payload is {len} bytes, exceeding limit {max_bytes}")
            }
            Self::Parse(err) => write!(f, "SVG parse error: {err}"),
        }
    }
}

impl std::error::Error for SvgError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Parse(err) => Some(err),
            Self::PayloadTooLarge { .. } => None,
        }
    }
}

impl From<usvg::Error> for SvgError {
    fn from(err: usvg::Error) -> Self {
        Self::Parse(err)
    }
}

/// Return whether raw uncompressed bytes start with an SVG document header.
///
/// Handles an optional UTF-8 BOM, leading whitespace, XML declarations,
/// `<!DOCTYPE svg ...>` prologs, and leading XML comments within the first 4 KiB.
pub fn is_svg_bytes(bytes: &[u8]) -> bool {
    let trimmed = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    let prefix_len = trimmed.len().min(4096);
    let Ok(head) = std::str::from_utf8(&trimmed[..prefix_len]) else {
        // Fallback: inspect up to the last valid UTF-8 boundary inside the 4 KiB prefix.
        let valid_up_to = std::str::from_utf8(&trimmed[..prefix_len])
            .err()
            .map_or(0, |e| e.valid_up_to());
        let Ok(head) = std::str::from_utf8(&trimmed[..valid_up_to]) else {
            return false;
        };
        return looks_like_svg_head(head);
    };
    looks_like_svg_head(head)
}

fn looks_like_svg_head(head: &str) -> bool {
    let s = head.trim_start();
    if !s.starts_with('<') {
        return false;
    }
    let bytes = s.as_bytes();
    if starts_with_svg_tag(bytes) {
        return true;
    }
    // Scan past XML prolog (`<?xml ...?>`, `<!-- ... -->`, `<!DOCTYPE ...>`).
    let mut i = 0;
    while i < bytes.len() {
        while i < bytes.len() && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        let rest = &bytes[i..];
        if starts_with_svg_tag(rest) {
            return true;
        }
        if rest.starts_with(b"<?") {
            let Some(end) = find_bytes(rest, b"?>") else {
                return false;
            };
            i += end + 2;
        } else if rest.starts_with(b"<!--") {
            let Some(end) = find_bytes(rest, b"-->") else {
                return false;
            };
            i += end + 3;
        } else if rest.len() >= 9 && rest[..9].eq_ignore_ascii_case(b"<!DOCTYPE") {
            let Some(end) = rest.iter().position(|&b| b == b'>') else {
                return false;
            };
            i += end + 1;
        } else {
            return false;
        }
    }
    false
}

fn starts_with_svg_tag(bytes: &[u8]) -> bool {
    if bytes.len() < 4 || !bytes[..4].eq_ignore_ascii_case(b"<svg") {
        return false;
    }
    bytes.get(4).is_none_or(|&b| {
        b.is_ascii_whitespace() || b == b'>' || b == b'/' || b == b':'
    })
}

fn find_bytes(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

/// Return whether bytes start with the gzip magic header used by `.svgz` files.
pub fn is_svgz_bytes(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0x1F, 0x8B])
}

/// Detect whether an `Image` asset should route to the SVG renderer, checking
/// both the asset filename (`.svg` / `.svgz`) and uncompressed SVG content.
pub fn is_svg_asset(asset_name: &str, bytes: &[u8]) -> bool {
    is_svg_asset_name(asset_name) || is_svg_bytes(bytes)
}

/// A parsed and pre-encoded SVG document ready for zero-reparse GPU rendering.
///
/// Creating a `ParsedSvg` runs `usvg` parsing and `vello_svg` scene encoding once.
/// Subsequent draws at any resolution or transform simply append the cached
/// [`vello::Scene`] with an [`Affine`] matrix.
#[derive(Clone)]
pub struct ParsedSvg {
    width: f64,
    height: f64,
    scene: Arc<Scene>,
    unsupported_nodes: usize,
}

impl fmt::Debug for ParsedSvg {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ParsedSvg")
            .field("width", &self.width)
            .field("height", &self.height)
            .field("unsupported_nodes", &self.unsupported_nodes)
            .finish()
    }
}

impl ParsedSvg {
    /// Parse raw SVG or gzipped SVGZ bytes and pre-encode the vector scene once.
    pub fn from_bytes(bytes: &[u8], options: &SvgLoadOptions) -> Result<Self, SvgError> {
        if bytes.len() > options.max_bytes {
            return Err(SvgError::PayloadTooLarge {
                len: bytes.len(),
                max_bytes: options.max_bytes,
            });
        }
        let mut usvg_opts = usvg::Options::default();
        if let Some(size) = usvg::Size::from_wh(options.default_size.0, options.default_size.1) {
            usvg_opts.default_size = size;
        }
        if let Some(fontdb) = &options.fontdb {
            usvg_opts.fontdb = Arc::clone(fontdb);
        }
        let tree = usvg::Tree::from_data(bytes, &usvg_opts)?;
        Ok(Self::from_tree(&tree, options.ignore_unsupported))
    }

    /// Parse an SVG XML string and pre-encode the vector scene once.
    pub fn from_str(svg: &str, options: &SvgLoadOptions) -> Result<Self, SvgError> {
        Self::from_bytes(svg.as_bytes(), options)
    }

    /// Build from an already-parsed [`usvg::Tree`].
    pub fn from_tree(tree: &usvg::Tree, ignore_unsupported: bool) -> Self {
        let size = tree.size();
        let mut scene = Scene::new();
        let mut unsupported_nodes = 0usize;
        // Replaced SVG images have their own viewport. The host clip alone
        // cannot keep oversized paths out of letterboxes or adjacent tiles.
        let ink = tree.root().abs_layer_bounding_box();
        let overflows = ink.left() < 0.0
            || ink.top() < 0.0
            || ink.right() > size.width()
            || ink.bottom() > size.height();
        if overflows {
            let viewport = Rect::new(0., 0., size.width().into(), size.height().into());
            scene.push_clip_layer(Fill::NonZero, Affine::IDENTITY, &viewport);
        }
        if ignore_unsupported {
            vello_svg::append_tree_with(&mut scene, tree, &mut |_scene, _node| {
                unsupported_nodes += 1;
            });
        } else {
            vello_svg::append_tree_with(&mut scene, tree, &mut |scene, node| {
                unsupported_nodes += 1;
                vello_svg::util::default_error_handler(scene, node);
            });
        }
        if overflows {
            scene.pop_layer();
        }
        Self {
            width: f64::from(size.width()),
            height: f64::from(size.height()),
            scene: Arc::new(scene),
            unsupported_nodes,
        }
    }

    /// Intrinsic SVG size in CSS/logical pixels derived from `viewBox` / `width` / `height`.
    pub fn intrinsic_size(&self) -> (f64, f64) {
        (self.width, self.height)
    }

    /// Pre-encoded Vello scene in the SVG's own `[0..width, 0..height]` coordinate space.
    pub fn scene(&self) -> &Scene {
        &self.scene
    }

    /// Number of unsupported SVG nodes encountered during scene encoding.
    pub fn unsupported_nodes(&self) -> usize {
        self.unsupported_nodes
    }

    /// Append the pre-encoded SVG into `target` with an arbitrary affine transform.
    pub fn append_to(&self, target: &mut Scene, transform: Affine) {
        target.append(&self.scene, Some(transform));
    }

    /// Append the pre-encoded SVG fitted into a physical texture of size `(width, height)`
    /// according to `object_fit` and `object_position`.
    pub fn append_fitted_to_size(
        &self,
        target: &mut Scene,
        width: f64,
        height: f64,
        object_fit: UiSurfaceObjectFitProjection,
        object_position: UiSurfaceBackgroundPositionProjection,
    ) {
        let Some(affine) = svg_fit_affine(
            self.width,
            self.height,
            UiSurfaceNodeRect {
                x: 0.0,
                y: 0.0,
                width,
                height,
            },
            object_fit,
            object_position,
        ) else {
            return;
        };
        target.append(&self.scene, Some(affine));
    }

    /// Append the pre-encoded SVG into a stage-space `target` scene, respecting
    /// the clip and destination rectangle computed by [`quaui::paint::media_box`].
    pub fn append_in_media_box(
        &self,
        target: &mut Scene,
        stage_origin: (f64, f64),
        media_box: MediaBox,
        scale_factor: f64,
    ) {
        self.append_tiles(target, media_box, stage_origin, (scale_factor, scale_factor));
    }

    /// Append the image and its repetitions, moved by `origin` and then scaled.
    pub(crate) fn append_tiles(
        &self,
        target: &mut Scene,
        media_box: MediaBox,
        origin: (f64, f64),
        scale: (f64, f64),
    ) {
        let place = |r: UiSurfaceNodeRect| {
            Rect::from_origin_size(
                ((origin.0 + r.x) * scale.0, (origin.1 + r.y) * scale.1),
                (r.width * scale.0, r.height * scale.1),
            )
        };
        let (clip, tile) = (place(media_box.clip), place(media_box.rect));
        if ![clip, tile]
            .into_iter()
            .all(|r| r.is_finite() && r.width() > 0.0 && r.height() > 0.0)
        {
            return;
        }
        let area = place(media_box.tiled_rect());
        if !area.is_finite() || area.intersect(clip).is_zero_area() {
            return;
        }
        let (sx, sy) = (tile.width() / self.width, tile.height() / self.height);
        let needs_clip = area.x0 < clip.x0 - 1e-3
            || area.y0 < clip.y0 - 1e-3
            || area.x1 > clip.x1 + 1e-3
            || area.y1 > clip.y1 + 1e-3;
        if needs_clip {
            target.push_clip_layer(Fill::NonZero, Affine::IDENTITY, &clip);
        }
        let count = |area: f64, tile: f64| (area / tile).round().max(1.0) as usize;
        let columns = count(area.width(), tile.width());
        let rows = count(area.height(), tile.height());
        // Every tile is encoded into the scene, so bound a tiny image in a large box.
        for index in 0..columns.saturating_mul(rows).min(MAX_TILES) {
            let x = area.x0 + (index % columns) as f64 * tile.width();
            let y = area.y0 + (index / columns) as f64 * tile.height();
            target.append(&self.scene, Some(Affine::new([sx, 0.0, 0.0, sy, x, y])));
        }
        if needs_clip {
            target.pop_layer();
        }
    }
}

/// The most repetitions of one background image.
const MAX_TILES: usize = 4096;

/// Compute the affine transform mapping `[0..intrinsic_w, 0..intrinsic_h]` into
/// `target_rect` using CSS `object-fit` and `object-position` semantics.
pub fn svg_fit_affine(
    intrinsic_w: f64,
    intrinsic_h: f64,
    target_rect: UiSurfaceNodeRect,
    object_fit: UiSurfaceObjectFitProjection,
    object_position: UiSurfaceBackgroundPositionProjection,
) -> Option<Affine> {
    if !intrinsic_w.is_finite()
        || !intrinsic_h.is_finite()
        || intrinsic_w <= 0.0
        || intrinsic_h <= 0.0
        || !target_rect.width.is_finite()
        || !target_rect.height.is_finite()
        || target_rect.width <= 0.0
        || target_rect.height <= 0.0
    {
        return None;
    }
    if object_fit == UiSurfaceObjectFitProjection::Fill {
        let sx = target_rect.width / intrinsic_w;
        let sy = target_rect.height / intrinsic_h;
        return Some(Affine::new([sx, 0.0, 0.0, sy, target_rect.x, target_rect.y]));
    }
    let contain = (target_rect.width / intrinsic_w).min(target_rect.height / intrinsic_h);
    let scale = match object_fit {
        UiSurfaceObjectFitProjection::Cover => {
            (target_rect.width / intrinsic_w).max(target_rect.height / intrinsic_h)
        }
        UiSurfaceObjectFitProjection::None => 1.0,
        UiSurfaceObjectFitProjection::ScaleDown => contain.min(1.0),
        UiSurfaceObjectFitProjection::Contain | UiSurfaceObjectFitProjection::Fill => contain,
    };
    let drawn_w = intrinsic_w * scale;
    let drawn_h = intrinsic_h * scale;
    let tx = target_rect.x + (target_rect.width - drawn_w) * object_position.x;
    let ty = target_rect.y + (target_rect.height - drawn_h) * object_position.y;
    Some(Affine::new([scale, 0.0, 0.0, scale, tx, ty]))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_svg_bytes_with_prolog_bom_and_comments() {
        assert!(is_svg_bytes(b"<svg viewBox=\"0 0 24 24\"></svg>"));
        assert!(is_svg_bytes(
            b"\xEF\xBB\xBF  <?xml version=\"1.0\"?>\n<!-- icon -->\n<!DOCTYPE svg PUBLIC \"...\"><SVG width=\"10\" height=\"10\"/>"
        ));
        assert!(!is_svg_bytes(b"\x89PNG\r\n\x1a\n"));
        assert!(!is_svg_bytes(b"<html><body>not svg</body></html>"));
        assert!(!is_svg_bytes(b"<svgicon/>"));
        assert!(is_svg_asset("icons/logo.svg", b""));
        assert!(is_svg_asset("blob/opaque", b"<svg width=\"8\" height=\"8\"/>"));
        assert!(!is_svg_asset("photos/a.png", b"\x89PNG\r\n\x1a\n"));
    }

    #[test]
    fn parses_svg_and_respects_size_limit() {
        let svg = r##"<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24" viewBox="0 0 48 24">
            <rect x="2" y="2" width="44" height="20" rx="4" fill="#38bdf8"/>
        </svg>"##;
        let parsed = ParsedSvg::from_str(svg, &SvgLoadOptions::default()).unwrap();
        assert_eq!(parsed.intrinsic_size(), (48.0, 24.0));
        assert_eq!(parsed.unsupported_nodes(), 0);

        let too_small = SvgLoadOptions {
            max_bytes: 16,
            ..Default::default()
        };
        assert!(matches!(
            ParsedSvg::from_str(svg, &too_small),
            Err(SvgError::PayloadTooLarge { .. })
        ));
    }

    #[test]
    fn computes_object_fit_affines_matching_css() {
        let target = UiSurfaceNodeRect {
            x: 0.0,
            y: 0.0,
            width: 200.0,
            height: 100.0,
        };
        let center = UiSurfaceBackgroundPositionProjection { x: 0.5, y: 0.5 };
        let contain = svg_fit_affine(
            50.0,
            50.0,
            target,
            UiSurfaceObjectFitProjection::Contain,
            center,
        )
        .unwrap();
        assert_eq!(contain.as_coeffs(), [2.0, 0.0, 0.0, 2.0, 50.0, 0.0]);

        let fill = svg_fit_affine(
            50.0,
            50.0,
            target,
            UiSurfaceObjectFitProjection::Fill,
            center,
        )
        .unwrap();
        assert_eq!(fill.as_coeffs(), [4.0, 0.0, 0.0, 2.0, 0.0, 0.0]);

        let cover = svg_fit_affine(
            50.0,
            50.0,
            target,
            UiSurfaceObjectFitProjection::Cover,
            center,
        )
        .unwrap();
        assert_eq!(cover.as_coeffs(), [4.0, 0.0, 0.0, 4.0, 0.0, -50.0]);
    }
}
