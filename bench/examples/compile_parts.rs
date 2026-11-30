use quaui_bench::scenes::*;
use std::time::Instant;
fn main() {
    let rows = 10_000;
    for _ in 0..3 {
        let t = Instant::now();
        let el = list(rows, 0.0);
        let build = t.elapsed();
        let t = Instant::now();
        let s = el.compile_in(WIDTH, HEIGHT).unwrap();
        let compile = t.elapsed();
        let t = Instant::now();
        drop(s);
        let drop_t = t.elapsed();
        eprintln!(
            "build elements {:?}  compile {:?}  drop {:?}",
            build, compile, drop_t
        );
    }
}
