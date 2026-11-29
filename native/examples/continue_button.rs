use quaui::prelude::*;

fn continue_button() -> Result<Surface, LayoutError> {
    button("next", "Continue →")
        .size(152.0, 48.0)
        .rounded(12.0)
        .font_size(18.0)
        .bg("#a34161")
        .color("#ffffff")
        .hover(|s| s.bg("#85344f"))
        .active(|s| s.bg("#69223a"))
        .focus_visible(|s| s.bg("#573361"))
        .on_click("advance")
        .compile(152.0, 48.0)
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    // This example exports its result for the documentation site's DOM preview.
    // A native host can paint the typed root directly.
    serde_json::to_writer(std::io::stdout().lock(), &continue_button()?)?;
    Ok(())
}
