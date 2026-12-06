//! Open QuaUI desktop windows or render one frame without a display server.
use std::{env, error::Error, fs, path::PathBuf};

use quaui_desktop::{WindowMode, WindowOptions, WindowPosition, WindowSize};
use quaui_todo::{HEIGHT, MIN_HEIGHT, MIN_WIDTH, WIDTH};

mod window;

fn todo_window() -> WindowOptions {
    WindowOptions {
        title: "QuaUI Todo".into(),
        size: WindowSize::new(WIDTH.into(), HEIGHT.into()),
        min_size: Some(WindowSize::new(MIN_WIDTH.into(), MIN_HEIGHT.into())),
        ..Default::default()
    }
}

fn floating() -> WindowOptions {
    WindowOptions {
        title: "QuaUI Todo Palette".into(),
        transparent: true,
        corner_radius: 20.0,
        ..WindowOptions::floating(WindowSize::new(420.0, 540.0))
    }
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut windows = vec![todo_window()];
    let mut output = env::var_os("QUAUI_TODO_SCREENSHOT").map(PathBuf::from);
    let mut pixel_scale: Option<f64> = None;
    let mut args = env::args_os().skip(1);
    while let Some(arg) = args.next() {
        match arg.to_str() {
            Some("--headless") => output = Some(args.next().ok_or("--headless requires a PNG path")?.into()),
            Some("--scale") => {
                let value = args.next().ok_or("--scale requires a pixel ratio")?;
                pixel_scale = Some(value.to_str().ok_or("invalid pixel ratio")?.parse()?);
            }
            Some("--floating") => windows = vec![floating()],
            Some("--multi-window") => windows = vec![todo_window(), WindowOptions {
                position: Some(WindowPosition { x: 560.0, y: 80.0 }), ..floating()
            }],
            Some("--windows") => {
                let path = args.next().ok_or("--windows requires a JSON file")?;
                windows = serde_json::from_slice(&fs::read(path)?)?;
            }
            _ => return Err("usage: quaui-todo [--floating | --multi-window | --windows file.json] [--headless output.png] [--scale ratio]".into()),
        }
    }
    if windows.is_empty() {
        return Err("expected at least one window".into());
    }
    if let Some(path) = output {
        if windows.len() != 1 {
            return Err("one PNG output requires one window".into());
        }
        windows[0].mode = WindowMode::Headless;
        let focus = env::var("QUAUI_TODO_SCREENSHOT_FOCUS")
            .ok()
            .filter(|id| !id.is_empty());
        return window::screenshot::run(
            Some(&path),
            &windows[0],
            focus,
            pixel_scale.unwrap_or(2.0),
        );
    }
    if pixel_scale.is_some() && !windows.iter().any(|o| o.mode == WindowMode::Headless) {
        return Err(
            "--scale applies to headless targets; windowed targets use their display scale".into(),
        );
    }
    for options in &windows {
        options.validate()?;
    }
    for options in windows.iter().filter(|o| o.mode == WindowMode::Headless) {
        window::screenshot::run(None, options, None, pixel_scale.unwrap_or(2.0))?;
    }
    windows.retain(|o| o.mode != WindowMode::Headless);
    if windows.is_empty() {
        Ok(())
    } else {
        window::run(windows)
    }
}
