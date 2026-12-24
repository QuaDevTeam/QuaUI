//! Joining the spans of a sentence into the runs of one text node.
use super::{Element, Kind};
use crate::{
    UiSurfaceAccessibilityProjection as Accessibility, UiSurfacePseudoStateProjection as State,
    UiSurfaceResolvedStyle as Paint, UiSurfaceTextRunProjection as Run,
    UiSurfaceTextRunStyle as RunStyle,
};

impl Element {
    /// Move the authored spans into `node.text` and `node.runs`. Links without
    /// an id are numbered before their text, as in the TSX compiler.
    pub(super) fn join_spans(&mut self, unnamed: &mut usize) {
        if self.spans.is_empty() {
            return;
        }
        let disabled = self.node.accessibility.as_ref().is_some_and(|a| a.disabled);
        let enabled = !disabled && !self.ignores_pointer();
        let one_target = matches!(self.node.kind, Kind::Button | Kind::Label);
        let mut runs = vec![Run::new(self.node.text.take().unwrap_or_default())];
        for mut span in std::mem::take(&mut self.spans) {
            if one_target {
                span.node.intent = None;
            }
            let run = span.into_run(enabled, unnamed);
            match runs.last_mut() {
                Some(last) if last.is_plain() && run.is_plain() => last.text.push_str(&run.text),
                _ => runs.push(run),
            }
        }
        runs.retain(|run| !run.text.is_empty());
        self.node.text = Some(runs.iter().map(|run| run.text.as_str()).collect());
        if runs.iter().any(|run| !run.is_plain()) {
            self.node.runs = runs;
        }
    }

    fn ignores_pointer(&self) -> bool {
        self.placement
            .as_ref()
            .is_some_and(|p| p.pointer_events_none)
    }

    /// `enabled` is whether input reaches the text around this span.
    fn into_run(self, enabled: bool, unnamed: &mut usize) -> Run {
        let ignores_pointer = self.ignores_pointer();
        let node = self.node;
        let text = node.text.unwrap_or_default();
        // An empty span disappears, along with its place in the numbering.
        if text.is_empty() {
            return Run::default();
        }
        let id = if !node.id.is_empty() {
            Some(node.id)
        } else if node.intent.is_some() {
            *unnamed += 1;
            Some(format!("Span:{unnamed}"))
        } else {
            None
        };
        let accessibility = node
            .accessibility
            .map(|a| Accessibility {
                label: a.label,
                disabled: a.disabled,
                ..Accessibility::default()
            })
            .filter(|a| *a != Accessibility::default());
        let disabled = accessibility.as_ref().is_some_and(|a| a.disabled);

        let mut states = node.state_styles;
        if disabled {
            states.clear();
        }
        // A pressed link is also hovered, and visible focus is focus.
        for (state, implied) in [
            (State::Active, State::Hover),
            (State::FocusVisible, State::Focus),
        ] {
            if let Some(implied) = states.get(&implied).map(|s| s.style.clone()) {
                if let Some(variant) = states.get_mut(&state) {
                    variant.style.inherit_missing(&implied);
                }
            }
        }
        let state_styles = states
            .into_iter()
            .filter_map(|(name, mut state)| {
                state.style.inherit_missing(&node.style);
                let paint = RunStyle {
                    background_color: state.style.background_color,
                    color: state.style.color,
                    text_decoration: state.style.text_decoration,
                    ..RunStyle::default()
                };
                (paint != RunStyle::default()).then_some((name, paint))
            })
            .collect();
        Run {
            text,
            style: run_style(node.style),
            id,
            role: node.role.filter(|role| role != "link"),
            intent: node
                .intent
                .filter(|_| enabled && !disabled && !ignores_pointer),
            accessibility,
            state_styles,
        }
    }
}

fn run_style(style: Paint) -> Option<RunStyle> {
    Some(RunStyle::from(style)).filter(|style| *style != RunStyle::default())
}
