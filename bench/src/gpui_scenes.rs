//! The scenes from `scenes.rs` drawn with GPUI: the same box sizes, colors,
//! radii, borders, text and hover/click wiring. GPUI renders every frame from
//! scratch, so its views rebuild elements as a real GPUI app would.
use crate::scenes::*;
use gpui::{
    div, prelude::*, px, rgb, uniform_list, Context, ScrollHandle, SharedString,
    UniformListScrollHandle, Window,
};

fn title(text: SharedString, w: f32, h: f32, size: f32) -> impl IntoElement {
    div()
        .w(px(w))
        .h(px(h))
        .text_size(px(size))
        .line_height(px(h))
        .text_color(rgb(INK))
        .child(text)
}

fn chip_button<V: 'static>(
    id: SharedString,
    label: &'static str,
    w: f32,
    cx: &mut Context<V>,
    clicked: impl Fn(&mut V) + 'static,
) -> impl IntoElement {
    div()
        .id(id)
        .w(px(w))
        .h(px(28.))
        .rounded(px(6.))
        .bg(rgb(CHIP))
        .text_color(rgb(INK))
        .text_size(px(13.))
        .flex()
        .items_center()
        .justify_center()
        .hover(|s| s.bg(rgb(CHIP_HOVER)))
        .on_click(cx.listener(move |this, _, _, cx| {
            clicked(this);
            cx.notify();
        }))
        .child(label)
}

fn list_row<V: 'static>(
    i: usize,
    cx: &mut Context<V>,
    opened: fn(&mut V, usize),
) -> impl IntoElement {
    div()
        .flex()
        .flex_row()
        .flex_shrink_0()
        .items_center()
        .w(px(ROW_W))
        .h(px(ROW))
        .px(px(12.))
        .gap(px(12.))
        .bg(rgb(STRIPE[i % 2]))
        .child(div().size(px(24.)).rounded(px(12.)).bg(rgb(AVATARS[i % 5])))
        .child(title(list_title(i).into(), TITLE_W, ROW, 14.))
        .child(div().w(px(48.)).h(px(20.)).rounded(px(10.)).bg(rgb(CHIP)))
        .child(chip_button(
            format!("open-{i}").into(),
            "Open",
            64.,
            cx,
            move |v| opened(v, i),
        ))
}

fn shell<V: 'static>(cx: &mut Context<V>, list: impl IntoElement) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .size_full()
        .p(px(PAD))
        .gap(px(GAP))
        .bg(rgb(PAPER))
        .child(
            div()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(8.))
                .w(px(LIST_W))
                .h(px(TOOLBAR))
                .child(title("Inbox".into(), LIST_W - 104., TOOLBAR, 20.))
                .child(
                    div()
                        .id("refresh")
                        .w(px(96.))
                        .h(px(32.))
                        .rounded(px(8.))
                        .bg(rgb(ACCENT))
                        .text_color(rgb(CARD))
                        .text_size(px(14.))
                        .flex()
                        .items_center()
                        .justify_center()
                        .hover(|s| s.bg(rgb(ACCENT_HOVER)))
                        .on_click(cx.listener(|_, _, _, cx| cx.notify()))
                        .child("Refresh"),
                ),
        )
        .child(list)
}

/// Every row is an element in an `overflow_y_scroll` div, like QuaUI's `Scroll`.
pub struct ListView {
    pub rows: usize,
    pub scroll: ScrollHandle,
    pub opened: Option<usize>,
}

impl Render for ListView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let rows = (0..self.rows).map(|i| list_row(i, cx, |v: &mut Self, i| v.opened = Some(i)));
        let list = div()
            .id("list")
            .w(px(LIST_W))
            .h(px(LIST_H))
            .border_1()
            .border_color(rgb(LINE))
            .rounded(px(12.))
            .bg(rgb(CARD))
            .overflow_y_scroll()
            .track_scroll(&self.scroll)
            .child(div().flex().flex_col().children(rows.collect::<Vec<_>>()));
        shell(cx, list)
    }
}

/// GPUI's virtualized list: only rows in the viewport are built each frame.
pub struct UniformListView {
    pub rows: usize,
    pub scroll: UniformListScrollHandle,
    pub opened: Option<usize>,
}

impl Render for UniformListView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let list = div()
            .w(px(LIST_W))
            .h(px(LIST_H))
            .border_1()
            .border_color(rgb(LINE))
            .rounded(px(12.))
            .bg(rgb(CARD))
            .child(
                uniform_list(
                    "list",
                    self.rows,
                    cx.processor(|_, range: std::ops::Range<usize>, _, cx| {
                        range
                            .map(|i| {
                                list_row(i, cx, |v: &mut Self, i| v.opened = Some(i))
                                    .into_any_element()
                            })
                            .collect::<Vec<_>>()
                    }),
                )
                .size_full()
                .track_scroll(self.scroll.clone()),
            );
        shell(cx, list)
    }
}

pub struct DashboardView {
    pub rows: usize,
    pub clicked: Option<(usize, usize)>,
}

impl Render for DashboardView {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        let rows = (0..self.rows)
            .map(|r| {
                div()
                    .flex()
                    .flex_row()
                    .flex_shrink_0()
                    .w(px(LIST_W))
                    .h(px(CARD_H))
                    .gap(px(GAP))
                    .children(
                        (0..CARDS_PER_ROW)
                            .map(|c| card(r, c, cx))
                            .collect::<Vec<_>>(),
                    )
            })
            .collect::<Vec<_>>();
        div()
            .flex()
            .flex_col()
            .w(px(WIDTH))
            .h(px(dashboard_height(self.rows)))
            .p(px(PAD))
            .gap(px(GAP))
            .bg(rgb(PAPER))
            .children(rows)
    }
}

fn card(r: usize, c: usize, cx: &mut Context<DashboardView>) -> impl IntoElement {
    let bar = |b: usize| {
        div()
            .w(px(bar_width(r, c, b)))
            .h(px(8.))
            .rounded(px(4.))
            .bg(rgb(AVATARS[(r + c + b) % 5]))
    };
    div()
        .flex()
        .flex_col()
        .flex_shrink_0()
        .w(px(CARD_W))
        .h(px(CARD_H))
        .border_1()
        .border_color(rgb(LINE))
        .rounded(px(10.))
        .p(px(12.))
        .gap(px(8.))
        .bg(rgb(CARD))
        .child(title(format!("Card {r}-{c}").into(), BAR_W, 18., 13.))
        .child(bar(0))
        .child(bar(1))
        .child(bar(2))
        .child(
            div()
                .flex()
                .flex_row()
                .w(px(BAR_W))
                .h(px(28.))
                .gap(px(6.))
                .child(chip_button(
                    format!("open-{r}-{c}").into(),
                    "Open",
                    72.,
                    cx,
                    move |v: &mut DashboardView| v.clicked = Some((r, c)),
                ))
                .child(chip_button(
                    format!("hide-{r}-{c}").into(),
                    "Hide",
                    72.,
                    cx,
                    move |v: &mut DashboardView| v.clicked = Some((r, c)),
                )),
        )
}
