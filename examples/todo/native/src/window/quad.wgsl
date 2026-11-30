// Rounded boxes with an inside border, or round-capped strokes for check
// marks, one instance each. Coverage comes
// from a signed distance to the rounded rectangle, which antialiases edges
// at any scale. Colors are straight-alpha sRGB and blend in sRGB space, as
// browsers composite.

struct Globals {
    size: vec2<f32>,
    _pad: vec2<f32>,
};

@group(0) @binding(0) var<uniform> globals: Globals;

struct Instance {
    @location(0) rect: vec4<f32>,   // x, y, width, height in physical pixels
    @location(1) fill: vec4<f32>,
    @location(2) stroke: vec4<f32>,
    @location(3) clip: vec4<f32>,   // left, top, right, bottom
    @location(4) shape: vec2<f32>,  // corner radius (stroke half-width), border width
    @location(5) segment: vec4<f32>, // stroke endpoints; zero length draws a box
};

struct Varyings {
    @builtin(position) position: vec4<f32>,
    @location(0) @interpolate(flat) rect: vec4<f32>,
    @location(1) @interpolate(flat) fill: vec4<f32>,
    @location(2) @interpolate(flat) stroke: vec4<f32>,
    @location(3) @interpolate(flat) clip: vec4<f32>,
    @location(4) @interpolate(flat) shape: vec2<f32>,
    @location(5) @interpolate(flat) segment: vec4<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) index: u32, instance: Instance) -> Varyings {
    // A triangle strip over the box, grown by a pixel so edge coverage is not cut off.
    let corner = vec2<f32>(f32(index & 1u), f32((index >> 1u) & 1u));
    let origin = instance.rect.xy - vec2<f32>(1.0);
    let extent = instance.rect.zw + vec2<f32>(2.0);
    let pixel = origin + corner * extent;
    let ndc = pixel / globals.size * 2.0 - vec2<f32>(1.0);

    var out: Varyings;
    out.position = vec4<f32>(ndc.x, -ndc.y, 0.0, 1.0);
    out.rect = instance.rect;
    out.fill = instance.fill;
    out.stroke = instance.stroke;
    out.clip = instance.clip;
    out.shape = instance.shape;
    out.segment = instance.segment;
    return out;
}

fn rounded_box(p: vec2<f32>, half: vec2<f32>, radius: f32) -> f32 {
    let q = abs(p) - half + vec2<f32>(radius);
    return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

fn segment_distance(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 {
    let ab = b - a;
    let t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
    return length(p - a - ab * t);
}

@fragment
fn fs_main(in: Varyings) -> @location(0) vec4<f32> {
    let p = in.position.xy;
    if p.x < in.clip.x || p.y < in.clip.y || p.x >= in.clip.z || p.y >= in.clip.w {
        discard;
    }
    if any(in.segment.xy != in.segment.zw) {
        // A stroke with round caps, as SVG draws a check mark's polyline.
        let coverage = clamp(0.5 - (segment_distance(p, in.segment.xy, in.segment.zw) - in.shape.x), 0.0, 1.0);
        if coverage <= 0.0 {
            discard;
        }
        return vec4<f32>(in.fill.rgb * in.fill.a, in.fill.a) * coverage;
    }
    let half = in.rect.zw * 0.5;
    let center = in.rect.xy + half;
    let radius = clamp(in.shape.x, 0.0, min(half.x, half.y));
    let border = min(in.shape.y, min(half.x, half.y));

    let outside = clamp(0.5 - rounded_box(p - center, half, radius), 0.0, 1.0);
    var inside = 1.0;
    if border > 0.0 {
        let inner = max(half - vec2<f32>(border), vec2<f32>(0.0));
        inside = clamp(0.5 - rounded_box(p - center, inner, max(radius - border, 0.0)), 0.0, 1.0);
    }

    // Composite the border around the fill, then apply the box's coverage.
    let fill = vec4<f32>(in.fill.rgb * in.fill.a, in.fill.a);
    let stroke = vec4<f32>(in.stroke.rgb * in.stroke.a, in.stroke.a);
    let color = mix(stroke, fill, inside) * outside;
    if color.a <= 0.0 {
        discard;
    }
    return color;
}
