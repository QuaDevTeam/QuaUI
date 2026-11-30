//! Culling must only drop work that cannot reach the screen.
use quaui::renderer::PreparedSurface;
use quaui_bench::host::{path_to, set_scroll, Frame, Item, Rect};
use quaui_bench::scenes::*;

const STAGE: Rect = Rect {
    x: 0.0,
    y: 0.0,
    w: WIDTH,
    h: HEIGHT,
};

/// Items that put pixels on the stage, in paint order.
fn on_screen(frame: &Frame<'_>) -> Vec<String> {
    let shows = |rect: Rect, clip: Rect| {
        let x = rect.x.max(clip.x);
        let y = rect.y.max(clip.y);
        x < (rect.x + rect.w).min(clip.x + clip.w) && y < (rect.y + rect.h).min(clip.y + clip.h)
    };
    frame
        .items
        .iter()
        .filter_map(|item| match item {
            Item::Quad(q) if shows(q.rect, q.clip) => Some(format!("{q:?}")),
            // Unshaped text may overflow its box; compare every run whose box row is on screen.
            Item::Text(t)
                if shows(
                    Rect {
                        x: t.clip.x,
                        w: t.clip.w,
                        ..t.rect
                    },
                    t.clip,
                ) =>
            {
                Some(format!("{t:?}"))
            }
            _ => None,
        })
        .collect()
}

#[test]
fn visible_frames_match_full_frames_on_screen() {
    for rows in [0, 1, 13, 400] {
        let full = list_surface(rows);
        let path = path_to(&full, "list").unwrap();
        let mut prepared = PreparedSurface::new(full.clone());
        let mut full = full;
        for y in [0.0, 1.0, 43.5, 44.0, 600.0, 17_000.0] {
            set_scroll(&mut full, &path, y);
            prepared.set_scroll_offset("list", 0.0, y);
            let hover = Some("Button:open-14");
            let expected = on_screen(&Frame::build(&full, hover, STAGE));
            let culled = Frame::build_visible(&prepared, hover, STAGE);
            assert_eq!(on_screen(&culled), expected, "{rows} rows at {y}");
            assert!(
                culled.items.len() <= expected.len() + 16,
                "culling keeps work near the viewport"
            );
        }
    }
    let board = dashboard_surface(30);
    let expected = on_screen(&Frame::build(&board, Some("Button:open-1-2"), STAGE));
    let prepared = PreparedSurface::new(board);
    assert_eq!(
        on_screen(&Frame::build_visible(
            &prepared,
            Some("Button:open-1-2"),
            STAGE
        )),
        expected
    );
}
