use quaui::prelude::*;
use quaui::renderer::{NativePaintHost, Offset, PaintNode, PreparedSurface};
use quaui::UiSurfaceNodeRect as Rect;

#[derive(Default)]
struct GalleryHost {
    viewport: Rect,
    visited: Vec<String>,
    requests: Vec<String>,
}

impl NativePaintHost for GalleryHost {
    type Clip = Rect;
    type Mark = ();

    fn viewport(&self) -> Option<Rect> {
        Some(self.viewport)
    }
    fn clip(&self, bounds: Rect) -> Rect {
        bounds
    }
    fn paint(&mut self, entry: &PaintNode<'_, Rect>) {
        if entry.node.image.is_some() {
            self.visited.push(entry.node.id.clone());
        }
        if let Some(image) = entry.image {
            assert_eq!(
                entry.provenance.content_package_id.as_deref(),
                Some("album")
            );
            self.requests.push(image.asset_name.clone());
        }
    }
}

#[test]
fn lazy_requests_follow_the_stage_and_clipped_scroll_positions() {
    let photo = |id: &str, y, loading| image(id).id(id).at(0, y).size(20, 20).loading(loading);
    let mut surface = div()
        .size(100, 100)
        .child(photo("outside", 4000, ImageLoading::Lazy))
        .child(
            scroll().id("list").size(100, 50).child(
                layer()
                    .size(100, 2000)
                    .child(photo("near", 150, ImageLoading::Lazy))
                    .child(photo("far", 1400, ImageLoading::Lazy))
                    .child(photo("eager", 1800, ImageLoading::Eager)),
            ),
        )
        .compile()
        .unwrap();
    surface.root.as_mut().unwrap().provenance.content_package_id = Some("album".into());
    let mut host = GalleryHost {
        viewport: Rect {
            width: 100.0,
            height: 100.0,
            ..Rect::default()
        },
        ..GalleryHost::default()
    };
    surface.paint(&mut host);
    assert_eq!(host.visited, ["outside", "near", "far", "eager"]);
    assert_eq!(host.requests, ["near", "eager"]);

    let mut prepared = PreparedSurface::new(surface);
    assert!(prepared.set_scroll_offset("list", 0.0, 1390.0));
    host.requests.clear();
    prepared.paint(&mut host);
    assert_eq!(host.requests, ["far", "eager"]);

    // Moving the host's viewport needs no new layout or paint plan.
    host.viewport.y = 4000.0;
    host.requests.clear();
    prepared.paint(&mut host);
    assert_eq!(host.requests, ["outside", "eager"]);

    host.requests.clear();
    quaui::renderer::paint_surface(
        prepared.surface().root.as_ref().unwrap(),
        Offset::new(0.0, 4000.0),
        &mut host,
    );
    assert_eq!(host.requests, ["far", "eager"]);
}

#[test]
fn lazy_requests_include_blur_reaching_the_parent_clip() {
    let photo = |id: &str, x| {
        image(id)
            .id(id)
            .at(x, 10)
            .size(10, 10)
            .loading(ImageLoading::Lazy)
    };
    let mut surface = div()
        .size(100, 100)
        .overflow_hidden()
        .child(
            div()
                .size(100, 100)
                .blur(10)
                .child(photo("group.png", 107))
                .child(photo("outside.png", 250)),
        )
        .child(photo("self.png", 107).blur(10))
        .child(photo("clipped.png", 107))
        .compile()
        .unwrap();
    surface.root.as_mut().unwrap().provenance.content_package_id = Some("album".into());
    let viewport = Rect {
        width: 100.,
        height: 100.,
        ..Rect::default()
    };
    let mut host = GalleryHost {
        viewport,
        ..Default::default()
    };
    surface.paint(&mut host);
    assert_eq!(host.requests, ["group.png", "self.png"]);
    host.requests.clear();
    PreparedSurface::new(surface).paint_visible(viewport, &mut host);
    assert_eq!(host.requests, ["group.png", "self.png"]);
}
