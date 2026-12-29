use quaui::page::PageTransition;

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
