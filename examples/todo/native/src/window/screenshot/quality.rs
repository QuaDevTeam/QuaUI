use super::*;
use quaui_desktop::WindowSize;

struct Frame {
    width: u32,
    pixels: Vec<u8>,
}

impl Frame {
    fn at(&self, x: u32, y: u32) -> &[u8] {
        let start = ((y * self.width + x) * 4) as usize;
        &self.pixels[start..start + 4]
    }

    fn green(&self, x: u32, y: u32) -> f64 {
        self.at(x, y)[1].into()
    }

    // What a compositor would produce by magnifying an existing low-res glyph.
    fn bilinear_green(&self, x: u32, y: u32, scale: f64) -> f64 {
        let u = (f64::from(x) + 0.5) / scale - 0.5;
        let v = (f64::from(y) + 0.5) / scale - 0.5;
        let (left, top) = (u.floor() as u32, v.floor() as u32);
        let mix = |a: f64, b: f64, t: f64| a + (b - a) * t;
        let row = |y| mix(self.green(left, y), self.green(left + 1, y), u.fract());
        mix(row(top), row(top + 1), v.fract())
    }
}

// Squared intensity differences in the title only, excluding all borders and controls.
fn title_edges(scale: f64, sample: impl Fn(u32, u32) -> f64) -> f64 {
    let mut sum = 0.0;
    for y in (24. * scale) as u32..(64. * scale) as u32 - 1 {
        for x in (24. * scale) as u32..(140. * scale) as u32 - 1 {
            let g = sample(x, y);
            sum += (g - sample(x + 1, y)).powi(2) + (g - sample(x, y + 1)).powi(2);
        }
    }
    sum
}

#[test]
fn a_still_shows_finished_transitions() {
    let options = WindowOptions::default();
    let viewport = WindowViewport::from_logical(WindowSize::new(480., 640.), 1.).unwrap();
    // The demo's clock stands still, so a running fade would never end.
    assert!(!demo(&options, viewport, None).unwrap().animating());
}

#[test]
#[ignore = "requires a GPU adapter and fonts"]
fn redraw_at_display_density_after_resize() {
    let options = WindowOptions {
        decorations: false,
        transparent: true,
        corner_radius: 20.,
        ..Default::default()
    };
    let viewport = |w, h, dpr| WindowViewport::from_logical(WindowSize::new(w, h), dpr).unwrap();
    let original = viewport(480., 640., 1.);
    let mut gpu = OffscreenRenderer::new(&options, original).unwrap();
    let mut host = demo(&options, original, None).unwrap();
    let mut capture = |v: WindowViewport| {
        gpu.draw(&mut host, &options, v).unwrap();
        let size = v.physical_size();
        assert_eq!(gpu.output.size(), (size.width, size.height));
        let pixels = gpu.output.read_pixels(&gpu.device, &gpu.queue).unwrap();
        assert_eq!(pixels.len(), size.width as usize * size.height as usize * 4);
        Frame {
            width: size.width,
            pixels,
        }
    };
    let low = capture(original);
    for scale in [1.25, 1.5, 2., 3.] {
        let frame = capture(viewport(480., 640., scale));
        assert_eq!(frame.at(0, 0)[3], 0);
        let (border, y) = ((24. * scale) as u32, (280. * scale) as u32);
        assert!(frame.at(border - 1, y)[3].abs_diff(224) <= 1);
        // A one-logical-pixel border covers exactly its physical width, including
        // antialiasing coverage of its last pixel at fractional display scales.
        let coverage: f64 = (0..4)
            .map(|i| (255. - frame.green(border + i, y)) / (255. - 223.))
            .sum();
        assert!(
            (coverage - scale).abs() < 0.1,
            "{coverage} physical pixels at {scale}x"
        );
        let ink = title_edges(scale, |x, y| frame.green(x, y));
        let enlarged = title_edges(scale, |x, y| low.bilinear_green(x, y, scale));
        assert!(
            enlarged > 0. && ink > 1.2 * enlarged,
            "glyph edge energy {ink} vs {enlarged} at {scale}x"
        );
    }
    let prior = capture(viewport(480., 640., 1.25));
    let compact = capture(viewport(300., 400., 2.));
    assert_eq!(prior.width, compact.width);
    assert_eq!(prior.pixels.len(), compact.pixels.len());
    // Same 600x800 backing, but the left list border moved from x=30 to x=24.
    assert_eq!(prior.at(24, 400)[3], 224);
    assert_eq!(compact.at(24, 400)[3], 255);
    let odd = capture(viewport(581.25, 319.5, 1.5));
    assert_eq!(odd.width, 872);
    let restored = capture(original);
    assert!(
        restored.pixels == low.pixels,
        "the restored frame differs from a fresh frame"
    );
    assert!(gpu.output.resize(&gpu.device, 0, 100).is_err());
    assert_eq!(gpu.output.size(), (480, 640));
}
