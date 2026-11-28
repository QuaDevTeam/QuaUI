//! Serializable QuaUI surface trees and native paint calculations.
mod common;
mod intent;
pub mod paint;
mod surface;

pub use common::{
    is_safe_native_package_id, FontFamilyProjection, FontWeightProjection, PackageProvenance,
};
pub use intent::UiIntentProjection;
pub use surface::*;

fn default_one_f32() -> f32 {
    1.0
}
fn default_true() -> bool {
    true
}

fn default_image_asset_type() -> String {
    "images".to_string()
}

fn default_ui_intent_event() -> String {
    "ui/intent".to_string()
}

fn is_false(value: &bool) -> bool {
    !*value
}

fn is_zero_f64(value: &f64) -> bool {
    *value == 0.0
}

fn default_one_f64() -> f64 {
    1.0
}

fn is_one_f64_ref(value: &f64) -> bool {
    *value == 1.0
}
