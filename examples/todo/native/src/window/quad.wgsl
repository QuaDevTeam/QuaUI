// One instance per box or round-capped stroke. Colors are premultiplied
// sRGB, including the background under each of the four border colors.

struct Globals {
    size: vec2<f32>,
    _pad: vec2<f32>,
};

@group(0) @binding(0) var<uniform> globals: Globals;

struct Instance {
    @location(0) rect: vec4<f32>,     // x, y, width, height in physical pixels
    @location(1) fill: vec4<f32>,
    @location(2) clip: vec4<f32>,     // left, top, right, bottom
    @location(3) radii: vec4<f32>,    // top left, top right, bottom right, bottom left
    @location(4) borders: vec4<f32>,  // top, right, bottom, left
    @location(5) segment: vec4<f32>,  // stroke endpoints; zero length draws a box
    @location(6) top: vec4<f32>,
    @location(7) right: vec4<f32>,
    @location(8) bottom: vec4<f32>,
    @location(9) left: vec4<f32>,
};

struct Varyings {
    @builtin(position) position: vec4<f32>,
    @location(0) @interpolate(flat) rect: vec4<f32>,
    @location(1) @interpolate(flat) fill: vec4<f32>,
    @location(2) @interpolate(flat) clip: vec4<f32>,
    @location(3) @interpolate(flat) radii: vec4<f32>,
    @location(4) @interpolate(flat) borders: vec4<f32>,
    @location(5) @interpolate(flat) segment: vec4<f32>,
    @location(6) @interpolate(flat) top: vec4<f32>,
    @location(7) @interpolate(flat) right: vec4<f32>,
    @location(8) @interpolate(flat) bottom: vec4<f32>,
    @location(9) @interpolate(flat) left: vec4<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) index: u32, instance: Instance) -> Varyings {
    // Grow the strip by a pixel so edge coverage is not cut off.
    let corner = vec2<f32>(f32(index & 1u), f32((index >> 1u) & 1u));
    let origin = instance.rect.xy - vec2<f32>(1.0);
    let extent = instance.rect.zw + vec2<f32>(2.0);
    let pixel = origin + corner * extent;
    let ndc = pixel / globals.size * 2.0 - vec2<f32>(1.0);
    return Varyings(vec4<f32>(ndc.x, -ndc.y, 0.0, 1.0), instance.rect, instance.fill,
        instance.clip, instance.radii, instance.borders, instance.segment,
        instance.top, instance.right, instance.bottom, instance.left);
}

// Distance to a corner from a point measured inward from its two edges.
// Unequal border widths can make the inside edge an ellipse.
fn corner_distance(p: vec2<f32>, r: vec2<f32>) -> f32 {
    if any(r <= vec2<f32>(0.0)) || any(p >= r) {
        return -1.0;
    }
    let q = (r - p) / r;
    let m = length(q);
    return (m - 1.0) * m / max(length(q / r), 1e-12);
}

fn coverage(p: vec2<f32>, size: vec2<f32>, rx: vec4<f32>, ry: vec4<f32>) -> f32 {
    if any(size <= vec2<f32>(0.0)) {
        return 0.0;
    }
    let half = size * 0.5;
    if all(rx == vec4<f32>(rx.x)) && all(ry == rx) {
        let q = abs(p - half) - half + vec2<f32>(rx.x);
        let d = length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - rx.x;
        return clamp(0.5 - d, 0.0, 1.0);
    }
    // A single large corner can reach beyond the center of the box.
    let far = size - p;
    let nearest = min(p, far);
    var d = -min(nearest.x, nearest.y);
    d = max(d, corner_distance(p, vec2<f32>(rx.x, ry.x)));
    d = max(d, corner_distance(vec2<f32>(far.x, p.y), vec2<f32>(rx.y, ry.y)));
    d = max(d, corner_distance(far, vec2<f32>(rx.z, ry.z)));
    d = max(d, corner_distance(vec2<f32>(p.x, far.y), vec2<f32>(rx.w, ry.w)));
    return clamp(0.5 - d, 0.0, 1.0);
}

fn border_color(in: Varyings, p: vec2<f32>) -> vec4<f32> {
    // The join runs from each outer corner to the corresponding inner one.
    let far = in.rect.zw - p;
    let edge = vec4<f32>(p.y, far.x, far.y, p.x);
    let w = in.borders;
    let t = w.x > 0.0 && (w.z <= 0.0 || edge.x * w.z <= edge.z * w.x);
    let l = w.w > 0.0 && (w.y <= 0.0 || edge.w * w.y <= edge.y * w.w);
    let horizontal = select(in.bottom, in.top, t);
    let vertical = select(in.right, in.left, l);
    let h = select(vec2<f32>(edge.z, w.z), vec2<f32>(edge.x, w.x), t);
    let v = select(vec2<f32>(edge.y, w.y), vec2<f32>(edge.w, w.w), l);
    if h.y <= 0.0 { return vertical; }
    if v.y <= 0.0 { return horizontal; }
    let d = (h.x * v.y - v.x * h.y) / length(vec2<f32>(h.y, v.y));
    return mix(horizontal, vertical, clamp(d + 0.5, 0.0, 1.0));
}

@fragment
fn fs_main(in: Varyings) -> @location(0) vec4<f32> {
    let p = in.position.xy;
    if p.x < in.clip.x || p.y < in.clip.y || p.x >= in.clip.z || p.y >= in.clip.w {
        discard;
    }
    if any(in.segment.xy != in.segment.zw) {
        let a = in.segment.xy;
        let ab = in.segment.zw - a;
        let t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
        let d = length(p - a - ab * t) - in.radii.x;
        return in.fill * clamp(0.5 - d, 0.0, 1.0);
    }
    let local = p - in.rect.xy;
    let r = in.radii;
    let w = in.borders;
    // Most fragments are far from any edge. Skip both distance evaluations
    // where even the largest radius and border leave full interior coverage.
    let nearest = min(local, in.rect.zw - local);
    let inset = min(nearest.x, nearest.y) - 0.5;
    if all(max(r, w) <= vec4<f32>(inset)) {
        return in.fill;
    }
    let outer = coverage(local, in.rect.zw, r, r);
    if outer <= 0.0 { discard; }
    if all(w <= vec4<f32>(0.0)) {
        return in.fill * outer;
    }
    let size = in.rect.zw - w.wx - w.yz;
    let inner = coverage(local - w.wx, size, max(r - w.wyyw, vec4<f32>(0.0)),
        max(r - w.xxzz, vec4<f32>(0.0)));
    let edge = max(0.0, outer - inner);
    if edge <= 0.0 { return in.fill * outer; }
    return border_color(in, local) * edge + in.fill * inner;
}

// The entire group has already been blended over transparent black. The
// attachment and destination use exactly the same physical pixel coordinates.
@group(1) @binding(0) var layer: texture_2d<f32>;

@fragment
fn composite(in: Varyings) -> @location(0) vec4<f32> {
    let p = in.position.xy;
    if any(p < in.clip.xy) || any(p >= in.clip.zw) {
        discard;
    }
    return textureLoad(layer, vec2<i32>(p), 0) * in.fill.a;
}
