use quaui::author::{taffy::prelude::*, Element};
use quaui::{
    Surface, UiIntentProjection, UiSurfaceAccessibilityProjection, UiSurfaceBorderStyleProjection,
    UiSurfaceImageProjection, UiSurfaceMedia, UiSurfaceNodeKind as Kind,
};

fn box_at(id: &str, x: f32, y: f32, w: f32, h: f32) -> Element {
    let mut e = Element::new(id, Kind::Box);
    e.layout.position = Position::Absolute;
    e.layout.inset.left = length(x);
    e.layout.inset.top = length(y);
    e.layout.size = Size {
        width: length(w),
        height: length(h),
    };
    e
}
fn painted(id: &str, z: i32, x: f32, y: f32, color: &str) -> Element {
    let mut e = box_at(id, x, y, 80.0, 36.0);
    e.node = e.node.with_z_index(z);
    e.node.style.background_color = Some(color.into());
    e
}
pub fn surface() -> Surface {
    let mut root = box_at("root", 0.0, 0.0, 160.0, 120.0);
    root.layout.border = length(4.0_f32);
    root.layout.padding = length(8.0_f32);
    root.node.style.border_style = Some(UiSurfaceBorderStyleProjection::Solid);
    root.node.style.background_color = Some("#ffffff".into());
    let mut plain = box_at("plain", 10.0, 8.0, 80.0, 36.0);
    plain.layout.padding = length(3.0_f32);
    plain.node.style.background_color = Some("#aaaaaa".into());
    let mut raised = painted("raised", 3, 0.0, 0.0, "#0066cc");
    raised.node.intent = Some(UiIntentProjection::new("hit"));
    plain.children = vec![raised, painted("negative", -1, 0.0, 0.0, "#660099")];
    let mut group = painted("group", 0, 10.0, 8.0, "#dd3333");
    group.node = group.node.with_shader(quaui::LayerShader {
        wgsl: "fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }".into(),
        progress: 0.5,
        params: [1.0, 0.0, 0.0, 0.0],
    });
    group
        .children
        .push(painted("nested", 99, 0.0, 0.0, "#dd8800"));
    let mut badge = box_at("badge", 0.0, 0.0, 50.0, 24.0);
    badge.layout.inset = Rect {
        left: auto(),
        top: auto(),
        right: length(6.0_f32),
        bottom: length(4.0_f32),
    };
    badge.layout.box_sizing = BoxSizing::BorderBox;
    badge.layout.padding = length(2.0_f32);
    let mut image = box_at("thumbnail", 12.0, 0.0, 4.0, 3.0);
    image.node.kind = Kind::Image;
    image.node.image = Some(UiSurfaceImageProjection::new("media/picture.png"));
    image.node.accessibility = Some(UiSurfaceAccessibilityProjection {
        label: Some("Preview".into()),
        ..Default::default()
    });
    let mut movie = box_at("movie", 0.0, 0.0, 6.0, 4.0);
    movie.node.kind = Kind::Video;
    movie.node.video = Some(UiSurfaceMedia {
        autoplay: true,
        muted: true,
        looped: true,
        ..UiSurfaceMedia::new("video", "media/movie.mp4")
    });
    let mut sound = box_at("sound", 0.0, 0.0, 0.0, 0.0);
    sound.node.kind = Kind::Audio;
    sound.node.audio = Some(UiSurfaceMedia {
        autoplay: true,
        muted: true,
        volume: Some(0.25),
        playback_rate: Some(1.25),
        ..UiSurfaceMedia::new("audio", "media/tone.wav")
    });
    root.children = vec![
        plain,
        group,
        painted("peer", 2, 10.0, 8.0, "#339933"),
        badge,
        image,
        movie,
        sound,
    ];
    root.compile(320.0, 240.0).unwrap()
}
