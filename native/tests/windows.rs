use quaui::window::{WindowOptions, WindowRegistry, WindowSize};
use serde_json::{json, Value};

#[test]
fn desktop_options_round_trip_the_ts_fixture() {
    let fixture: Value =
        serde_json::from_str(include_str!("../../test/fixtures/windows.json")).unwrap();
    let options: WindowOptions = serde_json::from_value(fixture["palette"].clone()).unwrap();
    options.validate().unwrap();
    assert!(options.needs_alpha());
    assert_eq!(serde_json::to_value(options).unwrap(), fixture["palette"]);
    let defaults: WindowOptions = serde_json::from_value(json!({})).unwrap();
    assert_eq!(defaults, WindowOptions::default());
    let fullscreen: WindowOptions = serde_json::from_value(fixture["fullscreen"].clone()).unwrap();
    fullscreen.validate().unwrap();
    assert_eq!(fullscreen.mode, quaui::window::WindowMode::Fullscreen);
    for invalid in fixture["invalid"].as_array().unwrap() {
        if let Ok(options) = serde_json::from_value::<WindowOptions>(invalid.clone()) {
            assert!(options.validate().is_err(), "accepted {invalid}");
        }
    }
    assert!(WindowOptions::floating(WindowSize::new(f64::NAN, 400.))
        .validate()
        .is_err());
}

#[test]
fn mail_is_fifo_and_bound_to_live_windows() {
    let mut windows = WindowRegistry::default();
    let main = windows.open("main");
    let palette = windows.open("palette");
    assert_eq!(windows.len(), 2);
    assert_eq!(
        windows.iter().map(|(key, _)| key).collect::<Vec<_>>(),
        [main, palette]
    );
    windows.post(main, palette, 1).unwrap();
    windows.post(main, palette, 2).unwrap();
    assert!(windows.take_messages(main).unwrap().is_empty());
    assert_eq!(windows.close(main), Some("main"));
    let inbox = windows.take_messages(palette).unwrap();
    assert_eq!(
        inbox
            .iter()
            .map(|m| (m.from, m.payload))
            .collect::<Vec<_>>(),
        [(main, 1), (main, 2)]
    );
    let reopened = windows.open("main");
    assert_ne!(main, reopened);
    assert_eq!(windows.post(main, palette, 3), Err(3));
    assert_eq!(windows.post(palette, main, 4), Err(4));
    windows.post(reopened, palette, 5).unwrap();
    windows.close(palette);
    assert!(windows.take_messages(palette).is_none());
    assert!(windows.take_messages(reopened).unwrap().is_empty());
}
