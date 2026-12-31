use std::collections::BTreeSet;
use std::path::PathBuf;

use quaui::UiSurfaceControlProjection as Control;
use winit::window::Window;

/// A system file chooser independent of any surface or control. Defaults to
/// selecting one file of any type.
///
/// ```no_run
/// use quaui_desktop::FilePickerOptions;
///
/// let paths = FilePickerOptions::default()
///     .accept(".txt")
///     .multiple(true)
///     .pick_files(None);
/// ```
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct FilePickerOptions {
    accept: String,
    multiple: bool,
}

impl FilePickerOptions {
    /// Comma-separated extension or MIME hints, like `.txt, image/*`.
    pub fn accept(mut self, types: impl AsRef<str>) -> Self {
        self.accept = types.as_ref().trim().to_owned();
        self
    }

    /// Allow the user to select more than one file.
    pub fn multiple(mut self, enabled: bool) -> Self {
        self.multiple = enabled;
        self
    }

    /// Open the chooser on the UI thread and wait for it to close. Pass the
    /// owning window when available. Cancellation returns an empty vector.
    pub fn pick_files(&self, parent: Option<&Window>) -> Vec<PathBuf> {
        let mut dialog = rfd::FileDialog::new();
        if let Some(window) = parent {
            dialog = dialog.set_parent(window);
        }
        let types = extensions(&self.accept);
        if !types.is_empty() {
            dialog = dialog.add_filter(&self.accept, &types);
        }
        if self.multiple {
            dialog.pick_files().unwrap_or_default()
        } else {
            dialog.pick_file().into_iter().collect()
        }
    }
}

/// Open the system file chooser for an activated file control on the UI thread.
/// Pass the owning window when available. This waits for the chooser to close.
/// An empty result means no selection. Call `control.file_intent(&paths)` to
/// report the outcome, keeping the paths themselves in the application.
pub fn pick_files(control: &Control, parent: Option<&Window>) -> Vec<PathBuf> {
    let Control::File {
        accept, multiple, ..
    } = control
    else {
        return Vec::new();
    };
    FilePickerOptions::default()
        .accept(accept.as_deref().unwrap_or_default())
        .multiple(*multiple)
        .pick_files(parent)
}

// Desktop choosers take extensions. HTML accept also allows MIME types and
// media groups. An unmappable hint should not exclude otherwise valid files.
fn extensions(accept: &str) -> Vec<String> {
    let mut types = BTreeSet::new();
    for hint in accept.split(',').map(str::trim).filter(|s| !s.is_empty()) {
        if let Some(ext) = hint.strip_prefix('.') {
            if !ext.is_empty()
                && ext.split('.').all(|part| {
                    !part.is_empty()
                        && part
                            .chars()
                            .all(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | '+'))
                })
            {
                types.insert(ext.to_lowercase());
            }
        } else if hint == "*/*" {
            return Vec::new();
        } else if let Some(exts) = mime_guess::get_mime_extensions_str(hint) {
            types.extend(exts.iter().map(|ext| ext.to_lowercase()));
        } else if hint.contains('/') {
            return Vec::new();
        }
    }
    types.into_iter().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_options_can_be_configured_without_a_surface_or_window() {
        let options = FilePickerOptions::default().accept(" .txt ").multiple(true);
        assert_eq!(options.accept, ".txt");
        assert!(options.multiple);
        assert_eq!(
            options.accept(" ").multiple(false),
            FilePickerOptions::default()
        );
        let other = Control::Progress {
            max: 1.0,
            value: None,
        };
        assert!(pick_files(&other, None).is_empty());
    }

    #[test]
    fn accepts_extensions_mime_types_and_media_groups() {
        assert_eq!(
            extensions(" .PDF,.pdf, .tar.gz, , .bad* "),
            ["pdf", "tar.gz"]
        );
        let images = extensions("image/*, .PDF");
        for ext in ["jpg", "png", "pdf"] {
            assert!(images.iter().any(|item| item == ext));
        }
        assert!(extensions("image/jpeg").iter().any(|item| item == "jpg"));
        assert!(extensions(".png, */*").is_empty());
        assert!(extensions("application/unknown-qua-format").is_empty());
    }
}
