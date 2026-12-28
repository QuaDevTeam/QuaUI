//! Keep the usual quad/text path for single primitives and flat backdrops.
//! Other translucent groups draw their contents together before fading.
use super::{
    instance, quad_ink, text_area, FontSystem, GlyphBlend, Ink, Instance, Item, Quad, Renderer,
    Rgba, TextArea, TextRun,
};
use quaui::renderer::batch_draws;

#[derive(PartialEq, Eq)]
enum Pipeline {
    Quad,
    Text,
    Layer,
}

enum Primitive<'a> {
    Quad(&'a Quad),
    Text { run: &'a TextRun, blend: GlyphBlend },
    Group(Vec<Command<'a>>, f32),
}

struct Command<'a> {
    primitive: Primitive<'a>,
    ink: Ink,
    fade: Option<Fade>,
}

#[derive(Clone, Copy)]
pub(super) enum Fade {
    Alpha(f32),
    Over { background: Rgba, opacity: f32 },
}

impl Fade {
    pub(super) fn apply(self, mut color: Rgba) -> Rgba {
        match self {
            Fade::Alpha(opacity) => color[3] *= opacity,
            Fade::Over {
                background,
                opacity,
            } => {
                for (channel, base) in color[..3].iter_mut().zip(background) {
                    *channel = base + (*channel - base) * opacity;
                }
            }
        }
        color
    }
}

impl Command<'_> {
    fn keyed(&self, index: usize) -> (Pipeline, Ink, usize) {
        let key = match self.primitive {
            Primitive::Quad(_) => Pipeline::Quad,
            Primitive::Text { .. } => Pipeline::Text,
            Primitive::Group(..) => Pipeline::Layer,
        };
        (key, self.ink, index)
    }
}

pub(super) enum Batch<'a> {
    Quads(std::ops::Range<u32>),
    Text(Vec<TextArea<'a>>),
    BeginLayer,
    Composite(Vec<Instance>),
}

impl Renderer {
    pub(super) fn batches<'a>(
        &mut self,
        fonts: &mut FontSystem,
        items: &'a [Item],
        scale: f32,
        size: (u32, u32),
        strict: bool,
    ) -> Vec<Batch<'a>> {
        let viewport = Ink {
            left: 0.,
            top: 0.,
            right: size.0.into(),
            bottom: size.1.into(),
        };
        let commands = self.commands::<false>(fonts, items, scale, viewport, strict);
        let mut batches = Vec::new();
        self.staging.clear();
        schedule(commands, scale, strict, &mut self.staging, &mut batches);
        batches
    }

    /// Only an opacity group needs to analyze blending inside each text run.
    fn commands<'a, const IN_GROUP: bool>(
        &mut self,
        fonts: &mut FontSystem,
        items: &'a [Item],
        scale: f32,
        viewport: Ink,
        strict: bool,
    ) -> Vec<Command<'a>> {
        let mut commands = Vec::with_capacity(items.len());
        for item in items {
            let (primitive, ink) = match item {
                Item::Quad(q) => (Primitive::Quad(q), quad_ink(q, scale)),
                Item::Text(run) => {
                    let (ink, blend) = self.text_ink::<IN_GROUP>(fonts, run, scale, viewport);
                    (Primitive::Text { run, blend }, ink)
                }
                Item::Group { items, opacity } => {
                    let mut group = self.commands::<true>(fonts, items, scale, viewport, strict);
                    let bounds = group.iter().fold(Ink::EMPTY, |area, c| area.union(c.ink));
                    if !bounds.overlaps(viewport) {
                        continue;
                    }
                    if let Some(fade) = flatten(&commands, &group, bounds, scale, *opacity) {
                        for child in &mut group {
                            child.fade = Some(fade);
                        }
                        commands.extend(group);
                        continue;
                    }
                    (Primitive::Group(group, *opacity), bounds)
                }
            };
            let ink = ink.intersect(viewport);
            if strict || ink.overlaps(viewport) {
                commands.push(Command {
                    primitive,
                    ink,
                    fade: None,
                });
            }
        }
        commands
    }
}

/// Disjoint primitives may fade independently. On a flat, opaque background
/// B, replacing each source color C with B + opacity * (C - B) distributes
/// over source-over, even for overlapping, antialiased primitives. Neither
/// shortcut may change a sprite in glyphon's color atlas.
fn flatten(
    previous: &[Command<'_>],
    group: &[Command<'_>],
    bounds: Ink,
    scale: f32,
    opacity: f32,
) -> Option<Fade> {
    let mut occupied = Ink::EMPTY;
    let mut overlap = false;
    for command in group {
        if command.fade.is_some() {
            return None;
        }
        match command.primitive {
            Primitive::Group(..) => return None,
            Primitive::Text { blend, .. } => match blend {
                GlyphBlend::OwnColor => return None,
                GlyphBlend::Overlapping => overlap = true,
                GlyphBlend::Separate => {}
            },
            Primitive::Quad(_) => {}
        }
        overlap |= occupied.overlaps(command.ink);
        occupied = occupied.union(command.ink);
    }
    if !overlap {
        return Some(Fade::Alpha(opacity));
    }
    let background = backdrop(previous, bounds, scale)?;
    Some(Fade::Over {
        background,
        opacity,
    })
}

/// Only the most recent command touching the group can prove a flat backing.
/// Bound the search even if the UI has thousands of independent siblings.
fn backdrop(commands: &[Command<'_>], area: Ink, scale: f32) -> Option<Rgba> {
    let last = commands
        .iter()
        .rev()
        .take(64)
        .find(|c| c.ink.overlaps(area))?;
    let Primitive::Quad(q) = last.primitive else {
        return None;
    };
    if last.fade.is_some()
        || q.fill[3] != 1.
        || q.segment.is_some()
        || q.radii != [0.; 4]
        || q.borders != [0.; 4]
    {
        return None;
    }
    // Stay inside the fully covered pixels, away from fractional edges.
    let full = Ink {
        left: (q.rect.x * scale).ceil().into(),
        top: (q.rect.y * scale).ceil().into(),
        right: (q.rect.x * scale + q.rect.w * scale).floor().into(),
        bottom: (q.rect.y * scale + q.rect.h * scale).floor().into(),
    };
    (last.ink.intersect(full).intersect(area) == area).then_some(q.fill)
}

fn schedule<'a>(
    mut commands: Vec<Command<'a>>,
    scale: f32,
    strict: bool,
    staging: &mut Vec<Instance>,
    out: &mut Vec<Batch<'a>>,
) {
    // The batcher needs only compact indices. Keep group contents in place.
    let keyed = commands.iter().enumerate().map(|(i, c)| c.keyed(i));
    let draws = if strict {
        keyed.map(|(key, _, c)| (key, vec![c])).collect()
    } else {
        batch_draws(keyed)
    };
    for (pipeline, batch) in draws {
        match pipeline {
            Pipeline::Quad => {
                let start = staging.len() as u32;
                staging.extend(batch.into_iter().map(|i| {
                    let command = &commands[i];
                    let Primitive::Quad(q) = command.primitive else {
                        unreachable!()
                    };
                    instance(q, scale, command.fade)
                }));
                out.push(Batch::Quads(start..staging.len() as u32));
            }
            Pipeline::Text => out.push(Batch::Text(
                batch
                    .into_iter()
                    .map(|i| {
                        let c = &commands[i];
                        let Primitive::Text { run, .. } = c.primitive else {
                            unreachable!()
                        };
                        text_area(run, scale, c.fade)
                    })
                    .collect(),
            )),
            Pipeline::Layer => {
                let mut used = Ink::EMPTY;
                let mut contents = Vec::new();
                let mut composites = Vec::new();
                for i in batch {
                    let command = &mut commands[i];
                    let Primitive::Group(children, opacity) = &mut command.primitive else {
                        unreachable!()
                    };
                    let ink = command.ink;
                    // A shared texture holds any number of disjoint groups.
                    // On overlap, composite first, then reuse the same target.
                    if used.overlaps(ink) {
                        out.push(Batch::BeginLayer);
                        schedule(std::mem::take(&mut contents), scale, strict, staging, out);
                        out.push(Batch::Composite(std::mem::take(&mut composites)));
                        used = Ink::EMPTY;
                    }
                    contents.append(children);
                    composites.push(Instance::layer(ink, *opacity));
                    used = used.union(ink);
                }
                out.push(Batch::BeginLayer);
                schedule(contents, scale, strict, staging, out);
                out.push(Batch::Composite(composites));
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::window::scene::Rect;

    #[test]
    fn independent_groups_share_an_attachment_until_their_pixels_overlap() {
        let stage = Rect::new(0., 0., 400., 20.);
        let quads: Vec<_> = (0..40)
            .map(|i| (i * 10) as f32)
            .chain([15.])
            .map(|x| Quad::solid(Rect::new(x, 0., 10., 20.), [1.; 4], stage))
            .collect();
        let commands = quads
            .iter()
            .map(|quad| {
                let ink = quad_ink(quad, 1.);
                let child = || Command {
                    primitive: Primitive::Quad(quad),
                    ink,
                    fade: None,
                };
                Command {
                    primitive: Primitive::Group(vec![child(), child()], 0.5),
                    ink,
                    fade: None,
                }
            })
            .collect();
        let mut staging = Vec::new();
        let mut passes = Vec::new();
        schedule(commands, 1., false, &mut staging, &mut passes);
        let [Batch::BeginLayer, Batch::Quads(first), Batch::Composite(a), Batch::BeginLayer, Batch::Quads(second), Batch::Composite(b)] =
            passes.as_slice()
        else {
            panic!("expected two layer passes");
        };
        assert_eq!((first.clone(), second.clone()), (0..80, 80..82));
        assert_eq!((a.len(), b.len(), staging.len()), (40, 1, 82));
    }

    #[test]
    fn only_a_fully_covered_uniform_backdrop_can_eliminate_an_overlapping_layer() {
        let stage = Rect::new(0., 0., 100., 20.);
        let white = Quad::solid(stage, [1.; 4], stage);
        let translucent = Quad::solid(stage, [0.5; 4], stage);
        let ink = quad_ink(&white, 1.);
        let prior = |q| Command {
            primitive: Primitive::Quad(q),
            ink,
            fade: None,
        };
        let group = [prior(&white), prior(&white)];
        assert!(matches!(
            flatten(&[prior(&white)], &group, ink, 1., 0.5),
            Some(Fade::Over { .. })
        ));
        assert!(flatten(&[prior(&white), prior(&translucent)], &group, ink, 1., 0.5).is_none());
        let fractional = Quad::solid(Rect::new(0.25, 0., 100., 20.), [1.; 4], stage);
        assert!(flatten(&[prior(&fractional)], &group, ink, 1., 0.5).is_none());
        let next = Rect::new(100., 0., 50., 20.);
        let black = Quad::solid(next, [0., 0., 0., 1.], next);
        let separate = [
            prior(&white),
            Command {
                ink: quad_ink(&black, 1.),
                ..prior(&black)
            },
        ];
        assert!(matches!(
            flatten(&[], &separate, ink.union(separate[1].ink), 1., 0.5),
            Some(Fade::Alpha(_))
        ));
    }
}
