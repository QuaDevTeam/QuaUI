//! Bounded LRU caches for parsed SVG documents (L1) and rendered GPU textures (L2).
use std::collections::HashMap;
use std::sync::Arc;

use crate::svg::ParsedSvg;

/// Resource limits for [`crate::VectorRenderer`]'s two-tier cache.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct VectorCacheConfig {
    /// Maximum number of parsed/pre-encoded SVG documents retained in CPU memory (L1).
    pub max_parsed_svgs: usize,
    /// Maximum total GPU texture memory retained for cached static SVG/Canvas textures (L2),
    /// measured as `width * height * 4` bytes for `Rgba8Unorm`.
    pub max_gpu_cache_bytes: usize,
    /// Single-axis physical pixel limit above which textures bypass L2 caching and render live.
    pub max_cached_texture_dim: u32,
}

impl Default for VectorCacheConfig {
    fn default() -> Self {
        Self {
            max_parsed_svgs: 256,
            max_gpu_cache_bytes: 64 * 1024 * 1024,
            max_cached_texture_dim: 2048,
        }
    }
}

/// A GPU texture rendered by [`crate::VectorRenderer`].
///
/// Format is straight-alpha (unpremultiplied) sRGB [`wgpu::TextureFormat::Rgba8Unorm`]
/// matching decoded raster `Image` textures (PNG/JPEG), with
/// `TEXTURE_BINDING | STORAGE_BINDING | COPY_SRC` usages so hosts can bind it
/// through the same sprite/image quad path as raster images or read it back in tests.
/// Hosts compositing into a premultiplied target should either use
/// [`wgpu::BlendState::ALPHA_BLENDING`] or multiply `rgb * a` in their image shader.
pub struct CachedTexture {
    pub texture: wgpu::Texture,
    pub view: wgpu::TextureView,
    pub width: u32,
    pub height: u32,
    pub intrinsic_size: (f64, f64),
    pub byte_size: usize,
}

impl CachedTexture {
    pub(crate) fn new(
        device: &wgpu::Device,
        label: &str,
        width: u32,
        height: u32,
        intrinsic_size: (f64, f64),
    ) -> Self {
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some(label),
            size: wgpu::Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::STORAGE_BINDING
                | wgpu::TextureUsages::TEXTURE_BINDING
                | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
        let byte_size = (width as usize)
            .saturating_mul(height as usize)
            .saturating_mul(4);
        Self {
            texture,
            view,
            width,
            height,
            intrinsic_size,
            byte_size,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub(crate) struct GpuTextureKey {
    pub asset_key: String,
    pub variant: u64,
    pub width: u32,
    pub height: u32,
}

struct L1Entry {
    svg: Arc<ParsedSvg>,
    last_used: u64,
}

struct L2Entry {
    texture: Arc<CachedTexture>,
    last_used: u64,
}

pub(crate) struct VectorCaches {
    config: VectorCacheConfig,
    tick: u64,
    l1: HashMap<String, L1Entry>,
    l2: HashMap<GpuTextureKey, L2Entry>,
    l2_bytes: usize,
}

impl VectorCaches {
    pub fn new(config: VectorCacheConfig) -> Self {
        Self {
            config,
            tick: 0,
            l1: HashMap::new(),
            l2: HashMap::new(),
            l2_bytes: 0,
        }
    }

    pub fn config(&self) -> VectorCacheConfig {
        self.config
    }

    pub fn l1_len(&self) -> usize {
        self.l1.len()
    }

    pub fn l2_len(&self) -> usize {
        self.l2.len()
    }

    pub fn l2_bytes(&self) -> usize {
        self.l2_bytes
    }

    fn next_tick(&mut self) -> u64 {
        self.tick = self.tick.wrapping_add(1);
        self.tick
    }

    pub fn get_l1(&mut self, key: &str) -> Option<Arc<ParsedSvg>> {
        let now = self.next_tick();
        let entry = self.l1.get_mut(key)?;
        entry.last_used = now;
        Some(Arc::clone(&entry.svg))
    }

    pub fn insert_l1(&mut self, key: String, svg: Arc<ParsedSvg>) {
        if self.config.max_parsed_svgs == 0 {
            return;
        }
        let now = self.next_tick();
        self.l1.insert(key, L1Entry { svg, last_used: now });
        while self.l1.len() > self.config.max_parsed_svgs {
            let Some(oldest) = self
                .l1
                .iter()
                .min_by_key(|(_, entry)| entry.last_used)
                .map(|(k, _)| k.clone())
            else {
                break;
            };
            self.l1.remove(&oldest);
        }
    }

    pub fn can_cache_gpu(&self, width: u32, height: u32) -> bool {
        if self.config.max_gpu_cache_bytes == 0 {
            return false;
        }
        if width > self.config.max_cached_texture_dim || height > self.config.max_cached_texture_dim
        {
            return false;
        }
        let byte_size = (width as usize)
            .saturating_mul(height as usize)
            .saturating_mul(4);
        byte_size > 0 && byte_size <= self.config.max_gpu_cache_bytes
    }

    pub fn get_l2(&mut self, key: &GpuTextureKey) -> Option<Arc<CachedTexture>> {
        let now = self.next_tick();
        let entry = self.l2.get_mut(key)?;
        entry.last_used = now;
        Some(Arc::clone(&entry.texture))
    }

    pub fn insert_l2(&mut self, key: GpuTextureKey, texture: Arc<CachedTexture>) {
        if !self.can_cache_gpu(texture.width, texture.height) {
            return;
        }
        let now = self.next_tick();
        if let Some(prev) = self.l2.insert(
            key,
            L2Entry {
                texture: Arc::clone(&texture),
                last_used: now,
            },
        ) {
            self.l2_bytes = self.l2_bytes.saturating_sub(prev.texture.byte_size);
        }
        self.l2_bytes = self.l2_bytes.saturating_add(texture.byte_size);
        while self.l2_bytes > self.config.max_gpu_cache_bytes {
            let Some(oldest) = self
                .l2
                .iter()
                .min_by_key(|(_, entry)| entry.last_used)
                .map(|(k, _)| k.clone())
            else {
                break;
            };
            if let Some(removed) = self.l2.remove(&oldest) {
                self.l2_bytes = self.l2_bytes.saturating_sub(removed.texture.byte_size);
            }
        }
    }

    pub fn invalidate_asset(&mut self, asset_key: &str) {
        self.l1.remove(asset_key);
        let keys: Vec<GpuTextureKey> = self
            .l2
            .keys()
            .filter(|k| k.asset_key == asset_key)
            .cloned()
            .collect();
        for key in keys {
            if let Some(removed) = self.l2.remove(&key) {
                self.l2_bytes = self.l2_bytes.saturating_sub(removed.texture.byte_size);
            }
        }
    }

    pub fn clear_l2(&mut self) {
        self.l2.clear();
        self.l2_bytes = 0;
    }

    pub fn clear_all(&mut self) {
        self.l1.clear();
        self.clear_l2();
    }
}
