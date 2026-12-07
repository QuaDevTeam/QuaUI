//! GPU SVG and 2D vector rendering on `wgpu 30` for QuaUI hosts.
//!
//! QuaUI intentionally keeps SVG authoring inside `Image` (and CSS `background-image`)
//! rather than introducing a redundant component. Native hosts detect SVG assets via
//! [`quaui::UiSurfaceImageProjection::is_svg`] or [`is_svg_asset`] and delegate them
//! to [`VectorRenderer`], which also renders QuaUI `Canvas` vector drawings on the
//! same GPU pipeline.

pub mod cache;
pub mod canvas;
pub mod renderer;
pub mod svg;

pub use cache::{CachedTexture, VectorCacheConfig};
pub use canvas::{append_canvas_to_scene, parse_css_color};
pub use quaui::is_svg_asset_name;
pub use renderer::{
    SvgRenderRequest, VectorError, VectorFrameStats, VectorRenderer, VectorRendererOptions,
};
pub use svg::{
    is_svg_asset, is_svg_bytes, is_svgz_bytes, svg_fit_affine, ParsedSvg, SvgError,
    SvgLoadOptions, DEFAULT_MAX_SVG_BYTES,
};
pub use vello::{kurbo, peniko, AaConfig, AaSupport, Scene};
pub use vello_svg::usvg;
pub use wgpu;
