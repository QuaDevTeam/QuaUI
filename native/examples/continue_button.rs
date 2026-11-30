use quaui::prelude::*;

fn continue_button() -> Result<Surface, LayoutError> {
    button("Continue →")
        .id("next")
        .size(144, 44)
        .border_box()
        .border(1)
        .border_color(rgb(0xc47f95))
        .rounded(22)
        .font_family(["Nunito Variable", "Arial"])
        .font_weight(750)
        .text_size(16)
        .text_center()
        .bg(rgb(0xa34161))
        .text_color(white())
        .hover(|s| s.bg(rgb(0x85344f)))
        .active(|s| s.bg(rgb(0x69223a)))
        .focus_visible(|s| s.bg(rgb(0x573361)))
        .on_click("advance")
        .compile()
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    // This example exports its result for the documentation site's DOM preview.
    // A native host can paint the typed root directly.
    serde_json::to_writer(std::io::stdout().lock(), &continue_button()?)?;
    Ok(())
}
