//! Benchmark scenes authored with the QuaUI Rust API. `bench/web/scenes.tsx`
//! describes the same trees in TSX, and `tests/parity.rs` requires equal surfaces.
//! `gpui_scenes.rs` draws the same boxes, paint and text with GPUI.
use quaui::prelude::*;

pub const WIDTH: f32 = 960.0;
pub const HEIGHT: f32 = 640.0;
pub const PAD: f32 = 16.0;
pub const GAP: f32 = 12.0;
pub const TOOLBAR: f32 = 40.0;
pub const ROW: f32 = 44.0;
pub const CARD_W: f32 = 176.0;
pub const CARD_H: f32 = 132.0;
pub const CARDS_PER_ROW: usize = 5;

pub const PAPER: u32 = 0xf6f1ec;
pub const CARD: u32 = 0xffffff;
pub const LINE: u32 = 0xeadfe4;
pub const INK: u32 = 0x3b2a33;
pub const CHIP: u32 = 0xefe6ea;
pub const CHIP_HOVER: u32 = 0xe6d9df;
pub const ACCENT: u32 = 0xa34161;
pub const ACCENT_HOVER: u32 = 0x85344f;
pub const STRIPE: [u32; 2] = [0xffffff, 0xfaf6f8];
pub const AVATARS: [u32; 5] = [0xa34161, 0x2b6cb0, 0x2f855a, 0xb7791f, 0x6b46c1];

/// The scroll viewport's outer height inside the stage.
pub const LIST_H: f32 = HEIGHT - 2.0 * PAD - TOOLBAR - GAP;
pub const LIST_W: f32 = WIDTH - 2.0 * PAD;
/// Rows sit inside the viewport's 1px border.
pub const ROW_W: f32 = LIST_W - 2.0;
pub const TITLE_W: f32 = ROW_W - 24.0 - 24.0 - 48.0 - 64.0 - 4.0 * 12.0;
pub const BAR_W: f32 = CARD_W - 2.0 - 24.0;

pub fn list_title(i: usize) -> String {
    format!("Message {i}")
}

/// Bar widths vary per card so the paint differs between boxes.
pub fn bar_width(row: usize, col: usize, bar: usize) -> f32 {
    (40 + (row * 7 + col * 13 + bar * 29) % 110) as f32
}

/// A toolbar over a bordered scroll viewport holding `rows` five-node rows.
pub fn list(rows: usize, scroll_y: f64) -> Element {
    let content = rows as f32 * ROW;
    column()
        .id("app")
        .size(WIDTH, HEIGHT)
        .border_box()
        .p(PAD)
        .gap(GAP)
        .bg(rgb(PAPER))
        .child(
            row()
                .id("toolbar")
                .size(LIST_W, TOOLBAR)
                .gap(8)
                .items_center()
                .child(
                    text("Inbox")
                        .id("title")
                        .size(LIST_W - 104.0, TOOLBAR)
                        .text_size(20)
                        .line_height(TOOLBAR)
                        .text_color(rgb(INK)),
                )
                .child(
                    button("Refresh")
                        .id("refresh")
                        .size(96, 32)
                        .rounded(8)
                        .bg(rgb(ACCENT))
                        .text_color(white())
                        .text_size(14)
                        .text_center()
                        .hover(|s| s.bg(rgb(ACCENT_HOVER)))
                        .on_click("refresh"),
                ),
        )
        .child(
            scroll()
                .id("list")
                .size(LIST_W, LIST_H)
                .border_box()
                .border(1)
                .border_color(rgb(LINE))
                .rounded(12)
                .bg(rgb(CARD))
                .scroll_y(scroll_y)
                .child(
                    column()
                        .id("rows")
                        .absolute()
                        .left(0)
                        .top(0)
                        .size(ROW_W, content)
                        .children((0..rows).map(list_row)),
                ),
        )
}

pub fn list_row(i: usize) -> Element {
    row()
        .key(i)
        .size(ROW_W, ROW)
        .border_box()
        .px(12)
        .gap(12)
        .items_center()
        .bg(rgb(STRIPE[i % 2]))
        .child(div().size(24, 24).rounded(12).bg(rgb(AVATARS[i % 5])))
        .child(
            text(list_title(i))
                .size(TITLE_W, ROW)
                .text_size(14)
                .line_height(ROW)
                .text_color(rgb(INK)),
        )
        .child(div().size(48, 20).rounded(10).bg(rgb(CHIP)))
        .child(
            button("Open")
                .key(format!("open-{i}"))
                .size(64, 28)
                .rounded(6)
                .bg(rgb(CHIP))
                .text_color(rgb(INK))
                .text_size(13)
                .text_center()
                .hover(|s| s.bg(rgb(CHIP_HOVER)))
                .on_click(action("open").param("id", i as u64)),
        )
}

/// Total stage height for `rows` rows of cards.
pub fn dashboard_height(rows: usize) -> f32 {
    2.0 * PAD + rows as f32 * CARD_H + rows.saturating_sub(1) as f32 * GAP
}

/// `rows` rows of five cards, each a title, three bars and two buttons.
pub fn dashboard(rows: usize) -> Element {
    column()
        .id("board")
        .size(WIDTH, dashboard_height(rows))
        .border_box()
        .p(PAD)
        .gap(GAP)
        .bg(rgb(PAPER))
        .children((0..rows).map(|r| {
            row()
                .key(r)
                .size(LIST_W, CARD_H)
                .gap(GAP)
                .children((0..CARDS_PER_ROW).map(move |c| card(r, c)))
        }))
}

fn card(r: usize, c: usize) -> Element {
    let bar = |b: usize| {
        div()
            .size(bar_width(r, c, b), 8)
            .rounded(4)
            .bg(rgb(AVATARS[(r + c + b) % 5]))
    };
    let small = |label: &str, name: &str| {
        button(label)
            .key(format!("{name}-{r}-{c}"))
            .size(72, 28)
            .rounded(6)
            .bg(rgb(CHIP))
            .text_color(rgb(INK))
            .text_size(13)
            .text_center()
            .hover(|s| s.bg(rgb(CHIP_HOVER)))
            .on_click(action(name).param("card", format!("{r}-{c}")))
    };
    column()
        .key(format!("{r}-{c}"))
        .size(CARD_W, CARD_H)
        .border_box()
        .border(1)
        .border_color(rgb(LINE))
        .rounded(10)
        .p(12)
        .gap(8)
        .bg(rgb(CARD))
        .child(
            text(format!("Card {r}-{c}"))
                .size(BAR_W, 18)
                .text_size(13)
                .line_height(18)
                .text_color(rgb(INK)),
        )
        .child(bar(0))
        .child(bar(1))
        .child(bar(2))
        .child(
            row()
                .size(BAR_W, 28)
                .gap(6)
                .child(small("Open", "open"))
                .child(small("Hide", "hide")),
        )
}

pub fn list_surface(rows: usize) -> Surface {
    list(rows, 0.0)
        .compile_in(WIDTH, HEIGHT)
        .expect("list lays out")
}

pub fn dashboard_surface(rows: usize) -> Surface {
    dashboard(rows)
        .compile_in(WIDTH, dashboard_height(rows))
        .expect("dashboard lays out")
}
