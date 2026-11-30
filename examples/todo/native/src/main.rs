//! The QuaUI todo example in a native window.
//!
//! Set `QUAUI_TODO_SCREENSHOT=<path.png>` to render a prepared demo state at
//! 2x into a PNG instead of opening a window, and additionally
//! `QUAUI_TODO_SCREENSHOT_FOCUS=<node id>` to give that node keyboard focus.
use std::env;
use std::error::Error;
use std::path::Path;

mod window;

fn main() -> Result<(), Box<dyn Error>> {
    if let Some(path) = env::var_os("QUAUI_TODO_SCREENSHOT") {
        let focus = env::var("QUAUI_TODO_SCREENSHOT_FOCUS")
            .ok()
            .filter(|id| !id.is_empty());
        return window::screenshot::run(Path::new(&path), focus);
    }
    window::run()
}
