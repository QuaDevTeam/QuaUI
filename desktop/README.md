# quaui-desktop

Create and update windows from QuaUI window options. The application owns the winit 0.30 event loop and each window's lifetime.

```sh
cargo add quaui-desktop
```

Use `window_attributes` to validate the configuration or `create_window` inside the event loop. Headless sessions have no native window. Enable the optional `gpu` feature for wgpu 30 presentation, transparent frames and per-window refresh detection. Enable `file-picker` to open the system file chooser with `FilePickerOptions` or `pick_files`.

[Desktop and offscreen examples](https://github.com/QuaDevTeam/QuaUI/tree/main/examples/todo/native) · [Host guide](https://ui.quaengine.com/docs/en/hosts/)
