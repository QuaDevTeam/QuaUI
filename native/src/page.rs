//! Clock for one page layer. The host owns the clock and the two page trees.
//! Only the incoming page accepts input. Drop a departing layer once done.
#[derive(Clone, Debug, PartialEq, serde::Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PageTransitionSpec {
    pub key: String,
    pub duration_ms: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct PageTransition {
    start: f64,
    from: f64,
    to: f64,
    duration: f64,
}

impl PageTransition {
    pub fn enter(now_ms: f64, duration_ms: f64) -> Self {
        Self {
            start: now_ms,
            from: 0.,
            to: 1.,
            duration: duration_ms,
        }
    }

    pub fn exit(now_ms: f64, duration_ms: f64) -> Self {
        Self {
            start: now_ms,
            from: 1.,
            to: 0.,
            duration: duration_ms,
        }
    }

    fn position(&self, now_ms: f64) -> f64 {
        if self.duration <= 0. || !self.duration.is_finite() {
            return self.to;
        }
        let elapsed = (now_ms - self.start).max(0.) / self.duration;
        if self.to == 1. {
            (self.from + elapsed).min(1.)
        } else {
            (self.from - elapsed).max(0.)
        }
    }

    /// Retrace the same curve, taking only the remaining fraction of the duration.
    pub fn reverse(&self, now_ms: f64, duration_ms: f64) -> Self {
        Self {
            start: now_ms,
            from: self.position(now_ms),
            to: 1. - self.to,
            duration: duration_ms,
        }
    }

    pub fn opacity(&self, now_ms: f64) -> f64 {
        let t = self.position(now_ms);
        t * t * (3. - 2. * t)
    }

    pub fn done(&self, now_ms: f64) -> bool {
        self.position(now_ms) == self.to
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn replays_shared_page_clock() {
        let rows: Vec<(String, f64, f64, f64, bool)> =
            serde_json::from_str(include_str!("../../test/fixtures/page.json")).unwrap();
        let mut page = PageTransition::enter(0., 0.);
        for (action, time, duration, opacity, done) in rows {
            page = match action.as_str() {
                "enter" => PageTransition::enter(time, duration),
                "exit" => PageTransition::exit(time, duration),
                "reverse" => page.reverse(time, duration),
                "sample" => page,
                _ => panic!("unexpected action"),
            };
            assert!((page.opacity(time) - opacity).abs() < 1e-9);
            assert_eq!(page.done(time), done);
        }
    }
}
