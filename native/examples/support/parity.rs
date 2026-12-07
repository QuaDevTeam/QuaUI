use quaui::prelude::*;
use quaui::{LayerShader, UiSurfaceMedia};

fn swatch(id: &str, z: i32, x: f32, y: f32, color: &str) -> Element {
    div()
        .id(id)
        .absolute()
        .left(x)
        .top(y)
        .size(80, 36)
        .bg(color)
        .z_index(z)
}

pub fn surface() -> Surface {
    let plain = div()
        .id("plain")
        .absolute()
        .left(10)
        .top(8)
        .size(80, 36)
        .p(3)
        .bg(rgb(0xaaaaaa))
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
            data: Vec::new(),
        })
        .child(swatch("nested", 99, 0.0, 0.0, "#dd8800"));

    let badge = div()
        .id("badge")
        .absolute()
        .right(6)
        .bottom(4)
        .size(50, 24)
        .p(2)
        .border_box();

    let thumbnail = image("media/picture.png")
        .id("thumbnail")
        .absolute()
        .left(12)
        .top(0)
        .size(4, 3)
        .label("Preview");

    let movie = video(UiSurfaceMedia {
        autoplay: true,
        muted: true,
        looped: true,
        ..UiSurfaceMedia::new("video", "media/movie.mp4")
    })
    .id("movie")
    .absolute()
    .left(0)
    .top(0)
    .size(6, 4);
    let sound = audio(UiSurfaceMedia {
        autoplay: true,
        muted: true,
        volume: Some(0.25),
        playback_rate: Some(1.25),
        ..UiSurfaceMedia::new("audio", "media/tone.wav")
    })
    .id("sound")
    .absolute()
    .left(0)
    .top(0)
    .size(0, 0);

    div()
        .id("root")
        .absolute()
        .left(0)
        .top(0)
        .size(160, 120)
        .p(8)
        .border(4)
        .bg(white())
        .children([
            plain,
            group,
            swatch("peer", 2, 10.0, 8.0, "#339933"),
            badge,
            thumbnail,
            movie,
            sound,
        ])
        .compile_in(320, 240)
        .unwrap()
}
