//! GPU SVG and `Canvas` renderer built on `vello 0.12` and `wgpu 30`.
use std::collections::hash_map::DefaultHasher;
use std::fmt;
use std::hash::{Hash, Hasher};
use std::num::NonZeroUsize;
use std::sync::Arc;
use std::time::Instant;

use quaui::paint::{media_box, MediaBox};
use quaui::{
    UiSurfaceBackgroundPositionProjection, UiSurfaceCanvasProjection, UiSurfaceNodeProjection,
    UiSurfaceNodeRect, UiSurfaceObjectFitProjection,
};
use vello::peniko::Color;
use vello::{AaConfig, AaSupport, RenderParams, Renderer, RendererOptions, Scene};

use crate::cache::{CachedTexture, GpuTextureKey, VectorCacheConfig, VectorCaches};
use crate::canvas::append_scaled_canvas;
use crate::svg::{ParsedSvg, SvgError, SvgLoadOptions};

/// Creation options for [`VectorRenderer`].
#[derive(Clone, Debug)]
pub struct VectorRendererOptions {
    /// Anti-aliasing mode used for GPU rasterization (defaults to [`AaConfig::Area`]).
    pub antialiasing: AaConfig,
    /// Anti-aliasing shader variants compiled at initialization.
    /// Defaults to compiling only the selected `antialiasing` mode to keep startup fast.
    pub antialiasing_support: Option<AaSupport>,
    /// Optional thread count for shader initialization (`Some(1)` recommended on macOS).
    pub num_init_threads: Option<NonZeroUsize>,
    /// SVG parsing options (payload size guard, default viewport size, optional fonts).
    pub svg: SvgLoadOptions,
    /// L1 parse cache and L2 GPU texture cache budgets.
    pub cache: VectorCacheConfig,
}

impl Default for VectorRendererOptions {
    fn default() -> Self {
        Self {
            antialiasing: AaConfig::Area,
            antialiasing_support: None,
            #[cfg(target_os = "macos")]
            num_init_threads: NonZeroUsize::new(1),
            #[cfg(not(target_os = "macos"))]
            num_init_threads: None,
            svg: SvgLoadOptions::default(),
            cache: VectorCacheConfig::default(),
        }
    }
}

/// Request parameters for rendering an SVG asset into a physical pixel texture.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct SvgRenderRequest {
    /// Target physical texture width in pixels (must be `>= 1`).
    pub width: u32,
    /// Target physical texture height in pixels (must be `>= 1`).
    pub height: u32,
    /// CSS `object-fit` / `background-size` mode.
    pub object_fit: UiSurfaceObjectFitProjection,
    /// Normalized `object-position` / `background-position` in `0.0..=1.0`.
    pub object_position: UiSurfaceBackgroundPositionProjection,
    /// Where a node's box places the image, from [`quaui::paint::media_box`].
    /// The texture covers its `clip`. Replaces `object_fit` and `object_position`,
    /// and repeats a background as CSS does.
    pub media_box: Option<MediaBox>,
    /// Background clear color (defaults to transparent so the texture composites over UI).
    pub base_color: Color,
    /// Retain the rendered texture in the L2 LRU GPU cache. Set `false` during active
    /// continuous resize animations to avoid cache churn.
    pub cache: bool,
}

impl SvgRenderRequest {
    pub fn new(width: u32, height: u32) -> Self {
        Self {
            width,
            height,
            object_fit: UiSurfaceObjectFitProjection::Fill,
            object_position: UiSurfaceBackgroundPositionProjection { x: 0.5, y: 0.5 },
            media_box: None,
            base_color: Color::TRANSPARENT,
            cache: true,
        }
    }

    pub fn object_fit(mut self, fit: UiSurfaceObjectFitProjection) -> Self {
        self.object_fit = fit;
        self
    }

    pub fn object_position(mut self, position: UiSurfaceBackgroundPositionProjection) -> Self {
        self.object_position = position;
        self
    }

    pub fn media_box(mut self, media_box: MediaBox) -> Self {
        self.media_box = Some(media_box);
        self
    }

    pub fn base_color(mut self, color: Color) -> Self {
        self.base_color = color;
        self
    }

    pub fn cache(mut self, cache: bool) -> Self {
        self.cache = cache;
        self
    }

    fn variant_hash(&self, node: Option<(&UiSurfaceNodeProjection, bool)>) -> u64 {
        let mut hasher = DefaultHasher::new();
        0x5356_4701_u32.hash(&mut hasher);
        node.is_some().hash(&mut hasher);
        self.media_box.is_some().hash(&mut hasher);
        if let Some((node, background)) = node {
            // Hash the inputs to media_box so a cache hit needs neither the
            // parsed SVG nor its intrinsic size. The asset key fixes the latter.
            let style = &node.style;
            let (bounds, fit, position) = if background {
                style.background_repeat.map(|r| r as u8).hash(&mut hasher);
                (
                    node.padding_box(),
                    style.background_size,
                    style.background_position,
                )
            } else {
                let fit = style.object_fit.or_else(|| node.video.as_ref()?.object_fit);
                (node.content_box(), fit, style.object_position)
            };
            background.hash(&mut hasher);
            bounds.width.to_bits().hash(&mut hasher);
            bounds.height.to_bits().hash(&mut hasher);
            fit.map(|f| f as u8).hash(&mut hasher);
            position
                .map(|p| (p.x.to_bits(), p.y.to_bits()))
                .hash(&mut hasher);
        } else if let Some(MediaBox {
            clip,
            rect,
            repeat_x,
            repeat_y,
        }) = self.media_box
        {
            // A texture is local to its clip. Only the relative tile origin
            // affects its pixels. The media box already includes fit and position.
            for v in [
                clip.width,
                clip.height,
                rect.x - clip.x,
                rect.y - clip.y,
                rect.width,
                rect.height,
            ] {
                v.to_bits().hash(&mut hasher);
            }
            (repeat_x, repeat_y).hash(&mut hasher);
        } else {
            std::mem::discriminant(&self.object_fit).hash(&mut hasher);
            self.object_position.x.to_bits().hash(&mut hasher);
            self.object_position.y.to_bits().hash(&mut hasher);
        }
        self.base_color
            .components
            .map(f32::to_bits)
            .hash(&mut hasher);
        hasher.finish()
    }
}

/// Telemetry counters exposed by [`VectorRenderer`] for frame-budget monitoring.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct VectorFrameStats {
    pub svg_parses: u64,
    pub svg_parse_time_us: u64,
    pub l1_hits: u64,
    pub l1_misses: u64,
    pub l2_hits: u64,
    pub l2_misses: u64,
    pub gpu_renders: u64,
    pub gpu_render_time_us: u64,
    pub l1_entries: usize,
    pub l2_entries: usize,
    pub l2_gpu_bytes: usize,
}

/// Errors produced by [`VectorRenderer`].
#[derive(Debug)]
pub enum VectorError {
    InvalidDimensions { width: u32, height: u32 },
    Svg(SvgError),
    Vello(vello::Error),
}

impl fmt::Display for VectorError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidDimensions { width, height } => {
                write!(f, "invalid vector render dimensions {width}x{height}")
            }
            Self::Svg(err) => write!(f, "{err}"),
            Self::Vello(err) => write!(f, "vello renderer error: {err}"),
        }
    }
}

impl std::error::Error for VectorError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Svg(err) => Some(err),
            Self::Vello(err) => Some(err),
            Self::InvalidDimensions { .. } => None,
        }
    }
}

impl From<SvgError> for VectorError {
    fn from(err: SvgError) -> Self {
        Self::Svg(err)
    }
}

impl From<vello::Error> for VectorError {
    fn from(err: vello::Error) -> Self {
        Self::Vello(err)
    }
}

/// Shared GPU vector renderer for QuaUI hosts on `wgpu 30`.
///
/// Handles both SVG `Image` assets (detected via [`quaui::UiSurfaceImageProjection::is_svg`]
/// or [`crate::svg::is_svg_asset`]) and `Canvas` 2D vector nodes, with bounded L1 parse
/// caching, L2 GPU texture caching, and L3 direct `vello::Scene` rendering.
pub struct VectorRenderer {
    renderer: Renderer,
    scratch_scene: Scene,
    antialiasing: AaConfig,
    svg_options: SvgLoadOptions,
    caches: VectorCaches,
    stats: VectorFrameStats,
    max_dimension: u32,
}

impl VectorRenderer {
    /// Initialize the Vello GPU pipelines on an existing `wgpu 30` device.
    pub fn new(device: &wgpu::Device, options: VectorRendererOptions) -> Result<Self, VectorError> {
        let support = options
            .antialiasing_support
            .unwrap_or_else(|| [options.antialiasing].into_iter().collect());
        let renderer = Renderer::new(
            device,
            RendererOptions {
                use_cpu: false,
                antialiasing_support: support,
                num_init_threads: options.num_init_threads,
                pipeline_cache: None,
            },
        )?;
        Ok(Self {
            renderer,
            scratch_scene: Scene::new(),
            antialiasing: options.antialiasing,
            svg_options: options.svg,
            caches: VectorCaches::new(options.cache),
            stats: VectorFrameStats::default(),
            max_dimension: device.limits().max_texture_dimension_2d,
        })
    }

    /// Parse `bytes` once and retain the pre-encoded [`ParsedSvg`] in the L1 cache.
    pub fn parse_or_get_svg(
        &mut self,
        cache_key: &str,
        bytes: &[u8],
    ) -> Result<Arc<ParsedSvg>, VectorError> {
        if let Some(hit) = self.caches.get_l1(cache_key) {
            self.stats.l1_hits += 1;
            return Ok(hit);
        }
        self.stats.l1_misses += 1;
        let started = Instant::now();
        let parsed = Arc::new(ParsedSvg::from_bytes(bytes, &self.svg_options)?);
        self.stats.svg_parses += 1;
        self.stats.svg_parse_time_us += started.elapsed().as_micros() as u64;
        self.caches.insert_l1(cache_key.to_string(), Arc::clone(&parsed));
        self.sync_cache_stats();
        Ok(parsed)
    }

    /// Render an SVG asset to an `Rgba8Unorm` GPU texture at exact physical dimensions,
    /// reusing L1 (parsed scene) and L2 (cached texture) when available.
    pub fn render_svg_texture(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        cache_key: &str,
        bytes: &[u8],
        request: SvgRenderRequest,
    ) -> Result<Arc<CachedTexture>, VectorError> {
        self.svg_texture(device, queue, cache_key, bytes, request, None)
    }

    fn check_size(&self, width: u32, height: u32) -> Result<(), VectorError> {
        if width == 0 || height == 0 || width.max(height) > self.max_dimension {
            return Err(VectorError::InvalidDimensions { width, height });
        }
        Ok(())
    }

    fn svg_texture(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        cache_key: &str,
        bytes: &[u8],
        request: SvgRenderRequest,
        node: Option<(&UiSurfaceNodeProjection, bool)>,
    ) -> Result<Arc<CachedTexture>, VectorError> {
        self.check_size(request.width, request.height)?;
        let gpu_key = GpuTextureKey {
            asset_key: cache_key.to_string(),
            variant: request.variant_hash(node),
            width: request.width,
            height: request.height,
        };
        if request.cache {
            if let Some(hit) = self.caches.get_l2(&gpu_key) {
                self.stats.l2_hits += 1;
                return Ok(hit);
            }
            self.stats.l2_misses += 1;
        }

        let parsed = self.parse_or_get_svg(cache_key, bytes)?;
        self.scratch_scene.reset();
        let (width, height) = (f64::from(request.width), f64::from(request.height));
        let placement = node.map(|(node, background)| {
            let (w, h) = parsed.intrinsic_size();
            media_box(node, w, h, background)
        });
        match placement.or(request.media_box) {
            Some(media_box) => {
                let clip = media_box.clip;
                parsed.append_tiles(
                    &mut self.scratch_scene,
                    media_box,
                    (-clip.x, -clip.y),
                    (width / clip.width, height / clip.height),
                );
            }
            None => parsed.append_fitted_to_size(
                &mut self.scratch_scene,
                width,
                height,
                request.object_fit,
                request.object_position,
            ),
        }

        let target = Arc::new(CachedTexture::new(
            device,
            "quaui-vector::svg",
            request.width,
            request.height,
            parsed.intrinsic_size(),
        ));
        let started = Instant::now();
        self.renderer.render_to_texture(
            device,
            queue,
            &self.scratch_scene,
            &target.view,
            &RenderParams {
                base_color: request.base_color,
                width: request.width,
                height: request.height,
                antialiasing_method: self.antialiasing,
            },
        )?;
        self.stats.gpu_renders += 1;
        self.stats.gpu_render_time_us += started.elapsed().as_micros() as u64;

        if request.cache && self.caches.can_cache_gpu(request.width, request.height) {
            self.caches.insert_l2(gpu_key, Arc::clone(&target));
        }
        self.sync_cache_stats();
        Ok(target)
    }

    /// Resolve and render an SVG referenced by a QuaUI `Image` node (or a node's
    /// `background-image`), matching its resolved box, `object-fit`, `object-position`,
    /// background repetition and display `scale_factor`. Multiply `scale_factor`
    /// by [`magnification`](quaui::renderer::PaintNode::magnification) to keep a
    /// scaled node crisp.
    ///
    /// Returns `Ok(None)` when the node's target clip box is empty (`width <= 0` or `height <= 0`).
    #[allow(clippy::too_many_arguments)]
    pub fn render_image_node_svg(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        node: &UiSurfaceNodeProjection,
        cache_key: &str,
        bytes: &[u8],
        scale_factor: f64,
        background: bool,
    ) -> Result<Option<Arc<CachedTexture>>, VectorError> {
        if !scale_factor.is_finite() || scale_factor <= 0.0 {
            return Ok(None);
        }
        let box_bounds = if background {
            node.padding_box()
        } else {
            node.content_box()
        };
        if !box_bounds.width.is_finite()
            || !box_bounds.height.is_finite()
            || box_bounds.width <= 0.0
            || box_bounds.height <= 0.0
        {
            return Ok(None);
        }
        let physical_w = (box_bounds.width * scale_factor).round().max(1.0) as u32;
        let physical_h = (box_bounds.height * scale_factor).round().max(1.0) as u32;
        let texture = self.svg_texture(
            device,
            queue,
            cache_key,
            bytes,
            SvgRenderRequest::new(physical_w, physical_h),
            Some((node, background)),
        )?;
        Ok(Some(texture))
    }

    /// Render a QuaUI `Canvas` node's vector drawing into an `Rgba8Unorm` GPU texture,
    /// cached in L2 by asset key, revision, logical size and physical size.
    #[allow(clippy::too_many_arguments)]
    pub fn render_canvas_texture(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        cache_key: &str,
        drawing: &UiSurfaceCanvasProjection,
        logical_width: f64,
        logical_height: f64,
        scale_factor: f64,
    ) -> Result<Option<Arc<CachedTexture>>, VectorError> {
        if !logical_width.is_finite()
            || !logical_height.is_finite()
            || logical_width <= 0.0
            || logical_height <= 0.0
            || !scale_factor.is_finite()
            || scale_factor <= 0.0
        {
            return Ok(None);
        }
        let width = (logical_width * scale_factor).round().max(1.0) as u32;
        let height = (logical_height * scale_factor).round().max(1.0) as u32;
        self.check_size(width, height)?;
        let mut hasher = DefaultHasher::new();
        0x4341_4E56_u32.hash(&mut hasher);
        drawing.revision.hash(&mut hasher);
        logical_width.to_bits().hash(&mut hasher);
        logical_height.to_bits().hash(&mut hasher);
        let gpu_key = GpuTextureKey {
            asset_key: cache_key.to_string(),
            variant: hasher.finish(),
            width,
            height,
        };
        if drawing.revision > 0 {
            if let Some(hit) = self.caches.get_l2(&gpu_key) {
                self.stats.l2_hits += 1;
                return Ok(hit.into());
            }
            self.stats.l2_misses += 1;
        }

        self.scratch_scene.reset();
        append_scaled_canvas(
            &mut self.scratch_scene,
            drawing,
            UiSurfaceNodeRect {
                x: 0.0,
                y: 0.0,
                width: logical_width,
                height: logical_height,
            },
            (
                f64::from(width) / logical_width,
                f64::from(height) / logical_height,
            ),
        );
        let target = Arc::new(CachedTexture::new(
            device,
            "quaui-vector::canvas",
            width,
            height,
            (logical_width, logical_height),
        ));
        let started = Instant::now();
        self.renderer.render_to_texture(
            device,
            queue,
            &self.scratch_scene,
            &target.view,
            &RenderParams {
                base_color: Color::TRANSPARENT,
                width,
                height,
                antialiasing_method: self.antialiasing,
            },
        )?;
        self.stats.gpu_renders += 1;
        self.stats.gpu_render_time_us += started.elapsed().as_micros() as u64;

        if drawing.revision > 0 && self.caches.can_cache_gpu(width, height) {
            self.caches.insert_l2(gpu_key, Arc::clone(&target));
        }
        self.sync_cache_stats();
        Ok(Some(target))
    }

    /// L3 live vector path: render any caller-assembled [`vello::Scene`] directly
    /// into a host-owned `Rgba8Unorm` texture view (`STORAGE_BINDING` required).
    #[allow(clippy::too_many_arguments)]
    pub fn render_scene_to_view(
        &mut self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        scene: &Scene,
        view: &wgpu::TextureView,
        width: u32,
        height: u32,
        base_color: Color,
    ) -> Result<(), VectorError> {
        self.check_size(width, height)?;
        let started = Instant::now();
        self.renderer.render_to_texture(
            device,
            queue,
            scene,
            view,
            &RenderParams {
                base_color,
                width,
                height,
                antialiasing_method: self.antialiasing,
            },
        )?;
        self.stats.gpu_renders += 1;
        self.stats.gpu_render_time_us += started.elapsed().as_micros() as u64;
        Ok(())
    }

    /// Evict both L1 parsed scene and L2 GPU textures associated with `cache_key`.
    pub fn invalidate_asset(&mut self, cache_key: &str) {
        self.caches.invalidate_asset(cache_key);
        self.sync_cache_stats();
    }

    /// Release all cached L2 GPU textures while retaining L1 parsed SVG scenes.
    pub fn clear_gpu_cache(&mut self) {
        self.caches.clear_l2();
        self.sync_cache_stats();
    }

    /// Release all L1 and L2 caches.
    pub fn clear_all_caches(&mut self) {
        self.caches.clear_all();
        self.sync_cache_stats();
    }

    /// Read current cache occupancy and cumulative frame counters.
    pub fn stats(&self) -> VectorFrameStats {
        self.stats
    }

    /// Reset per-frame timing and hit/miss counters while keeping live cache sizes.
    pub fn reset_frame_stats(&mut self) {
        self.stats = VectorFrameStats {
            l1_entries: self.caches.l1_len(),
            l2_entries: self.caches.l2_len(),
            l2_gpu_bytes: self.caches.l2_bytes(),
            ..Default::default()
        };
    }

    /// Active cache budget configuration.
    pub fn cache_config(&self) -> VectorCacheConfig {
        self.caches.config()
    }

    fn sync_cache_stats(&mut self) {
        self.stats.l1_entries = self.caches.l1_len();
        self.stats.l2_entries = self.caches.l2_len();
        self.stats.l2_gpu_bytes = self.caches.l2_bytes();
    }
}
