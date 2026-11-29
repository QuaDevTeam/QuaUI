use quaui::prelude::*;
use quaui::{author::taffy::prelude::*, LayerShader, UiSurfaceMedia};

fn swatch(id: &str, z: i32, x: f32, y: f32, color: &str) -> Element {
    div(id).absolute(x, y).size(80.0, 36.0).bg(color).z_index(z)
}

pub fn surface() -> Surface {
    let plain = div("plain")
        .absolute(10.0, 8.0)
        .size(80.0, 36.0)
        .padding(3.0)
        .bg("#aaaaaa")
        .child(
            swatch("raised", 3, 0.0, 0.0, "#0066cc")
                .hover(|s| s.bg("#223344"))
                .active(|s| s.bg("#102030"))
                .focus_visible(|s| s.bg("#663399"))
                .on_click("hit"),
        )
        .child(swatch("negative", -1, 0.0, 0.0, "#660099"));

    let group = swatch("group", 0, 10.0, 8.0, "#dd3333")
        .shader(LayerShader {
            wgsl: "fn effect(uv: vec2<f32>) -> vec4<f32> { return sampleLayer(uv); }".into(),
            progress: 0.5,
            params: [1.0, 0.0, 0.0, 0.0],
        })
        .child(swatch("nested", 99, 0.0, 0.0, "#dd8800"));

    let mut badge = div("badge").size(50.0, 24.0).padding(2.0).border_box();
    badge.layout.position = Position::Absolute;
    badge.layout.inset.right = length(6.0_f32);
    badge.layout.inset.bottom = length(4.0_f32);

    let thumbnail = image("thumbnail", "media/picture.png")
        .absolute(12.0, 0.0)
        .size(4.0, 3.0)
        .label("Preview");

    let movie = video(
        "movie",
        UiSurfaceMedia {
            autoplay: true,
            muted: true,
            looped: true,
            ..UiSurfaceMedia::new("video", "media/movie.mp4")
        },
    )
    .absolute(0.0, 0.0)
    .size(6.0, 4.0);
    let sound = audio(
        "sound",
        UiSurfaceMedia {
            autoplay: true,
            muted: true,
            volume: Some(0.25),
            playback_rate: Some(1.25),
            ..UiSurfaceMedia::new("audio", "media/tone.wav")
        },
    )
    .absolute(0.0, 0.0)
    .size(0.0, 0.0);

    div("root")
        .absolute(0.0, 0.0)
        .size(160.0, 120.0)
        .padding(8.0)
        .border(4.0)
        .bg("#ffffff")
        .children([
            plain,
            group,
            swatch("peer", 2, 10.0, 8.0, "#339933"),
            badge,
            thumbnail,
            movie,
            sound,
        ])
        .compile(320.0, 240.0)
        .unwrap()
}
