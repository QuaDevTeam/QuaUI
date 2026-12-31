//! What input does to a form control, for hosts that draw controls themselves.
//!
//! The rules are methods on [`Control`]. They return the intents to send and
//! leave the state to the application. [`RangeDrag`] and [`SelectPopup`] hold
//! what a host keeps between events. Text positions count `char`s. Mirrors
//! `src/compiler/shared/controls.ts`.
use std::borrow::Cow;

use num_bigint::BigInt;

use crate::{
    Surface, UiIntentProjection as Intent, UiSurfaceControlProjection as Control,
    UiSurfaceNodeRect as Rect, UiSurfaceRangeScaleProjection as Scale,
    UiSurfaceTextFieldType as FieldType,
};

impl Surface {
    /// Find an enabled file picker for an external trigger, including a
    /// hidden picker. Pass [`Focus::scope`](crate::focus::Focus::scope) for
    /// this surface so the trigger cannot open a picker in another modal.
    /// Looking up a picker does not move focus or open a system dialog.
    pub fn file_picker(&self, id: &str, scope: Option<&str>) -> Option<&Control> {
        let mut ancestors = Vec::new();
        let node = crate::query::find(self.root.as_ref()?, id, &mut ancestors)?;
        let modal = std::iter::once(node)
            .chain(ancestors.into_iter().rev())
            .find(|ancestor| ancestor.modal)
            .map(|ancestor| ancestor.id.as_str());
        if modal != scope || node.accessibility.as_ref().is_some_and(|a| a.disabled) {
            return None;
        }
        node.control
            .as_ref()
            .filter(|control| matches!(control, Control::File { .. }))
    }
}

impl Control {
    /// Report the count and first file name, keeping the paths in the host.
    /// Pass an empty selection for cancellation.
    pub fn file_intent(&self, files: &[impl AsRef<std::path::Path>]) -> Option<Intent> {
        let Self::File {
            multiple,
            change,
            cancel,
            ..
        } = self
        else {
            return None;
        };
        let Some(first) = files.first() else {
            return cancel.clone();
        };
        let path = first.as_ref().to_string_lossy();
        let name = path.rsplit(['/', '\\']).next().unwrap_or_default();
        let count = if *multiple { files.len() } else { 1 };
        Some(change.clone()?.param("count", count).param("name", name))
    }
}

/// Use the same shortest decimals as JSON and JavaScript, including ties.
/// A span or step count can overflow f64 even with finite inputs.
fn decimal_parts(value: f64) -> (BigInt, i32) {
    if safe_integer(value) {
        return (BigInt::from(value as i64), 0);
    }
    let Some(number) = serde_json::Number::from_f64(value) else {
        return (BigInt::ZERO, 0);
    };
    let text = number.to_string();
    let (mantissa, exponent) = text
        .split_once('e')
        .map_or((text.as_str(), 0), |(m, e)| (m, e.parse::<i32>().unwrap()));
    let mantissa = mantissa.strip_suffix(".0").unwrap_or(mantissa);
    let fraction = mantissa.split_once('.').map_or(0, |(_, f)| f.len() as i32);
    (
        mantissa.replace('.', "").parse().unwrap(),
        fraction - exponent,
    )
}

fn safe_integer(value: f64) -> bool {
    value.fract() == 0.0 && value.abs() < (1_u64 << f64::MANTISSA_DIGITS) as f64
}

/// Integers in a common unit of 10^-places, optionally reserving digits for percentages.
fn decimal_units<const N: usize>(values: [f64; N], extra: i32) -> (i32, [BigInt; N]) {
    let parts = values.map(decimal_parts);
    let places = parts.iter().fold(0, |p, (_, digits)| p.max(*digits)) + extra;
    let units = parts.map(|(units, digits)| units * BigInt::from(10).pow((places - digits) as u32));
    (places, units)
}

fn as_number(units: &BigInt, places: i32) -> f64 {
    format!("{units}e-{places}").parse().unwrap()
}

/// Plain decimal text with the same tie breaking as JavaScript and JSON.
fn decimal_text(value: f64) -> String {
    let (units, places) = decimal_parts(value);
    if places <= 0 {
        return format!("{units}{}", "0".repeat((-places) as usize));
    }
    let places = places as usize;
    let mut digits = format!("{:0width$}", units.magnitude(), width = places + 1);
    digits.insert(digits.len() - places, '.');
    if value < 0.0 {
        digits.insert(0, '-');
    }
    digits
}

/// The nearest allowed value. Ties go up unless the next step exceeds max.
fn snap(min: &BigInt, max: &BigInt, step: &BigInt, value: &BigInt) -> BigInt {
    if value <= min || max <= min {
        return min.clone();
    }
    let clamped = value.min(max);
    if step <= &BigInt::ZERO {
        return clamped.clone();
    }
    let remainder = (clamped - min) % step;
    let below = clamped - &remainder;
    if remainder * 2 >= *step && &below + step <= *max {
        below + step
    } else {
        below
    }
}

/// Keep a previously emitted grid point if its shortest decimal happens
/// to lie closer to the other step. Pointers still use exact midpoints.
fn grid_position(
    min: &BigInt,
    max: &BigInt,
    step: &BigInt,
    current: &BigInt,
    places: i32,
) -> BigInt {
    let nearest = snap(min, max, step, current);
    if nearest == *current || current <= min || current > max {
        return nearest;
    }
    let other = if *current > nearest {
        &nearest + step
    } else {
        &nearest - step
    };
    if other < *min || other > *max {
        return nearest;
    }
    let value = as_number(current, places);
    if as_number(&other, places) == value && as_number(&nearest, places) != value {
        other
    } else {
        nearest
    }
}

fn snapped_position(scale: Scale) -> f64 {
    let Scale {
        min,
        max,
        step,
        value,
    } = scale;
    let clamped = value.min(max).max(min);
    if step <= 0.0 || clamped == min || (step == 1.0 && safe_integer(min) && safe_integer(clamped))
    {
        return clamped;
    }
    let (places, [low, high, stride, current]) = decimal_units([min, max, step, clamped], 0);
    as_number(
        &grid_position(&low, &high, &stride, &current, places),
        places,
    )
}

/// The step at or below a number, including negative values with no minimum.
fn floor_step(value: &BigInt, base: &BigInt, step: &BigInt) -> BigInt {
    let remainder = (value - base) % step;
    if remainder < BigInt::ZERO {
        value - remainder - step
    } else {
        value - remainder
    }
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
        self.range_scale().map(snapped_position)
    }

    /// How far along the control a position is, from 0 to 1. The thumb's
    /// center belongs there.
    pub fn range_fraction(&self, position: f64) -> Option<f64> {
        let Scale { min, max, .. } = self.range_scale()?;
        if !(max > min && position > min) {
            return Some(0.0);
        }
        if position >= max {
            return Some(1.0);
        }
        if min == 0.0 || [min, max, position].into_iter().all(safe_integer) {
            return Some((position - min) / (max - min));
        }
        let (places, [low, high, current]) = decimal_units([min, max, position], 0);
        let width = as_number(&(high - &low), places);
        // Opposite finite endpoints can have an infinite difference.
        Some(if width.is_finite() {
            as_number(&(current - low), places) / width
        } else {
            (position / 2.0 - min / 2.0) / (max / 2.0 - min / 2.0)
        })
    }

    /// The position under a pointer, a `fraction` of the way along the control.
    pub fn range_at(&self, fraction: f64) -> Option<f64> {
        let scale = self.range_scale()?;
        if fraction.is_nan() || fraction <= 0.0 {
            return Some(scale.min);
        }
        let (places, [min, max, step]) = decimal_units([scale.min, scale.max, scale.step], 0);
        let (digits, [part, whole]) = decimal_units([fraction.min(1.0), 1.0], 0);
        // Interpolate before rounding so a pointer on a midpoint stays on it.
        let value = &min * &whole + part * (&max - &min);
        let snapped = snap(&(min * &whole), &(max * &whole), &(step * whole), &value);
        Some(as_number(&snapped, places + digits))
    }

    /// The position after a key, as in Chromium. `None` for a key a range ignores.
    pub fn range_key(&self, key: &str) -> Option<f64> {
        let scale = self.range_scale()?;
        let (places, [min, max, step, value]) =
            decimal_units([scale.min, scale.max, scale.step, scale.value], 2);
        let span = &max - &min;
        let arrow = if step > BigInt::ZERO {
            step.clone()
        } else {
            &span / 100
        };
        let page = (&span / 10u8).max(arrow.clone());
        let from = grid_position(&min, &max, &step, &value, places);
        let to = match key {
            "ArrowUp" | "ArrowRight" => &from + arrow,
            "ArrowDown" | "ArrowLeft" => &from - arrow,
            "PageUp" => &from + page,
            "PageDown" => &from - page,
            "Home" => return Some(scale.min),
            "End" => max.clone(),
            _ => return None,
        };
        let next = snap(&min, &max, &step, &to);
        let result = as_number(&next, places);
        if next == from || result != as_number(&from, places) {
            return Some(result);
        }
        // At a rounding tie the following step may skip a double. On even
        // finer grids, jump directly to the adjacent double in constant time.
        let up = next > from;
        let limit = if up {
            snap(&min, &max, &step, &max)
        } else {
            min
        };
        if result == as_number(&limit, places) {
            return Some(result);
        }
        let after = if up { next + step } else { next - step };
        let after = as_number(&after, places);
        Some(if after != result {
            after
        } else if up {
            result.next_up()
        } else {
            result.next_down()
        })
    }

    /// What a range sends at `position`: `change` while it moves, `commit` once
    /// it rests. A stepped slider has no commit.
    pub fn range_intent(&self, position: f64, commit: bool) -> Option<Intent> {
        if !position.is_finite() {
            return None;
        }
        match self {
            Self::Range {
                scale: Some(scale),
                change,
                commit: on_commit,
                ..
            } => {
                let intent = if commit { on_commit } else { change };
                // The application may have changed the scale between a move and a commit.
                intent.clone().map(|intent| {
                    let value = snapped_position(Scale {
                        value: position,
                        ..*scale
                    });
                    intent.param("value", value)
                })
            }
            Self::Range { options, .. }
                if !commit && position >= 0.0 && position.fract() == 0.0 =>
            {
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
        if start > end {
            return None;
        }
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
        if matches!((min, max), (Some(min), Some(max)) if max < min) {
            return None;
        }
        let typed = field_number(text);
        let stride = step
            .filter(|step| step.is_finite() && *step > 0.0)
            .unwrap_or(1.0);
        let (places, [base, limit, stride, current]) = decimal_units(
            [
                min.unwrap_or(0.0),
                max.unwrap_or(0.0),
                stride,
                typed.unwrap_or(0.0),
            ],
            0,
        );
        let any = *step == Some(0.0);
        let below = if any {
            current.clone()
        } else {
            floor_step(&current, &base, &stride)
        };
        let mut next = if up {
            below + &stride
        } else if below == current {
            below - &stride
        } else {
            below
        };
        // Try the following grid point before falling back to the adjacent double.
        if Some(as_number(&next, places)) == typed {
            if up {
                next += &stride
            } else {
                next -= &stride
            }
        }
        if min.is_some() && next < base {
            next = base.clone();
        }
        let highest = max.map(|_| {
            if any {
                limit
            } else {
                floor_step(&limit, &base, &stride)
            }
        });
        if let Some(limit) = &highest {
            next = next.min(limit.clone());
        }
        let mut value = as_number(&next, places);
        if Some(value) == typed {
            if up && highest.is_none_or(|limit| value < as_number(&limit, places)) {
                value = value.next_up();
            } else if !up && min.is_none_or(|min| value > min) {
                value = value.next_down();
            }
        }
        if !value.is_finite()
            || typed.is_some_and(|typed| if up { value <= typed } else { value >= typed })
        {
            return None;
        }
        let result = decimal_text(value);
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
                // Preserve a navigated highlight and clamp it after a removal.
                let follow = self.highlighted == open.selected_index()
                    && self.highlighted < control.options().len();
                open.clone_from(control);
                self.highlight(if follow {
                    control.selected_index()
                } else {
                    self.highlighted
                });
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
        let valid = |r: Rect| {
            r.width > 0.0
                && r.height > 0.0
                && (r.x + r.width).is_finite()
                && (r.y + r.height).is_finite()
        };
        if count == 0
            || !row_height.is_finite()
            || row_height <= 0.0
            || !valid(anchor)
            || !valid(area)
        {
            return None;
        }
        let bottom = anchor.y + anchor.height;
        let below = area.y + area.height - bottom - POPUP_GAP;
        let above = anchor.y - area.y - POPUP_GAP;
        // A negative space becomes zero rows.
        let rows = |space: f64| {
            let fitting =
                ((space.min(area.height) - 2.0 * POPUP_PADDING) / row_height).floor() as usize;
            count.min(POPUP_ROWS).min(fitting)
        };
        let down = if rows(below) >= 1 {
            rows(below) >= rows(above)
        } else {
            below >= above
        };
        self.shown = rows(if down { below } else { above }).max(1);
        self.highlight(self.highlighted);
        // If neither side fits one row, overlap the anchor and give the row
        // priority over padding. Keep the hit boxes inside the visible popup.
        let width = anchor.width.min(area.width);
        let pad_x = POPUP_PADDING.min(width / 4.0);
        let pad_y = ((area.height - row_height) / 2.0).clamp(0.0, POPUP_PADDING);
        let row_height = row_height.min(area.height);
        let height = self.shown as f64 * row_height + 2.0 * pad_y;
        let x = anchor.x.min(area.x + area.width - width).max(area.x);
        let top = if down {
            bottom + POPUP_GAP
        } else {
            anchor.y - POPUP_GAP - height
        };
        let y = top.min(area.y + area.height - height).max(area.y);
        let rows = (0..self.shown).map(|row| {
            let bounds = Rect {
                x: x + pad_x,
                y: y + pad_y + row as f64 * row_height,
                width: width - 2.0 * pad_x,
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
