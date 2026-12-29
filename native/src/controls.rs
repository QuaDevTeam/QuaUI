//! What input does to a form control, for hosts that draw controls themselves.
//!
//! The rules are methods on [`Control`]. They return the intents to send and
//! leave the state to the application. [`RangeDrag`] and [`SelectPopup`] hold
//! what a host keeps between events. Text positions count `char`s. Mirrors
//! `src/compiler/shared/controls.ts`.
use std::borrow::Cow;

use crate::{
    UiIntentProjection as Intent, UiSurfaceControlProjection as Control, UiSurfaceNodeRect as Rect,
    UiSurfaceRangeScaleProjection as Scale, UiSurfaceTextFieldType as FieldType,
};

/// Split the shortest round-tripping decimal into an integer and a power of ten.
fn decimal_parts(value: f64) -> (f64, i32) {
    let text = format!("{value:e}");
    let (mantissa, exponent) = text.split_once('e').expect("finite decimal");
    let fraction = mantissa
        .split_once('.')
        .map_or(0, |(_, fraction)| fraction.len() as i32);
    let units = mantissa.replace('.', "").parse().unwrap();
    (units, exponent.parse::<i32>().unwrap() - fraction)
}

/// Add whole steps in common decimal units so neither the step nor the base gets rounded away.
fn grid_value(base: f64, step: f64, count: f64) -> f64 {
    if count == 0.0 || step == 0.0 {
        return base;
    }
    let safe_integer =
        |n: f64| n.fract() == 0.0 && n.abs() < (1_u64 << f64::MANTISSA_DIGITS) as f64;
    let value = base + count * step;
    if !value.is_finite() || (safe_integer(base) && safe_integer(step) && safe_integer(value)) {
        return value;
    }
    let (stride, step_power) = decimal_parts(step);
    let (start, base_power) = if base == 0.0 {
        (0.0, step_power)
    } else {
        decimal_parts(base)
    };
    let power = base_power.min(step_power);
    let offset = start * 10_f64.powi(base_power - power);
    let distance = stride * 10_f64.powi(step_power - power) * count;
    let units = offset + distance;
    if safe_integer(offset) && safe_integer(distance) && safe_integer(units) {
        format!("{units}e{power}").parse().unwrap_or(value)
    } else {
        value
    }
}

/// If the nearest step crosses the upper limit, use the preceding step.
fn bounded_step(base: f64, step: f64, count: f64, max: f64) -> f64 {
    let value = grid_value(base, step, count);
    if value > max {
        grid_value(base, step, count - 1.0)
    } else {
        value
    }
}

/// The allowed value nearest to `value`: within the limits and a whole number
/// of steps from `min`.
fn snap(scale: Scale, value: f64) -> f64 {
    let Scale { min, max, step, .. } = scale;
    let clamped = value.min(max).max(min);
    if step.is_nan() || step <= 0.0 || clamped == min {
        return clamped;
    }
    let index = (clamped - min) / step;
    if !index.is_finite() {
        return clamped;
    }
    // Compare the decimal midpoint directly. 0.15 / 0.1 falls just below 1.5.
    let mut steps = index.floor();
    if index > steps && clamped >= grid_value(min, step / 2.0, 2.0 * steps + 1.0) {
        steps += 1.0;
    }
    let result = bounded_step(min, step, steps, max);
    result.min(max).max(min)
}

/// A number field's text as a number, if it is one.
pub fn field_number(text: &str) -> Option<f64> {
    // `f64::from_str` also takes "inf" and "nan", which no field accepts.
    let digits = text.bytes().any(|byte| byte.is_ascii_digit());
    let plain = text
        .bytes()
        .all(|byte| byte.is_ascii_digit() || b"+-.eE".contains(&byte));
    text.parse()
        .ok()
        .filter(|value: &f64| digits && plain && value.is_finite())
}

/// Sliders. A position is a value, or the option index of a stepped slider.
/// All of these return `None` for other controls.
impl Control {
    /// A stepped slider moves over its option indices as a numeric one does over its values.
    fn range_scale(&self) -> Option<Scale> {
        match self {
            Self::Range {
                scale: Some(scale), ..
            } => Some(*scale),
            Self::Range {
                options,
                selected_index,
                ..
            } => Some(Scale {
                value: *selected_index as f64,
                min: 0.0,
                max: options.len().saturating_sub(1) as f64,
                step: 1.0,
            }),
            _ => None,
        }
    }

    /// The position a range shows.
    pub fn range_position(&self) -> Option<f64> {
        self.range_scale().map(|scale| snap(scale, scale.value))
    }

    /// How far along the control a position is, from 0 to 1. The thumb's
    /// center belongs there.
    pub fn range_fraction(&self, position: f64) -> Option<f64> {
        self.range_scale().map(|Scale { min, max, .. }| {
            if max > min {
                ((position - min) / (max - min)).clamp(0.0, 1.0)
            } else {
                0.0
            }
        })
    }

    /// The position under a pointer, a `fraction` of the way along the control.
    pub fn range_at(&self, fraction: f64) -> Option<f64> {
        self.range_scale().map(|scale| {
            let fraction = fraction.clamp(0.0, 1.0);
            snap(scale, scale.min + fraction * (scale.max - scale.min))
        })
    }

    /// The position after a key, as in Chromium. `None` for a key a range ignores.
    pub fn range_key(&self, key: &str) -> Option<f64> {
        let scale = self.range_scale()?;
        let span = scale.max - scale.min;
        let step = if scale.step > 0.0 {
            scale.step
        } else {
            span / 100.0
        };
        let page = (span / 10.0).max(step);
        let from = snap(scale, scale.value);
        let by = |distance: f64| grid_value(from, distance, 1.0);
        let to = match key {
            "ArrowUp" | "ArrowRight" => by(step),
            "ArrowDown" | "ArrowLeft" => by(-step),
            "PageUp" => by(page),
            "PageDown" => by(-page),
            "Home" => scale.min,
            "End" => scale.max,
            _ => return None,
        };
        Some(snap(scale, to))
    }

    /// What a range sends at `position`: `change` while it moves, `commit` once
    /// it rests. A stepped slider has no commit.
    pub fn range_intent(&self, position: f64, commit: bool) -> Option<Intent> {
        match self {
            Self::Range {
                scale: Some(_),
                change,
                commit: on_commit,
                ..
            } => {
                let intent = if commit { on_commit } else { change };
                intent.clone().map(|intent| intent.param("value", position))
            }
            Self::Range { options, .. } if !commit => {
                options.get(position as usize).map(|o| o.intent.clone())
            }
            _ => None,
        }
    }

    /// What a key sends to a focused range. `None` for a key it ignores; at a
    /// limit it sends nothing.
    pub fn range_key_intents(&self, key: &str) -> Option<Vec<Intent>> {
        let position = self.range_key(key)?;
        if self.range_position() == Some(position) {
            return Some(Vec::new());
        }
        let intents = [false, true].map(|commit| self.range_intent(position, commit));
        Some(intents.into_iter().flatten().collect())
    }
}

/// One pointer dragging a range. Pass the pointer's place along the control as
/// a fraction, and the control as the current surface describes it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct RangeDrag {
    start: f64,
    position: f64,
}

impl RangeDrag {
    /// Start dragging. `None` unless `control` is a range.
    pub fn new(control: &Control) -> Option<Self> {
        let position = control.range_position()?;
        Some(Self {
            start: position,
            position,
        })
    }

    /// Where the drag has moved the range, which can be ahead of the application.
    pub fn position(&self) -> f64 {
        self.position
    }

    pub fn move_to(&mut self, control: &Control, fraction: f64) -> Option<Intent> {
        let position = control.range_at(fraction)?;
        if position == self.position {
            return None;
        }
        self.position = position;
        control.range_intent(position, false)
    }

    /// The pointer was released, or the system took it.
    pub fn end(self, control: &Control) -> Option<Intent> {
        (self.position != self.start)
            .then(|| control.range_intent(self.position, true))
            .flatten()
    }
}

const PASSWORD_MARK: &str = "•";

/// Text entry.
impl Control {
    /// Whether this is a text field the user can edit.
    pub fn is_editable(&self) -> bool {
        matches!(
            self,
            Self::TextField {
                read_only: false,
                ..
            }
        )
    }

    /// The text of a field as painted: a password shows one mark for each `char`.
    pub fn field_text<'a>(&self, text: &'a str) -> Cow<'a, str> {
        match self {
            Self::TextField {
                input_type: FieldType::Password,
                ..
            } => PASSWORD_MARK.repeat(text.chars().count()).into(),
            _ => text.into(),
        }
    }

    /// The part of `text` a field accepts, before its length limit.
    pub fn accepted_text(&self, text: &str) -> String {
        let Self::TextField {
            input_type,
            multiline,
            ..
        } = self
        else {
            return String::new();
        };
        text.chars()
            .filter(|&char| {
                if char.is_control() {
                    *multiline && char == '\n'
                } else {
                    *input_type != FieldType::Number || "0123456789+-.eE".contains(char)
                }
            })
            .collect()
    }

    /// Replace the `char`s from `start` to `end` with typed or pasted text.
    /// Returns the edited text and its caret, or `None` when the field takes
    /// none of it: it is read-only, full, or a number field given letters.
    pub fn insert_text(
        &self,
        text: &str,
        start: usize,
        end: usize,
        inserted: &str,
    ) -> Option<(String, usize)> {
        let Self::TextField {
            read_only: false,
            max_length,
            ..
        } = self
        else {
            return None;
        };
        let length = text.chars().count();
        let (from, to) = (start.min(length), end.min(length));
        let room = max_length.map_or(usize::MAX, |max| {
            (max as usize).saturating_sub(length - (to - from))
        });
        let accepted: String = self.accepted_text(inserted).chars().take(room).collect();
        if accepted.is_empty() {
            return None;
        }
        let before = text.chars().take(from);
        let edited = before.chain(accepted.chars()).chain(text.chars().skip(to));
        Some((edited.collect(), from + accepted.chars().count()))
    }

    /// Delete the `char`s from `start` to `end`.
    pub fn delete_text(&self, text: &str, start: usize, end: usize) -> Option<(String, usize)> {
        if !self.is_editable() || start >= end.min(text.chars().count()) {
            return None;
        }
        let kept = text.chars().take(start).chain(text.chars().skip(end));
        Some((kept.collect(), start))
    }

    /// The text of a number field after ArrowUp or ArrowDown, as HTML
    /// `stepUp()`: the next step from `min`, within the limits. `None` when
    /// nothing changes.
    pub fn step_number(&self, text: &str, up: bool) -> Option<String> {
        let Self::TextField {
            input_type: FieldType::Number,
            read_only: false,
            min,
            max,
            step,
            ..
        } = self
        else {
            return None;
        };
        let any = *step == Some(0.0);
        let step = step.filter(|step| *step > 0.0).unwrap_or(1.0);
        let base = min.unwrap_or(0.0);
        let highest = max.map(|max| {
            if any {
                max
            } else {
                bounded_step(base, step, ((max - base) / step).round(), max)
            }
        });
        if matches!((highest, min), (Some(highest), Some(min)) if highest < *min) {
            return None;
        }
        let typed = field_number(text);
        let current = typed.unwrap_or(0.0);
        let direction = if up { 1.0 } else { -1.0 };
        let mut next = if any {
            grid_value(current, 1.0, direction)
        } else {
            let near = ((current - base) / step).round();
            let candidate = grid_value(base, step, near);
            if (up && candidate <= current) || (!up && candidate >= current) {
                grid_value(base, step, near + direction)
            } else {
                candidate
            }
        };
        if let Some(min) = min {
            next = next.max(*min);
        }
        if let Some(highest) = highest {
            next = next.min(highest);
        }
        if typed.is_some_and(|typed| if up { next <= typed } else { next >= typed }) {
            return None;
        }
        let result = if next == 0.0 {
            "0".to_owned()
        } else {
            next.to_string()
        };
        (result != text).then_some(result)
    }
}

const POPUP_ROWS: usize = 8;
const POPUP_GAP: f64 = 4.0;
const POPUP_PADDING: f64 = 4.0;

/// The boxes of an open select's popup, in the coordinates of its anchor.
#[derive(Clone, Debug, PartialEq)]
pub struct SelectPopupLayout {
    pub bounds: Rect,
    /// The options in view, by index.
    pub rows: Vec<(usize, Rect)>,
}

/// What a key did to an open select.
#[derive(Clone, Debug, PartialEq)]
pub enum SelectKey {
    /// The popup used the key, and sends this when it chose another option.
    Handled(Option<Intent>),
    /// Tab closed the popup and still moves focus.
    Closed,
}

/// The open list of a select, for hosts that draw it. Choosing an option is
/// the only thing that reaches the application.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct SelectPopup {
    open: Option<(String, Control)>,
    highlighted: usize,
    first: usize,
    shown: usize,
}

impl SelectPopup {
    /// The open select, by the id the host gave [`toggle`](Self::toggle).
    pub fn id(&self) -> Option<&str> {
        self.open.as_ref().map(|(id, _)| id.as_str())
    }

    /// The option Enter would choose.
    pub fn highlighted(&self) -> usize {
        self.highlighted
    }

    fn count(&self) -> usize {
        let open = self.open.as_ref();
        open.map_or(0, |(_, control)| control.options().len())
    }

    /// Open `control`, or close it when it is already open.
    pub fn toggle(&mut self, id: &str, control: Option<&Control>) {
        let same = self.id() == Some(id);
        self.close();
        let select = control.filter(|control| is_open_select(control));
        let Some(control) = select.filter(|_| !same) else {
            return;
        };
        self.highlighted = control
            .selected_index()
            .min(control.options().len().saturating_sub(1));
        self.shown = POPUP_ROWS;
        self.first = (self.highlighted + 1).saturating_sub(POPUP_ROWS);
        self.open = Some((id.to_owned(), control.clone()));
    }

    pub fn close(&mut self) {
        self.open = None;
    }

    /// Follow a new surface. Pass the open select, or nothing if it is gone,
    /// hidden or disabled.
    pub fn commit(&mut self, control: Option<&Control>) {
        let Some((_, open)) = self.open.as_mut() else {
            return;
        };
        match control.filter(|control| is_open_select(control)) {
            Some(control) => {
                open.clone_from(control);
                self.highlight(self.highlighted);
            }
            None => self.close(),
        }
    }

    /// Highlight an option and bring it into view.
    pub fn highlight(&mut self, index: usize) {
        let count = self.count();
        if count == 0 {
            return;
        }
        self.highlighted = index.min(count - 1);
        let last_first = count.saturating_sub(self.shown);
        self.first = self
            .first
            .min(self.highlighted)
            .min(last_first)
            .max((self.highlighted + 1).saturating_sub(self.shown));
    }

    /// Close the popup and return what choosing `index` sends. The current
    /// option sends nothing.
    pub fn choose(&mut self, index: usize) -> Option<Intent> {
        let (_, control) = self.open.take()?;
        if control.selected_index() == index {
            return None;
        }
        let option = control.options().get(index)?;
        Some(option.intent.clone())
    }

    /// Handle a DOM `KeyboardEvent.key` while open. `None` when closed.
    pub fn key(&mut self, key: &str) -> Option<SelectKey> {
        self.open.as_ref()?;
        let at = self.highlighted;
        match key {
            "ArrowUp" | "ArrowLeft" => self.highlight(at.saturating_sub(1)),
            "ArrowDown" | "ArrowRight" => self.highlight(at + 1),
            "PageUp" => self.highlight(at.saturating_sub(self.shown)),
            "PageDown" => self.highlight(at + self.shown),
            "Home" => self.highlight(0),
            "End" => self.highlight(usize::MAX),
            "Enter" | " " => return Some(SelectKey::Handled(self.choose(at))),
            "Escape" => self.close(),
            "Tab" => {
                self.close();
                return Some(SelectKey::Closed);
            }
            _ => {}
        }
        Some(SelectKey::Handled(None))
    }

    /// Place the popup below `anchor`, or above it when that side of `area` has
    /// more room.
    pub fn layout(
        &mut self,
        anchor: Rect,
        area: Rect,
        row_height: f64,
    ) -> Option<SelectPopupLayout> {
        let count = self.count();
        if count == 0 || row_height.is_nan() || row_height <= 0.0 {
            return None;
        }
        let bottom = anchor.y + anchor.height;
        let below = area.y + area.height - bottom - POPUP_GAP;
        let above = anchor.y - area.y - POPUP_GAP;
        // A negative space becomes zero rows.
        let rows = |space: f64| {
            let fitting = ((space - 2.0 * POPUP_PADDING) / row_height).floor() as usize;
            count.min(POPUP_ROWS).min(fitting)
        };
        let down = rows(below) >= rows(above);
        self.shown = rows(if down { below } else { above }).max(1);
        self.highlight(self.highlighted);
        let width = anchor.width;
        let height = self.shown as f64 * row_height + 2.0 * POPUP_PADDING;
        let x = anchor.x.min(area.x + area.width - width).max(area.x);
        let y = if down {
            bottom + POPUP_GAP
        } else {
            anchor.y - POPUP_GAP - height
        };
        let rows = (0..self.shown).map(|row| {
            let bounds = Rect {
                x: x + POPUP_PADDING,
                y: y + POPUP_PADDING + row as f64 * row_height,
                width: width - 2.0 * POPUP_PADDING,
                height: row_height,
            };
            (self.first + row, bounds)
        });
        Some(SelectPopupLayout {
            rows: rows.collect(),
            bounds: Rect {
                x,
                y,
                width,
                height,
            },
        })
    }
}

fn is_open_select(control: &Control) -> bool {
    matches!(control, Control::Select { options, .. } if !options.is_empty())
}
