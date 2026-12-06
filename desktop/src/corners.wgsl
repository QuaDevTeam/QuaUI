// Apply coverage to the composited client (including text, media and layers).
@group(0) @binding(0) var source: texture_2d<f32>;
struct Options { radius: f32, straight_alpha: f32 };
@group(0) @binding(1) var<uniform> options: Options;

@vertex
fn vs_main(@builtin(vertex_index) index: u32) -> @builtin(position) vec4<f32> {
    let uv = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
    return vec4<f32>(uv * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs_main(@builtin(position) pixel: vec4<f32>) -> @location(0) vec4<f32> {
    let half_size = vec2<f32>(textureDimensions(source)) * 0.5;
    let radius = min(options.radius, min(half_size.x, half_size.y));
    let q = abs(pixel.xy - half_size) - half_size + radius;
    let distance = length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - radius;
    let coverage = clamp(0.5 - distance, 0.0, 1.0);
    let color = textureLoad(source, vec2<i32>(pixel.xy), 0) * coverage;
    if options.straight_alpha != 0.0 && color.a > 0.0 {
        return vec4<f32>(color.rgb / color.a, color.a);
    }
    return color;
}
