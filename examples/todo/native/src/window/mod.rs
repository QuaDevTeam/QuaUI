//! A native desktop host for QuaUI surfaces: winit for the window and input,
//! wgpu for boxes and glyphon for text. The application only describes
//! surfaces and applies intents; everything here is host-owned.
mod app;
mod controls;
mod input;
mod render;
mod scene;
pub mod screenshot;
mod text;

pub use app::run;
