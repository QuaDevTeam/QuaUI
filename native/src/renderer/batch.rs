//! Group host primitives after sorting them into paint order.

use super::{Ink, GROUP_SIZE};

const LOOKBACK: usize = 32;

/// Combine commands that can use the same draw call. Each input is a
/// `(pipeline_key, ink, command)` in paint order. The output is a sequence of
/// draws, each containing its instances in their original relative order.
///
/// The key must cover all draw state that cannot vary per instance, including
/// textures and scissor state. Supply conservative, clipped ink in one common
/// coordinate space, including antialiasing and glyph overhang. Empty ink is
/// skipped. Use [`Ink::UNBOUNDED`] for unknown coverage. Start a separate list
/// at pass boundaries or for commands that read their surroundings.
///
/// A command can move before a draw only if it misses every instance in that
/// draw. This preserves the blend order at every pixel, including for commands
/// with the same key in different draws.
///
/// ```
/// use quaui::renderer::{batch_draws, Ink};
/// let tile = |x: f64| Ink { left: x, top: 0., right: x + 10., bottom: 10. };
/// let draws = batch_draws([
///     ("box", tile(0.), 0), ("text", tile(0.), 1),
///     ("box", tile(20.), 2), ("text", tile(20.), 3),
///     ("box", tile(0.), 4),
/// ]);
/// assert_eq!(draws, [("box", vec![0, 2]), ("text", vec![1, 3]), ("box", vec![4])]);
/// ```
pub fn batch_draws<K: Eq, T>(commands: impl IntoIterator<Item = (K, Ink, T)>) -> Vec<(K, Vec<T>)> {
    let mut draws: Vec<(K, Vec<T>)> = Vec::new();
    let mut coverage: Vec<Coverage> = Vec::new();
    for (key, ink, command) in commands {
        let ink = ink.conservative();
        if ink.left >= ink.right || ink.top >= ink.bottom {
            continue;
        }
        let mut target = draws.len();
        // Bound the search even for thousands of different textures. Stopping
        // early can only keep an extra draw, never violate a dependency.
        for i in (0..draws.len()).rev().take(LOOKBACK) {
            if draws[i].0 == key {
                target = i;
            }
            if i == 0 || coverage[i].overlaps(ink) {
                break;
            }
        }
        if target == draws.len() {
            draws.push((key, Vec::new()));
            coverage.push(Coverage::new());
        }
        draws[target].1.push(command);
        if target != 0 {
            coverage[target].push(ink);
        }
    }
    draws
}

/// A union alone would make the gaps between labels act as obstructions.
/// Keep exact bounds and skip runs of unrelated instances together.
struct Coverage {
    bounds: Ink,
    older: Ink,
    groups: Vec<Ink>,
    parts: Vec<Ink>,
}

impl Coverage {
    fn new() -> Self {
        Self {
            bounds: Ink::EMPTY,
            older: Ink::EMPTY,
            groups: Vec::new(),
            parts: Vec::new(),
        }
    }

    fn push(&mut self, ink: Ink) {
        self.bounds = self.bounds.union(ink);
        if self.parts.len().is_multiple_of(GROUP_SIZE) {
            // Bound the cost of searching a very long draw. Older groups
            // still obstruct moves across them, even after coalescing.
            if self.groups.len() >= LOOKBACK {
                self.older = self.older.union(self.groups[self.groups.len() - LOOKBACK]);
            }
            self.groups.push(ink);
        } else if let Some(last) = self.groups.last_mut() {
            *last = last.union(ink);
        }
        self.parts.push(ink);
    }

    fn overlaps(&self, ink: Ink) -> bool {
        if !self.bounds.overlaps(ink) {
            return false;
        }
        if self.older.overlaps(ink) {
            return true;
        }
        self.groups
            .iter()
            .zip(self.parts.chunks(GROUP_SIZE))
            .rev()
            .take(LOOKBACK)
            .any(|(group, parts)| {
                group.overlaps(ink) && parts.iter().rev().any(|part| part.overlaps(ink))
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tile(x: f64, y: f64) -> Ink {
        Ink {
            left: x,
            top: y,
            right: x + 8.,
            bottom: y + 8.,
        }
    }

    #[test]
    fn independent_rows_share_draws_but_overlays_stay_above_text() {
        let commands = (0..10_000).flat_map(|i| {
            let ink = tile(0., f64::from(i * 8));
            [(0, ink, i), (1, ink, i), (0, ink, i)]
        });
        let result = batch_draws(commands);
        assert_eq!(result.len(), 3);
        for (i, (key, instances)) in result.into_iter().enumerate() {
            assert_eq!(key, i % 2);
            assert!(instances.into_iter().eq(0..10_000));
        }
    }

    #[test]
    fn old_instances_still_block_overlapping_work() {
        let count = GROUP_SIZE * LOOKBACK + 1;
        let commands = [(0, tile(0., 0.), 0)]
            .into_iter()
            .chain((0..count).map(|i| (1, tile(0., 8. * i as f64), i)))
            .chain([(0, tile(0., 0.), 1)]);
        let draws = batch_draws(commands);
        assert_eq!(draws.len(), 3);
        assert_eq!(draws[1].1.len(), count);
    }

    #[test]
    fn discard_empty_work_and_keep_uncertain_ink_in_order() {
        let nan = Ink {
            left: f64::NAN,
            ..tile(100., 0.)
        };
        let draws = batch_draws([
            (0, tile(0., 0.), 1),
            (1, Ink::EMPTY, 2),
            (0, tile(0., 0.).intersect(tile(8., 0.)), 3),
            (1, nan, 4),
            (0, tile(20., 0.), 5),
            (1, Ink::UNBOUNDED, 6),
            (0, tile(0., 0.), 7),
        ]);
        assert_eq!(
            draws,
            [
                (0, vec![1]),
                (1, vec![4]),
                (0, vec![5]),
                (1, vec![6]),
                (0, vec![7])
            ]
        );
    }

    #[test]
    fn batches_preserve_every_overlapping_pair_in_paint_order() {
        let mut seed = 1_u32;
        let mut next = || {
            seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
            seed >> 16
        };
        for kinds in [2, 3, 7, 40] {
            let input: Vec<_> = (0..512)
                .map(|i| {
                    let x = f64::from(next() % 64);
                    let y = f64::from(next() % 64);
                    (next() % kinds, tile(x, y), i)
                })
                .collect();
            let draws = batch_draws(input.iter().copied());
            let mut order = vec![usize::MAX; input.len()];
            let mut rank = 0;
            for (key, indices) in draws {
                for i in indices {
                    assert_eq!(key, input[i].0);
                    assert_eq!(order[i], usize::MAX);
                    order[i] = rank;
                    rank += 1;
                }
            }
            assert_eq!(rank, input.len());
            for &(_, ink, i) in &input {
                for &(_, other, j) in &input[..i] {
                    if ink.overlaps(other) {
                        assert!(order[j] < order[i], "reversed {j} and {i}");
                    }
                }
            }
        }
    }
}
