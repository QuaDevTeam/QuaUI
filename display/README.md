# quaui-display

Query the display used by a winit 0.30 window. Keep one `WindowRefresh` per window, call `sample(&window)` after moving it or changing fullscreen mode, and read the last result with `current()`.

```sh
cargo add quaui-display
```

`DisplayRefresh` reports nominal refresh in millihertz. Monitor ranges and variable refresh support can be unknown. These values describe the display mode and driver settings. They do not measure scanout timing.

[QuaUI desktop hosts](https://ui.quaengine.com/docs/en/hosts/)
